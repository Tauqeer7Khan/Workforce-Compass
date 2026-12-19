"""FastAPI server for Workforce Compass with RBAC, Audit Trail, and Local Ollama."""

from __future__ import annotations

import copy
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

import httpx
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from budget import (
    build_budget_recommendations,
    compute_budget_scenario,
    compute_budget_summary,
    compute_department_budget,
)
from engine import (
    OVERALL_STATUS_RULE,
    compute_data_quality_metrics,
    evaluate_department_health,
    run_ml_forecasts,
    validate_workforce_data,
)
from pdf_report import generate_plan_pdf

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(val: str) -> bool:
    return val.strip().lower() in {"true", "1", "yes"}


AI_ENABLED = _parse_bool(os.getenv("AI_ENABLED", "true"))
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").strip().rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5:4b")
OLLAMA_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "30"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://127.0.0.1:3000")
FRONTEND_ORIGINS_RAW = os.getenv("FRONTEND_ORIGINS", "")

HOSTED_AI_NOTE = (
    "Local AI runs on the presenter's machine. This hosted demo uses Rules mode "
    "with the same figures and citations."
)
DISABLED_HEALTH_MESSAGE = (
    "Local AI runs on the presenter's machine. This hosted demo uses Rules mode."
)

ALLOWED_ORIGINS = sorted(
    {
        "http://127.0.0.1:3000",
        "http://localhost:3000",
        *( [FRONTEND_ORIGIN.strip()] if FRONTEND_ORIGIN.strip() else [] ),
        *(
            o.strip()
            for o in FRONTEND_ORIGINS_RAW.split(",")
            if o.strip()
        ),
    }
)

DATA_DIR = BASE_DIR / "data"
DISCLAIMER = (
    "Illustrative synthetic data (seed=42). "
    "Exploratory prototype — not a live Empulz capability."
)

RoleType = Literal["CEO", "ENG_DEPT_HEAD", "HR_REVIEWER"]

app = FastAPI(title="Workforce Compass API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    expose_headers=["Content-Disposition"],
)


class ResolveRequest(BaseModel):
    reviewer_role: str
    note: str = ""


class AskRequest(BaseModel):
    question: str
    role: RoleType = "CEO"
    use_ai: bool = True


class BudgetScenarioRequest(BaseModel):
    role: RoleType = "CEO"
    department: str
    hires: int = Field(ge=0, le=20)
    exits: int = Field(ge=0, le=20)


# In-memory state initialized on startup
STATE: dict[str, Any] = {
    "clean_df": None,
    "plans": [],
    "ml_output": {},
    "validation_summary": {},
    "initial_flags": [],
    "review_flags": [],
    "audit_log": [],
    "budget_assumptions": {},
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _initial_audit_log() -> list[dict[str, Any]]:
    return [
        {
            "id": "AUD-001",
            "timestamp": _utc_now_iso(),
            "actor": "SYSTEM",
            "department": "ALL",
            "action": "PIPELINE_INITIALIZED",
            "detail": (
                "Loaded seeded workforce dataset and calibrated health evaluation rules."
            ),
        }
    ]


def initialize_state() -> None:
    required_files = [
        DATA_DIR / "employees.csv",
        DATA_DIR / "monthly_history.csv",
        DATA_DIR / "department_plans.json",
    ]
    if any(not p.exists() for p in required_files):
        import seed_data

        seed_data.main()

    employees_df = pd.read_csv(DATA_DIR / "employees.csv")
    history_df = pd.read_csv(DATA_DIR / "monthly_history.csv")
    with open(DATA_DIR / "department_plans.json", encoding="utf-8") as f:
        plans = json.load(f)
    with open(DATA_DIR / "budget_assumptions.json", encoding="utf-8") as f:
        budget_assumptions = json.load(f)

    validation = validate_workforce_data(employees_df)
    ml_output = run_ml_forecasts(history_df)
    initial_flags = validation["review_flags"] + ml_output["ml_flags"]

    STATE["clean_df"] = validation["clean_df"]
    STATE["plans"] = plans
    STATE["ml_output"] = ml_output
    STATE["budget_assumptions"] = budget_assumptions
    STATE["validation_summary"] = {
        "completeness_pct": validation["completeness_pct"],
        "data_freshness_pct": validation["data_freshness_pct"],
        "quarantined_count": validation["quarantined_count"],
    }
    STATE["initial_flags"] = copy.deepcopy(initial_flags)
    STATE["review_flags"] = copy.deepcopy(initial_flags)
    STATE["audit_log"] = _initial_audit_log()


@app.on_event("startup")
def on_startup() -> None:
    initialize_state()


def _ensure_initialized() -> None:
    if STATE["clean_df"] is None:
        initialize_state()


def build_dashboard_payload(role: RoleType) -> dict[str, Any]:
    """Build RBAC-scoped dashboard payload with live review flag evaluation."""
    _ensure_initialized()
    clean_df: pd.DataFrame = STATE["clean_df"]
    plans: list[dict[str, Any]] = STATE["plans"]
    ml_depts: dict[str, Any] = STATE["ml_output"]["departments"]
    all_flags: list[dict[str, Any]] = STATE["review_flags"]

    if role == "ENG_DEPT_HEAD":
        scoped_plans = [p for p in plans if p["department"] == "Engineering"]
        scoped_flags = [fl for fl in all_flags if fl["department"] == "Engineering"]
        scoped_audit = [
            entry for entry in STATE["audit_log"] if entry.get("department") == "Engineering"
        ]
        role_scope = "Engineering Department Only (RBAC Restricted)"
    elif role == "HR_REVIEWER":
        scoped_plans = plans
        scoped_flags = all_flags
        scoped_audit = STATE["audit_log"]
        role_scope = "All Departments (HR Reviewer Scope)"
    else:
        scoped_plans = plans
        scoped_flags = all_flags
        scoped_audit = STATE["audit_log"]
        role_scope = "All Departments (CEO Executive Scope)"

    scoped_dept_names = {p["department"] for p in scoped_plans}
    scoped_df = clean_df[clean_df["department"].isin(scoped_dept_names)]
    scoped_completeness_pct, scoped_freshness_pct = compute_data_quality_metrics(scoped_df)

    departments: list[dict[str, Any]] = []
    for plan in scoped_plans:
        dept_name = plan["department"]
        dept_flags = [fl for fl in scoped_flags if fl["department"] == dept_name]
        dept_eval = evaluate_department_health(
            plan=plan,
            clean_df=clean_df,
            ml_result=ml_depts[dept_name],
            dept_flags=dept_flags,
        )
        departments.append(dept_eval)

    total_employees = sum(d["metrics"]["current"] for d in departments)
    green_count = sum(1 for d in departments if d["overall_status"] == "GREEN")
    amber_count = sum(1 for d in departments if d["overall_status"] == "AMBER")
    red_count = sum(1 for d in departments if d["overall_status"] == "RED")
    healthy_dept_pct = (
        round((green_count / len(departments)) * 100.0, 1) if departments else 0.0
    )
    total_projected_hires = sum(d["metrics"]["hiring_gap"] for d in departments)
    open_review_flags = sum(1 for fl in scoped_flags if fl["status"] == "OPEN")

    return {
        "disclaimer": DISCLAIMER,
        "overall_status_rule": OVERALL_STATUS_RULE,
        "role": role,
        "role_scope": role_scope,
        "summary": {
            "total_employees": total_employees,
            "healthy_dept_pct": healthy_dept_pct,
            "green_count": green_count,
            "amber_count": amber_count,
            "red_count": red_count,
            "total_projected_hires": total_projected_hires,
            "data_completeness_pct": scoped_completeness_pct,
            "data_freshness_pct": scoped_freshness_pct,
            "open_review_flags": open_review_flags,
        },
        "departments": departments,
        "review_queue": scoped_flags,
        "audit_log": scoped_audit,
    }


@app.get("/api/health")
async def get_health() -> dict[str, Any]:
    if not AI_ENABLED:
        return {
            "status": "ok",
            "ollama_connected": False,
            "configured_model": OLLAMA_MODEL,
            "model_available": False,
            "ai_enabled": False,
            "ai_status": "disabled",
            "message": DISABLED_HEALTH_MESSAGE,
        }

    ollama_connected = False
    model_available = False
    if OLLAMA_BASE_URL:
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(2.0, connect=2.0)
            ) as client:
                resp = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
                if resp.status_code == 200:
                    ollama_connected = True
                    models = resp.json().get("models", [])
                    model_names = [m.get("name", "") for m in models]
                    model_available = any(
                        name == OLLAMA_MODEL or name.startswith(f"{OLLAMA_MODEL}:")
                        for name in model_names
                    )
        except Exception:
            ollama_connected = False
            model_available = False

    if ollama_connected and model_available:
        ai_status = "online"
        message = f"Local AI ({OLLAMA_MODEL}) online."
    else:
        ai_status = "offline"
        message = "Local AI offline (runs on-device). Rules mode active."

    return {
        "status": "ok",
        "ollama_connected": ollama_connected,
        "configured_model": OLLAMA_MODEL,
        "model_available": model_available,
        "ai_enabled": True,
        "ai_status": ai_status,
        "message": message,
    }


@app.get("/api/dashboard")
def get_dashboard(
    role: RoleType = Query(default="CEO"),
) -> dict[str, Any]:
    return build_dashboard_payload(role)


def build_budget_payload(role: RoleType) -> dict[str, Any]:
    """Build RBAC-scoped workforce budget planning payload."""
    dashboard = build_dashboard_payload(role)
    assumptions = STATE["budget_assumptions"]
    scoped_dept_names = {d["department"] for d in dashboard["departments"]}
    scoped_assumptions = {
        "note": assumptions["note"],
        "assumed_cost_per_head": {
            dept: cost
            for dept, cost in assumptions["assumed_cost_per_head"].items()
            if dept in scoped_dept_names
        },
        "hiring_one_time_pct": assumptions["hiring_one_time_pct"],
        "exit_one_time_pct": assumptions["exit_one_time_pct"],
        "ramp_up_months": assumptions["ramp_up_months"],
        "ramp_up_productivity_loss_pct": assumptions["ramp_up_productivity_loss_pct"],
        "horizon_months": assumptions["horizon_months"],
    }
    dept_budgets = [
        compute_department_budget(d, assumptions) for d in dashboard["departments"]
    ]
    summary = compute_budget_summary(dept_budgets)
    recommendations = build_budget_recommendations(
        dashboard["departments"], dept_budgets, dashboard["review_queue"]
    )
    return {
        "disclaimer": DISCLAIMER,
        "role": role,
        "role_scope": dashboard["role_scope"],
        "currency": assumptions["currency"],
        "assumptions": scoped_assumptions,
        "summary": summary,
        "departments": dept_budgets,
        "recommendations": recommendations,
    }


@app.get("/api/budget")
def get_budget(
    role: RoleType = Query(default="CEO"),
) -> dict[str, Any]:
    return build_budget_payload(role)


@app.post("/api/budget/scenario")
def post_budget_scenario(body: BudgetScenarioRequest) -> dict[str, Any]:
    _ensure_initialized()
    known_depts = {p["department"] for p in STATE["plans"]}
    if body.department not in known_depts:
        raise HTTPException(
            status_code=404,
            detail=f"Department '{body.department}' not found.",
        )
    if body.role == "ENG_DEPT_HEAD" and body.department != "Engineering":
        raise HTTPException(
            status_code=403,
            detail="Outside your current Engineering Department Head access scope.",
        )

    dashboard = build_dashboard_payload(body.role)
    dept_eval = next(
        (d for d in dashboard["departments"] if d["department"] == body.department),
        None,
    )
    if dept_eval is None:
        raise HTTPException(
            status_code=404,
            detail=f"Department '{body.department}' not available in role scope.",
        )
    return compute_budget_scenario(
        dept_eval=dept_eval,
        assumptions=STATE["budget_assumptions"],
        hires=body.hires,
        exits=body.exits,
    )


@app.get("/api/report/plan.pdf")
def get_plan_pdf(
    role: RoleType = Query(default="CEO"),
    department: str | None = Query(default=None),
    hires: int | None = Query(default=None, ge=0, le=20),
    exits: int | None = Query(default=None, ge=0, le=20),
) -> Response:
    _ensure_initialized()
    if department is not None:
        known_depts = {p["department"] for p in STATE["plans"]}
        if department not in known_depts:
            raise HTTPException(
                status_code=404,
                detail=f"Department '{department}' not found.",
            )
        if role == "ENG_DEPT_HEAD" and department != "Engineering":
            raise HTTPException(
                status_code=403,
                detail="Outside your current Engineering Department Head access scope.",
            )

    dashboard = build_dashboard_payload(role)
    budget = build_budget_payload(role)
    pdf_bytes = generate_plan_pdf(
        dashboard=dashboard,
        budget=budget,
        assumptions_raw=STATE["budget_assumptions"],
        selected_department=department,
        custom_hires=hires,
        custom_exits=exits,
    )
    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filename = f"workforce_plan_{role}_{date_str}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@app.post("/api/reviews/{flag_id}/resolve")
def resolve_review_flag(flag_id: str, body: ResolveRequest) -> dict[str, Any]:
    _ensure_initialized()
    if body.reviewer_role != "HR_REVIEWER":
        raise HTTPException(
            status_code=403,
            detail="Only HR_REVIEWER may resolve validation flags.",
        )

    target_flag = next(
        (fl for fl in STATE["review_flags"] if fl["id"] == flag_id), None
    )
    if target_flag is None:
        raise HTTPException(status_code=404, detail=f"Flag {flag_id} not found.")

    allowed_depts = {p["department"] for p in STATE["plans"]}
    if target_flag["department"] not in allowed_depts:
        raise HTTPException(
            status_code=403,
            detail=f"Flag {flag_id} is outside reviewer scope.",
        )

    now_iso = _utc_now_iso()
    target_flag["status"] = "RESOLVED"
    target_flag["resolved_at"] = now_iso
    target_flag["resolved_by"] = body.reviewer_role
    if body.note:
        target_flag["resolution_note"] = body.note

    audit_entry = {
        "id": f"AUD-{len(STATE['audit_log']) + 1:03d}",
        "timestamp": now_iso,
        "actor": body.reviewer_role,
        "department": target_flag["department"],
        "action": "REVIEW_FLAG_RESOLVED",
        "detail": (
            f"Resolved {flag_id} ({target_flag['department']} - "
            f"{target_flag['flag_type']}). Note: {body.note or 'Verified & cleared.'}"
        ),
    }
    STATE["audit_log"].insert(0, audit_entry)

    open_count = sum(1 for fl in STATE["review_flags"] if fl["status"] == "OPEN")
    return {
        "flag": target_flag,
        "open_review_flags": open_count,
        "audit_log": STATE["audit_log"],
    }


@app.post("/api/reviews/reset")
def reset_reviews() -> dict[str, Any]:
    _ensure_initialized()
    STATE["review_flags"] = copy.deepcopy(STATE["initial_flags"])
    STATE["audit_log"] = _initial_audit_log()
    return {
        "status": "reset",
        "open_review_flags": len(STATE["review_flags"]),
        "audit_log": STATE["audit_log"],
    }


def _is_rbac_restricted_question(question: str, role: RoleType) -> bool:
    """Return True if ENG_DEPT_HEAD asks about hidden departments or org-wide metrics."""
    if role != "ENG_DEPT_HEAD":
        return False
    q_lower = question.lower()
    restricted_terms = [
        "sales",
        "support",
        "operations",
        "marketing",
        "finance",
        "all departments",
        "other departments",
        "every department",
        "across departments",
        "org-wide",
        "org wide",
        "organization",
        "organisation",
        "company-wide",
        "company wide",
        "whole company",
        "entire company",
        "total headcount",
        "total employees",
        "1000",
        "1,000",
    ]
    return any(term in q_lower for term in restricted_terms)


def _extract_numbers(text: str) -> list[float]:
    cleaned = re.sub(r"(?<=\d),(?=\d)", "", text)
    return [float(m) for m in re.findall(r"\b\d+(?:\.\d+)?\b", cleaned)]


def _validate_ai_numbers(ai_answer: str, context_json: str) -> bool:
    """Verify every numeric token in AI output exists in context JSON or rule constants."""
    allowed = set(_extract_numbers(context_json))
    allowed.update({0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 12.0, 30.0, 65.0, 0.65, 3.8, 3.2, 1.8})
    for num in _extract_numbers(ai_answer):
        if num not in allowed:
            return False
    return True


def _build_deterministic_answer(
    question: str,
    role: RoleType,
    dashboard: dict[str, Any],
    budget_payload: dict[str, Any] | None = None,
) -> tuple[str, list[str]]:
    """Compute a grounded deterministic answer and explicit citations from scoped data."""
    q_lower = question.lower()
    depts = dashboard["departments"]
    summary = dashboard["summary"]
    citations: list[str] = []

    if _is_rbac_restricted_question(question, role):
        eng = next((d for d in depts if d["department"] == "Engineering"), None)
        eng_summary = (
            f"{eng['metrics']['current']} current employees, {eng['overall_status']} status, "
            f"+{eng['metrics']['hiring_gap']} hiring gap"
            if eng
            else "Engineering metrics only"
        )
        citations.append("RBAC Policy: ENG_DEPT_HEAD restricted to Engineering only.")
        return (
            f"Outside your current Engineering Department Head access scope. "
            f"Your role only permits access to Engineering ({eng_summary}); "
            f"other departments and org-wide totals are hidden.",
            citations,
        )

    if "last quarter" in q_lower or "changed" in q_lower or "quarter" in q_lower:
        changes = []
        for d in depts:
            prev = d["last_quarter_status"]
            curr = d["overall_status"]
            if prev != curr:
                changes.append(f"{d['department']}: {prev} -> {curr}")
            else:
                changes.append(f"{d['department']}: unchanged ({curr})")
        citations.append("Quarterly comparison: department_plans.json (last_quarter_status)")
        return (
            "Compared with last quarter: " + "; ".join(changes) + ".",
            citations,
        )

    if "engineering" in q_lower or "red" in q_lower or "override" in q_lower:
        eng = next((d for d in depts if d["department"] == "Engineering"), None)
        if eng:
            m = eng["metrics"]
            attr_risk = eng["ml_forecast"]["dept_attrition_risk_pct"]
            citations.append("Rule Override: Critical skill held by <= 1 employee -> skills=RED")
            citations.append(
                f"Hiring Gap Formula: {m['required']} required - {m['projected_available']} "
                f"projected available = +{m['hiring_gap']} ({m['hiring_gap_pct']}% >= 6% threshold)"
            )
            citations.append(f"Chance next month is a high-exit month (illustrative): {attr_risk}%")
            return (
                f"Engineering is marked RED via critical-risk override. "
                f"First, the critical skill 'Cloud Security Architecture' is held by only 1 employee, "
                f"creating a key-person continuity risk. Second, projected available headcount is "
                f"{m['projected_available']} ({m['current']} current - {m['expected_exits']} exits + "
                f"{m['confirmed_incoming']} incoming) against {m['required']} required, leaving a "
                f"+{m['hiring_gap']} hiring gap ({m['hiring_gap_pct']}% >= 6% threshold), with a "
                f"{attr_risk}% chance next month is a high-exit month (illustrative).",
                citations,
            )

    if "cost" in q_lower or "budget" in q_lower or "close the hiring gap" in q_lower or "close hiring gap" in q_lower:
        bp = budget_payload or build_budget_payload(role)
        bsum = bp["summary"]
        gap_depts = sorted(
            [b for b in bp["departments"] if b["hiring_gap"] > 0],
            key=lambda x: x["hiring_gap"],
            reverse=True,
        )
        dept_parts = [
            f"{b['department']} (+{b['hiring_gap']} roles: INR {b['gap_close_one_time']:,.0f} one-time + INR {b['gap_close_run_6m']:,.0f} 6-month run-rate = INR {b['gap_close_total_6m']:,.0f})"
            for b in gap_depts
        ]
        citations.append(
            f"Budget Formula: gap_close_one_time = hiring_gap * assumed_cost_per_head * {bp['assumptions']['hiring_one_time_pct']}; "
            f"gap_close_run_6m = hiring_gap * (assumed_cost_per_head / 12) * {bp['assumptions']['horizon_months']}"
        )
        citations.append(
            f"Scoped Gap-Closure Total (6m): INR {bsum['gap_close_one_time']:,.0f} one-time + "
            f"INR {bsum['gap_close_run_6m']:,.0f} run-rate = INR {bsum['gap_close_total_6m']:,.0f}"
        )
        if not dept_parts:
            return (
                f"No hiring gaps remain in your current scope; 6-month plan cost is INR {bsum['plan_6m']:,.0f}.",
                citations,
            )
        return (
            f"Closing the +{bsum['total_hiring_gap']} hiring gap(s) over 6 months costs "
            f"INR {bsum['gap_close_total_6m']:,.0f} total (INR {bsum['gap_close_one_time']:,.0f} one-time hiring cost "
            f"+ INR {bsum['gap_close_run_6m']:,.0f} 6-month run-rate), using illustrative assumed cost-per-head assumptions. "
            f"Breakdown: {'; '.join(dept_parts)}.",
            citations,
        )

    if "forecast" in q_lower or "ml" in q_lower or "confidence" in q_lower or "hiring" in q_lower:
        ranked_depts = sorted(
            [d for d in depts if d["metrics"]["hiring_gap"] > 0],
            key=lambda x: x["metrics"]["hiring_gap"],
            reverse=True,
        )
        gap_parts = [
            f"{d['department']} (+{d['metrics']['hiring_gap']}, {d['overall_status']}, trend headcount {d['ml_forecast']['trend_projected_headcount']}, R^2={d['ml_forecast']['r2_confidence']})"
            for d in ranked_depts
        ]
        citations.append(f"Org Hiring Gap: +{summary['total_projected_hires']} across scoped departments")
        citations.append("ML Pipeline: LinearRegression 6-month demand & R^2 confidence check")
        return (
            f"Total projected hiring gap is +{summary['total_projected_hires']} roles over the next 6-12 months. "
            f"Ranked by priority: {'; '.join(gap_parts) if gap_parts else 'All departments balanced'}.",
            citations,
        )

    if "data" in q_lower or "quality" in q_lower or "flag" in q_lower or "review" in q_lower:
        open_flags = [fl for fl in dashboard["review_queue"] if fl["status"] == "OPEN"]
        citations.append(
            f"Data Quality: {summary['data_completeness_pct']}% completeness, "
            f"{summary['data_freshness_pct']}% freshness"
        )
        return (
            f"Data completeness is {summary['data_completeness_pct']}% and freshness is "
            f"{summary['data_freshness_pct']}%. There are {len(open_flags)} open review flags "
            f"in your scope.",
            citations,
        )

    # General executive summary
    citations.append(
        f"Org Health: {summary['green_count']} GREEN, {summary['amber_count']} AMBER, {summary['red_count']} RED"
    )
    citations.append(f"Total Projected Hires: +{summary['total_projected_hires']}")
    return (
        f"Across {summary['total_employees']} scoped employees, department health is "
        f"{summary['green_count']} GREEN, {summary['amber_count']} AMBER, and "
        f"{summary['red_count']} RED, with a total projected hiring gap of "
        f"+{summary['total_projected_hires']} and {summary['open_review_flags']} open review flags.",
        citations,
    )


def _compact_ai_context(
    dashboard: dict[str, Any], budget_payload: dict[str, Any] | None = None
) -> dict[str, Any]:
    """Build strictly aggregated, zero-PII JSON context for Ollama."""
    bp = budget_payload
    ctx: dict[str, Any] = {
        "role_scope": dashboard["role_scope"],
        "summary": dashboard["summary"],
        "departments": [
            {
                "department": d["department"],
                "health_status": d["overall_status"],
                "last_quarter_status": d["last_quarter_status"],
                "override_triggered": d["override_triggered"],
                "data_confidence": d["data_confidence"],
                "signals": d["signals"],
                "metrics": {
                    "required": d["metrics"]["required"],
                    "current": d["metrics"]["current"],
                    "expected_exits": d["metrics"]["expected_exits"],
                    "confirmed_incoming": d["metrics"]["confirmed_incoming"],
                    "projected_available": d["metrics"]["projected_available"],
                    "hiring_gap": d["metrics"]["hiring_gap"],
                    "hiring_gap_pct": d["metrics"]["hiring_gap_pct"],
                    "avg_performance": d["metrics"]["avg_performance"],
                    "critical_skill_holders": d["metrics"]["critical_skill_holders"],
                },
                "ml_forecast": {
                    "trend_projected_headcount": d["ml_forecast"]["trend_projected_headcount"],
                    "r2_confidence": d["ml_forecast"]["r2_confidence"],
                    "low_confidence": d["ml_forecast"]["low_confidence"],
                    "chance_next_month_high_exit_pct": d["ml_forecast"]["dept_attrition_risk_pct"],
                    "attrition_model_note": "Chance next month is a high-exit month (illustrative)",
                },
                "reasons": d["reasons"],
            }
            for d in dashboard["departments"]
        ],
        "open_review_flags": [
            {
                "id": fl["id"],
                "department": fl["department"],
                "flag_type": fl["flag_type"],
                "severity": fl["severity"],
                "issue": fl["issue"],
            }
            for fl in dashboard["review_queue"]
            if fl["status"] == "OPEN"
        ],
    }
    if bp is not None:
        ctx["budget"] = {
            "currency": bp["currency"],
            "horizon_months": bp["assumptions"]["horizon_months"],
            "hiring_one_time_pct": bp["assumptions"]["hiring_one_time_pct"],
            "summary": bp["summary"],
            "departments": [
                {
                    "department": b["department"],
                    "assumed_cost_per_head": b["assumed_cost_per_head"],
                    "hiring_gap": b["hiring_gap"],
                    "gap_close_one_time": b["gap_close_one_time"],
                    "gap_close_run_6m": b["gap_close_run_6m"],
                    "gap_close_total_6m": b["gap_close_total_6m"],
                    "plan_6m": b["plan_6m"],
                    "fully_staffed_6m": b["fully_staffed_6m"],
                }
                for b in bp["departments"]
            ],
        }
    return ctx


@app.post("/api/ask")
async def ask_assistant(body: AskRequest) -> dict[str, Any]:
    dashboard = build_dashboard_payload(body.role)
    budget_payload = build_budget_payload(body.role)
    det_answer, citations = _build_deterministic_answer(
        body.question, body.role, dashboard, budget_payload
    )

    start_ts = time.perf_counter()

    # Enforce RBAC refusal deterministically before calling Ollama
    if _is_rbac_restricted_question(body.question, body.role):
        latency_ms = int((time.perf_counter() - start_ts) * 1000)
        return {
            "mode": (
                f"Local Ollama ({OLLAMA_MODEL}) — RBAC Enforced"
                if (body.use_ai and AI_ENABLED)
                else "Non-AI Deterministic Rules Mode"
            ),
            "engine_used": "rbac-guard",
            "fallback_triggered": False,
            "latency_ms": latency_ms,
            "answer": det_answer,
            "citations": citations,
            "ai_note": None if AI_ENABLED else HOSTED_AI_NOTE,
        }

    if not body.use_ai or not AI_ENABLED or not OLLAMA_BASE_URL:
        latency_ms = int((time.perf_counter() - start_ts) * 1000)
        fallback_triggered = bool(body.use_ai and (not AI_ENABLED or not OLLAMA_BASE_URL))
        return {
            "mode": "Non-AI Deterministic Rules Mode",
            "engine_used": "deterministic-rules",
            "fallback_triggered": fallback_triggered,
            "latency_ms": latency_ms,
            "answer": det_answer,
            "citations": citations,
            "ai_note": HOSTED_AI_NOTE if (not AI_ENABLED or fallback_triggered) else None,
        }

    context_json = json.dumps(
        _compact_ai_context(dashboard, budget_payload), separators=(",", ":")
    )
    system_prompt = (
        "You are Workforce Compass, an executive workforce intelligence assistant. "
        "Answer ONLY using the verified JSON data provided. Never invent numbers or "
        "predict individual employee exits. Keep answers concise (Maximum 3 sentences.) "
        "for a CEO. If the user asks about a department not present in the JSON due to "
        "role permissions, state clearly that it is outside their RBAC access scope."
    )
    user_prompt = (
        f"Question: {body.question}\n\n"
        f"Verified Aggregated Workforce JSON:\n{context_json}"
    )

    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "options": {"temperature": 0.1, "num_predict": 220},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(OLLAMA_TIMEOUT_SECONDS, connect=2.0)
        ) as client:
            resp = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
            ai_answer = data.get("message", {}).get("content", "").strip()
            if not ai_answer:
                raise ValueError("Empty response from Ollama")
            if not _validate_ai_numbers(ai_answer, context_json):
                raise ValueError("Unverified numeric claim in Ollama output")

        latency_ms = int((time.perf_counter() - start_ts) * 1000)
        return {
            "mode": f"Local Ollama ({OLLAMA_MODEL}) — Grounded",
            "engine_used": OLLAMA_MODEL,
            "fallback_triggered": False,
            "latency_ms": latency_ms,
            "answer": ai_answer,
            "citations": citations,
            "ai_note": None,
        }
    except Exception:
        latency_ms = int((time.perf_counter() - start_ts) * 1000)
        return {
            "mode": "Non-AI Deterministic Rules Mode",
            "engine_used": "deterministic-rules",
            "fallback_triggered": True,
            "latency_ms": latency_ms,
            "answer": det_answer,
            "citations": citations,
            "ai_note": HOSTED_AI_NOTE,
        }
