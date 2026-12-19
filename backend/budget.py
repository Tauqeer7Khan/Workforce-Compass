"""Deterministic department-level workforce cost planning engine."""

from __future__ import annotations

import math
from typing import Any

from engine import classify_headcount_status

_STATUS_PRIORITY = {"RED": 0, "AMBER": 1, "GREEN": 2}


def _round_money(value: float) -> float:
    return round(float(value), 2)


def compute_department_budget(
    dept_eval: dict[str, Any],
    assumptions: dict[str, Any],
) -> dict[str, Any]:
    """Compute deterministic 6-month workforce cost plan and gap-closure figures."""
    dept_name = str(dept_eval["department"])
    metrics = dept_eval["metrics"]

    annual = float(assumptions["assumed_cost_per_head"][dept_name])
    horizon = int(assumptions["horizon_months"])
    hire_pct = float(assumptions["hiring_one_time_pct"])
    exit_pct = float(assumptions["exit_one_time_pct"])
    monthly = annual / 12.0

    current = int(metrics["current"])
    required = int(metrics["required"])
    expected_exits = int(metrics["expected_exits"])
    confirmed_incoming = int(metrics["confirmed_incoming"])
    projected_available = int(metrics["projected_available"])
    hiring_gap = int(metrics["hiring_gap"])

    run_rate_6m = current * monthly * horizon
    plan_6m = (
        projected_available * monthly * horizon
        + expected_exits * annual * exit_pct
        + confirmed_incoming * annual * hire_pct
    )
    gap_close_one_time = hiring_gap * annual * hire_pct
    gap_close_run_6m = hiring_gap * monthly * horizon
    gap_close_total_6m = gap_close_one_time + gap_close_run_6m
    fully_staffed_6m = plan_6m + gap_close_total_6m

    return {
        "department": dept_name,
        "overall_status": dept_eval["overall_status"],
        "assumed_cost_per_head": _round_money(annual),
        "monthly_cost_per_head": _round_money(monthly),
        "current": current,
        "required": required,
        "projected_available": projected_available,
        "hiring_gap": hiring_gap,
        "run_rate_6m": _round_money(run_rate_6m),
        "plan_6m": _round_money(plan_6m),
        "gap_close_one_time": _round_money(gap_close_one_time),
        "gap_close_run_6m": _round_money(gap_close_run_6m),
        "gap_close_total_6m": _round_money(gap_close_total_6m),
        "fully_staffed_6m": _round_money(fully_staffed_6m),
    }


def compute_budget_summary(dept_budgets: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate department budget totals across the visible RBAC scope."""
    return {
        "total_hiring_gap": sum(int(d["hiring_gap"]) for d in dept_budgets),
        "run_rate_6m": _round_money(sum(float(d["run_rate_6m"]) for d in dept_budgets)),
        "plan_6m": _round_money(sum(float(d["plan_6m"]) for d in dept_budgets)),
        "gap_close_one_time": _round_money(
            sum(float(d["gap_close_one_time"]) for d in dept_budgets)
        ),
        "gap_close_run_6m": _round_money(
            sum(float(d["gap_close_run_6m"]) for d in dept_budgets)
        ),
        "gap_close_total_6m": _round_money(
            sum(float(d["gap_close_total_6m"]) for d in dept_budgets)
        ),
        "fully_staffed_6m": _round_money(
            sum(float(d["fully_staffed_6m"]) for d in dept_budgets)
        ),
    }


def compute_budget_scenario(
    dept_eval: dict[str, Any],
    assumptions: dict[str, Any],
    hires: int,
    exits: int,
) -> dict[str, Any]:
    """Compute deterministic hire/exit scenario impact for one department."""
    dept_name = str(dept_eval["department"])
    metrics = dept_eval["metrics"]

    annual = float(assumptions["assumed_cost_per_head"][dept_name])
    horizon = int(assumptions["horizon_months"])
    hire_pct = float(assumptions["hiring_one_time_pct"])
    exit_pct = float(assumptions["exit_one_time_pct"])
    ramp_months = int(assumptions["ramp_up_months"])
    ramp_loss_pct = float(assumptions["ramp_up_productivity_loss_pct"])
    monthly = annual / 12.0

    required = int(metrics["required"])
    projected_available = int(metrics["projected_available"])

    # Hire impact
    hire_one_time = hires * annual * hire_pct
    hire_monthly_added = hires * monthly
    hire_six_month_cost = hire_one_time + hire_monthly_added * horizon
    hire_annual_added = hires * annual
    ramp_gap_value = hires * monthly * ramp_months * ramp_loss_pct

    # Exit impact
    exit_monthly_saved = exits * monthly
    exit_one_time_cost = exits * annual * exit_pct
    exit_six_month_net_saving = exit_monthly_saved * horizon - exit_one_time_cost
    payback_months = (
        math.ceil(exit_one_time_cost / exit_monthly_saved)
        if exits > 0 and exit_monthly_saved > 0
        else None
    )

    # Net impact
    net_monthly_change = hires * monthly - exits * monthly
    net_six_month_cost = hire_six_month_cost - exit_six_month_net_saving
    new_projected_available = projected_available + hires - exits
    new_hiring_gap = max(0, required - new_projected_available)
    new_headcount_status = classify_headcount_status(new_hiring_gap, required)

    return {
        "department": dept_name,
        "currency": assumptions["currency"],
        "hires": hires,
        "exits": exits,
        "hire": {
            "one_time": _round_money(hire_one_time),
            "monthly_added": _round_money(hire_monthly_added),
            "six_month_cost": _round_money(hire_six_month_cost),
            "annual_run_rate_added": _round_money(hire_annual_added),
            "ramp_up_productivity_gap_value": _round_money(ramp_gap_value),
            "ramp_up_note": "Informational productivity value only, not cash outflow.",
        },
        "exit": {
            "monthly_saved": _round_money(exit_monthly_saved),
            "one_time_exit_cost": _round_money(exit_one_time_cost),
            "six_month_net_saving": _round_money(exit_six_month_net_saving),
            "payback_months": payback_months,
        },
        "net": {
            "net_monthly_run_rate_change": _round_money(net_monthly_change),
            "net_six_month_cost": _round_money(net_six_month_cost),
            "new_projected_available": new_projected_available,
            "new_hiring_gap": new_hiring_gap,
            "new_headcount_status": new_headcount_status,
        },
    }


def _fmt_inr(amount: float) -> str:
    return f"INR {amount:,.0f}"


def build_budget_recommendations(
    departments: list[dict[str, Any]],
    dept_budgets: list[dict[str, Any]],
    review_queue: list[dict[str, Any]],
) -> dict[str, list[str]]:
    """Build deterministic CEO and HR recommendations (max 4 each), ranked by gap then status."""
    budget_by_dept = {b["department"]: b for b in dept_budgets}
    ranked = sorted(
        departments,
        key=lambda d: (
            -int(d["metrics"]["hiring_gap"]),
            _STATUS_PRIORITY.get(str(d["overall_status"]), 9),
            str(d["department"]),
        ),
    )

    ceo_recs: list[str] = []
    for d in ranked:
        if len(ceo_recs) >= 4:
            break
        dept_name = str(d["department"])
        gap = int(d["metrics"]["hiring_gap"])
        b = budget_by_dept[dept_name]
        if gap > 0:
            monthly_run = gap * float(b["monthly_cost_per_head"])
            ceo_recs.append(
                f"Approve +{gap} headcount budget for {dept_name} ({d['overall_status']}): "
                f"{_fmt_inr(b['gap_close_one_time'])} one-time hiring cost and "
                f"{_fmt_inr(monthly_run)}/month run-rate."
            )

    # Prioritise single-holder critical skills within approved roles
    for d in ranked:
        if len(ceo_recs) >= 4:
            break
        crit_holders = d["metrics"].get("critical_skill_holders", {})
        single_skills = [s for s, cnt in crit_holders.items() if int(cnt) <= 1]
        if single_skills:
            ceo_recs.append(
                f"Prioritise coverage of single-holder critical skill(s) "
                f"({', '.join(single_skills)}) within {d['department']}'s approved roles."
            )

    healthy_names = [
        str(d["department"]) for d in ranked if d["overall_status"] == "GREEN" and int(d["metrics"]["hiring_gap"]) == 0
    ]
    if healthy_names and len(ceo_recs) < 4:
        ceo_recs.append(
            f"No action needed for healthy departments ({', '.join(healthy_names)})."
        )

    hr_recs: list[str] = []
    open_flags = [fl for fl in review_queue if fl["status"] == "OPEN"]
    if open_flags:
        hr_recs.append(
            f"Resolve {len(open_flags)} open data-quality flag(s) in the review queue "
            f"before sharing the workforce cost plan."
        )

    low_conf_depts = [
        str(d["department"])
        for d in ranked
        if d.get("ml_forecast", {}).get("low_confidence")
    ]
    if low_conf_depts:
        hr_recs.append(
            f"Treat low-confidence trend projections for {', '.join(low_conf_depts)} "
            f"as indicative only and confirm against the approved headcount plan."
        )

    hr_recs.append(
        "Confirm illustrative assumed cost-per-head and one-time percentage assumptions "
        "with financial leadership before releasing the plan."
    )

    return {
        "ceo": ceo_recs[:4],
        "hr": hr_recs[:4],
    }
