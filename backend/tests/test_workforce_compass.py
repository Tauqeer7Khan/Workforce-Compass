"""Pytest suite for Workforce Compass thresholds, distribution, decoupling, and RBAC."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from engine import evaluate_department_health  # noqa: E402
from main import _validate_ai_numbers, app  # noqa: E402


def _make_dept_df(
    dept: str,
    count: int,
    perf: float,
    crit_holders: int,
) -> pd.DataFrame:
    rows = []
    for i in range(count):
        is_crit = i < crit_holders
        rows.append(
            {
                "employee_id": f"EMP-T-{i:04d}",
                "department": dept,
                "city": "Bengaluru",
                "tenure_months": 24,
                "performance_score": perf,
                "primary_skill": "Core Skill" if is_crit else "General Skill",
                "is_critical_skill": is_crit,
                "last_updated_days_ago": 5,
            }
        )
    return pd.DataFrame(rows)


def _ml_stub(low_confidence: bool = False) -> dict:
    return {
        "trend_projected_headcount": 50,
        "r2_confidence": 0.50 if low_confidence else 0.95,
        "low_confidence": low_confidence,
        "dept_attrition_risk_pct": 15.0,
        "attrition_model_note": "Illustrative",
        "series": [],
    }


@pytest.mark.parametrize(
    "perf,expected",
    [
        (3.80, "GREEN"),
        (3.79, "AMBER"),
        (3.20, "AMBER"),
        (3.19, "RED"),
    ],
)
def test_performance_threshold_boundaries(perf: float, expected: str) -> None:
    df = _make_dept_df("TestDept", count=50, perf=perf, crit_holders=3)
    plan = {
        "department": "TestDept",
        "required": 50,
        "current": 50,
        "expected_exits": 0,
        "confirmed_incoming": 0,
        "approved_transfers": 0,
    }
    res = evaluate_department_health(plan, df, _ml_stub(), [])
    assert res["signals"]["performance"] == expected


@pytest.mark.parametrize(
    "exits,expected",
    [
        (6, "RED"),     # 6.0% -> RED
        (2, "AMBER"),   # 2.0% >= 1.8% -> AMBER
        (1, "GREEN"),   # 1.0% < 1.8% -> GREEN
    ],
)
def test_attrition_threshold_boundaries(exits: int, expected: str) -> None:
    df = _make_dept_df("TestDept", count=100, perf=4.0, crit_holders=3)
    plan = {
        "department": "TestDept",
        "required": 100,
        "current": 100,
        "expected_exits": exits,
        "confirmed_incoming": exits,
        "approved_transfers": 0,
    }
    res = evaluate_department_health(plan, df, _ml_stub(), [])
    assert res["signals"]["attrition"] == expected


def test_skills_and_headcount_override_boundaries() -> None:
    # Single critical skill holder -> skills RED + override_triggered
    df_one = _make_dept_df("TestDept", count=50, perf=4.2, crit_holders=1)
    plan_ok = {
        "department": "TestDept",
        "required": 50,
        "current": 50,
        "expected_exits": 0,
        "confirmed_incoming": 0,
        "approved_transfers": 0,
    }
    res_one = evaluate_department_health(plan_ok, df_one, _ml_stub(), [])
    assert res_one["signals"]["skills"] == "RED"
    assert res_one["overall_status"] == "RED"
    assert res_one["override_triggered"] is True

    # Two critical skill holders -> skills AMBER, no override
    df_two = _make_dept_df("TestDept", count=50, perf=4.2, crit_holders=2)
    res_two = evaluate_department_health(plan_ok, df_two, _ml_stub(), [])
    assert res_two["signals"]["skills"] == "AMBER"
    assert res_two["override_triggered"] is False

    # Hiring gap >= 6% -> headcount RED + override_triggered
    df_three = _make_dept_df("TestDept", count=47, perf=4.2, crit_holders=3)
    plan_gap = {
        "department": "TestDept",
        "required": 50,
        "current": 47,
        "expected_exits": 0,
        "confirmed_incoming": 0,
        "approved_transfers": 0,
    }
    res_gap = evaluate_department_health(plan_gap, df_three, _ml_stub(), [])
    assert res_gap["signals"]["headcount"] == "RED"
    assert res_gap["overall_status"] == "RED"
    assert res_gap["override_triggered"] is True


def test_calibrated_distribution_and_flag_decoupling() -> None:
    with TestClient(app) as client:
        client.post("/api/reviews/reset")
        ceo = client.get("/api/dashboard?role=CEO").json()
        s = ceo["summary"]
        assert s["green_count"] == 3
        assert s["amber_count"] == 2
        assert s["red_count"] == 1
        assert s["total_projected_hires"] == 7

        sales_before = next(d for d in ceo["departments"] if d["department"] == "Sales")
        assert sales_before["overall_status"] == "AMBER"
        assert sales_before["signals"]["skills"] == "GREEN"
        assert sales_before["data_confidence"] == "LOW"

        # Resolving FLAG-002 (Sales MISSING_SKILL) must NOT change Sales business health status
        res = client.post(
            "/api/reviews/FLAG-002/resolve",
            json={"reviewer_role": "HR_REVIEWER", "note": "Verified"},
        )
        assert res.status_code == 200
        ceo_after = client.get("/api/dashboard?role=CEO").json()
        sales_after = next(
            d for d in ceo_after["departments"] if d["department"] == "Sales"
        )
        assert sales_after["overall_status"] == sales_before["overall_status"]
        assert sales_after["signals"] == sales_before["signals"]
        client.post("/api/reviews/reset")


def test_rbac_enforcement_across_dashboard_resolve_and_ask() -> None:
    with TestClient(app) as client:
        client.post("/api/reviews/reset")

        # Resolve restricted to HR_REVIEWER
        r_ceo = client.post(
            "/api/reviews/FLAG-001/resolve",
            json={"reviewer_role": "CEO", "note": "Attempt"},
        )
        assert r_ceo.status_code == 403

        r_eng = client.post(
            "/api/reviews/FLAG-001/resolve",
            json={"reviewer_role": "ENG_DEPT_HEAD", "note": "Attempt"},
        )
        assert r_eng.status_code == 403

        # Resolve Sales flag as HR_REVIEWER, then check ENG_DEPT_HEAD audit_log & summary
        r_hr = client.post(
            "/api/reviews/FLAG-001/resolve",
            json={"reviewer_role": "HR_REVIEWER", "note": "Quarantined"},
        )
        assert r_hr.status_code == 200

        eng_dash = client.get("/api/dashboard?role=ENG_DEPT_HEAD").json()
        assert [d["department"] for d in eng_dash["departments"]] == ["Engineering"]
        assert eng_dash["review_queue"] == []
        assert eng_dash["audit_log"] == []
        assert eng_dash["summary"]["data_completeness_pct"] == 100.0
        assert eng_dash["summary"]["data_freshness_pct"] == 100.0

        # /api/ask RBAC refusal for org-wide & hidden-dept queries (AI and Non-AI)
        for q in [
            "How is Sales performing?",
            "What is the total headcount across all departments?",
        ]:
            for use_ai in (True, False):
                ask = client.post(
                    "/api/ask",
                    json={"question": q, "role": "ENG_DEPT_HEAD", "use_ai": use_ai},
                ).json()
                assert ask["engine_used"] == "rbac-guard"
                assert "Outside your current Engineering Department Head access scope" in ask["answer"]

        client.post("/api/reviews/reset")


def test_ai_numeric_validation() -> None:
    ctx = '{"current":47,"hiring_gap":4,"hiring_gap_pct":8.0}'
    assert _validate_ai_numbers("Engineering has 47 employees and a +4 gap (8%).", ctx) is True
    assert _validate_ai_numbers("Engineering has 999 employees.", ctx) is False


def test_budget_engine_calculations_and_rbac() -> None:
    with TestClient(app) as client:
        ceo_budget = client.get("/api/budget?role=CEO").json()
        assert ceo_budget["currency"] == "INR"
        assert len(ceo_budget["departments"]) == 6
        assert len(ceo_budget["recommendations"]["ceo"]) <= 4
        assert len(ceo_budget["recommendations"]["hr"]) <= 4

        eng_budget = next(
            d for d in ceo_budget["departments"] if d["department"] == "Engineering"
        )
        assert eng_budget["hiring_gap"] == 4
        assert eng_budget["gap_close_one_time"] == 2_240_000
        assert eng_budget["gap_close_run_6m"] == 5_600_000
        assert eng_budget["gap_close_total_6m"] == 7_840_000

        # Engineering hire 2
        hire_res = client.post(
            "/api/budget/scenario",
            json={"role": "CEO", "department": "Engineering", "hires": 2, "exits": 0},
        )
        assert hire_res.status_code == 200
        hire_data = hire_res.json()["hire"]
        assert hire_data["one_time"] == 1_120_000
        assert hire_data["monthly_added"] == pytest.approx(466_666.67, abs=1)
        assert hire_data["six_month_cost"] == 3_920_000

        # Engineering exit 1
        exit_res = client.post(
            "/api/budget/scenario",
            json={"role": "CEO", "department": "Engineering", "hires": 0, "exits": 1},
        )
        assert exit_res.status_code == 200
        exit_data = exit_res.json()["exit"]
        assert exit_data["monthly_saved"] == pytest.approx(233_333.33, abs=1)
        assert exit_data["one_time_exit_cost"] == 840_000
        assert exit_data["six_month_net_saving"] == 560_000
        assert exit_data["payback_months"] == 4

        # Validation bounds (0..20)
        bad_bounds = client.post(
            "/api/budget/scenario",
            json={"role": "CEO", "department": "Engineering", "hires": 21, "exits": 0},
        )
        assert bad_bounds.status_code == 422

        # RBAC: ENG_DEPT_HEAD sees only Engineering in /api/budget & 403 on Sales scenario
        eng_only = client.get("/api/budget?role=ENG_DEPT_HEAD").json()
        assert [d["department"] for d in eng_only["departments"]] == ["Engineering"]
        assert list(eng_only["assumptions"]["assumed_cost_per_head"].keys()) == [
            "Engineering"
        ]

        forbidden = client.post(
            "/api/budget/scenario",
            json={
                "role": "ENG_DEPT_HEAD",
                "department": "Sales",
                "hires": 1,
                "exits": 0,
            },
        )
        assert forbidden.status_code == 403

        # /api/ask deterministic budget question (CEO & ENG_DEPT_HEAD)
        ask_ceo = client.post(
            "/api/ask",
            json={
                "question": "What will it cost to close the hiring gaps?",
                "role": "CEO",
                "use_ai": False,
            },
        ).json()
        assert "7,840,000" in ask_ceo["answer"]

        ask_eng = client.post(
            "/api/ask",
            json={
                "question": "What will it cost to close the hiring gaps?",
                "role": "ENG_DEPT_HEAD",
                "use_ai": False,
            },
        ).json()
        assert "7,840,000" in ask_eng["answer"]
        assert "Sales" not in ask_eng["answer"]


def test_plan_pdf_generation_and_rbac() -> None:
    from io import BytesIO
    from pypdf import PdfReader

    with TestClient(app) as client:
        # CEO PDF
        ceo_res = client.get("/api/report/plan.pdf?role=CEO&department=Engineering&hires=2&exits=0")
        assert ceo_res.status_code == 200
        assert ceo_res.headers["content-type"].startswith("application/pdf")
        assert "workforce_plan_CEO_" in ceo_res.headers.get("content-disposition", "")
        assert ceo_res.content.startswith(b"%PDF")

        ceo_reader = PdfReader(BytesIO(ceo_res.content))
        assert len(ceo_reader.pages) == 3
        ceo_text = "\n".join(page.extract_text() or "" for page in ceo_reader.pages)
        for dept in ["Engineering", "Sales", "Support", "Operations", "Marketing", "Finance"]:
            assert dept in ceo_text

        # ENG_DEPT_HEAD PDF
        eng_res = client.get("/api/report/plan.pdf?role=ENG_DEPT_HEAD")
        assert eng_res.status_code == 200
        assert eng_res.headers["content-type"].startswith("application/pdf")
        assert eng_res.content.startswith(b"%PDF")

        eng_reader = PdfReader(BytesIO(eng_res.content))
        assert len(eng_reader.pages) == 3
        eng_text = "\n".join(page.extract_text() or "" for page in eng_reader.pages)
        assert "Engineering" in eng_text
        for forbidden in ["Sales", "Support", "Operations", "Marketing", "Finance"]:
            assert forbidden not in eng_text

        # Out-of-scope department param returns 403 for ENG_DEPT_HEAD
        bad_res = client.get("/api/report/plan.pdf?role=ENG_DEPT_HEAD&department=Sales")
        assert bad_res.status_code == 403


def test_ai_disabled_gate_and_fast_rules_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    import main

    monkeypatch.setattr(main, "AI_ENABLED", False)
    with TestClient(app) as client:
        h = client.get("/api/health").json()
        assert h["status"] == "ok"
        assert h["ai_enabled"] is False
        assert h["ai_status"] == "disabled"
        assert h["ollama_connected"] is False

        res = client.post(
            "/api/ask",
            json={"question": "Why is Engineering marked red?", "role": "CEO", "use_ai": True},
        ).json()
        assert res["mode"] == "Non-AI Deterministic Rules Mode"
        assert res["engine_used"] == "deterministic-rules"
        assert res["fallback_triggered"] is True
        assert res["latency_ms"] < 1000
        assert "Local AI runs on the presenter's machine" in (res.get("ai_note") or "")


def test_ai_enabled_unreachable_ollama_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    import main

    monkeypatch.setattr(main, "AI_ENABLED", True)
    monkeypatch.setattr(main, "OLLAMA_BASE_URL", "http://127.0.0.1:19999")
    with TestClient(app) as client:
        h = client.get("/api/health").json()
        assert h["status"] == "ok"
        assert h["ai_enabled"] is True
        assert h["ai_status"] == "offline"
        assert h["ollama_connected"] is False

        res = client.post(
            "/api/ask",
            json={"question": "Why is Engineering marked red?", "role": "CEO", "use_ai": True},
        ).json()
        assert res["mode"] == "Non-AI Deterministic Rules Mode"
        assert res["engine_used"] == "deterministic-rules"
        assert res["fallback_triggered"] is True
        assert res["latency_ms"] < 2000
        assert "Local AI runs on the presenter's machine" in (res.get("ai_note") or "")
