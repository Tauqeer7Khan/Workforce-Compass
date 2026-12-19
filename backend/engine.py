"""Core Workforce Compass validation, ML forecasting, and health evaluation engine.

Strictly scoped to department-level workforce intelligence:
  - Data quality validation & quarantine
  - Department-level LinearRegression headcount demand forecasting
  - Department-level LogisticRegression aggregate attrition risk estimation
  - Deterministic rules & critical-risk override evaluation (health_status)
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def validate_workforce_data(employees_df: pd.DataFrame) -> dict[str, Any]:
    """Audit employee records for duplicates, missing fields, and staleness."""
    review_flags: list[dict[str, Any]] = []
    flag_counter = 1

    # 1. Quarantine duplicate employee_id rows before computing any metrics
    dup_mask = employees_df.duplicated(subset=["employee_id"], keep="first")
    quarantined_df = employees_df.loc[dup_mask].copy()
    clean_df = employees_df.loc[~dup_mask].copy()

    if not quarantined_df.empty:
        for dept, group in quarantined_df.groupby("department"):
            ids = ", ".join(group["employee_id"].astype(str).tolist())
            review_flags.append(
                {
                    "id": f"FLAG-{flag_counter:03d}",
                    "department": str(dept),
                    "flag_type": "DUPLICATE_ID",
                    "severity": "HIGH",
                    "issue": f"{len(group)} duplicate employee_id record(s) quarantined ({ids}).",
                    "status": "OPEN",
                }
            )
            flag_counter += 1

    # 2. Missing primary_skill per department
    missing_skills = clean_df[clean_df["primary_skill"].isna()]
    for dept, group in missing_skills.groupby("department"):
        review_flags.append(
            {
                "id": f"FLAG-{flag_counter:03d}",
                "department": str(dept),
                "flag_type": "MISSING_SKILL",
                "severity": "MEDIUM",
                "issue": f"{len(group)} employee record(s) missing primary_skill.",
                "status": "OPEN",
            }
        )
        flag_counter += 1

    # 3. Missing performance_score per department
    missing_perf = clean_df[clean_df["performance_score"].isna()]
    for dept, group in missing_perf.groupby("department"):
        review_flags.append(
            {
                "id": f"FLAG-{flag_counter:03d}",
                "department": str(dept),
                "flag_type": "MISSING_PERFORMANCE",
                "severity": "MEDIUM",
                "issue": f"{len(group)} employee record(s) missing performance_score.",
                "status": "OPEN",
            }
        )
        flag_counter += 1

    # 4. Stale records (last_updated_days_ago > 30)
    stale_rows = clean_df[clean_df["last_updated_days_ago"] > 30]
    for dept, group in stale_rows.groupby("department"):
        review_flags.append(
            {
                "id": f"FLAG-{flag_counter:03d}",
                "department": str(dept),
                "flag_type": "STALE_RECORDS",
                "severity": "LOW",
                "issue": f"{len(group)} employee record(s) not updated in >30 days.",
                "status": "OPEN",
            }
        )
        flag_counter += 1

    completeness_pct, data_freshness_pct = compute_data_quality_metrics(clean_df)

    return {
        "completeness_pct": completeness_pct,
        "data_freshness_pct": data_freshness_pct,
        "quarantined_count": int(len(quarantined_df)),
        "clean_df": clean_df,
        "review_flags": review_flags,
    }


def compute_data_quality_metrics(df: pd.DataFrame) -> tuple[float, float]:
    """Compute (completeness_pct, data_freshness_pct) for a scoped employee DataFrame."""
    total_cells = int(df.shape[0] * df.shape[1])
    non_null_cells = int(df.notna().sum().sum())
    completeness_pct = round((non_null_cells / total_cells) * 100, 2) if total_cells else 100.0

    fresh_count = int((df["last_updated_days_ago"] <= 30).sum()) if len(df) else 0
    data_freshness_pct = round((fresh_count / len(df)) * 100, 2) if len(df) else 100.0
    return completeness_pct, data_freshness_pct


OVERALL_STATUS_RULE = (
    "Worst-of-four independent signals (RED > AMBER > GREEN), plus two critical-risk "
    "overrides: (1) critical skill held by <= 1 employee forces Skills & Overall to RED; "
    "(2) hiring gap >= 6% of required forces Headcount & Overall to RED."
)


def run_ml_forecasts(history_df: pd.DataFrame) -> dict[str, Any]:
    """Run department-level LinearRegression trend & lagged LogisticRegression attrition models."""
    dept_results: dict[str, dict[str, Any]] = {}
    ml_flags: list[dict[str, Any]] = []

    # Build lagged department-month features (t-1 -> predict high_attrition_month at t)
    # to eliminate same-month target leakage. Strictly department-level & illustrative.
    lag_frames: list[pd.DataFrame] = []
    for _, dept_hist in history_df.groupby("department", sort=False):
        ds = dept_hist.sort_values("month_index").copy()
        ds["lag_avg_perf"] = ds["avg_perf"].shift(1)
        ds["lag_avg_tenure_months"] = ds["avg_tenure_months"].shift(1)
        ds["lag_monthly_exits"] = ds["monthly_exits"].shift(1)
        lag_frames.append(
            ds.dropna(subset=["lag_avg_perf", "lag_avg_tenure_months", "lag_monthly_exits"])
        )

    lagged_df = pd.concat(lag_frames, ignore_index=True)
    lag_feature_cols = ["lag_avg_perf", "lag_avg_tenure_months", "lag_monthly_exits"]
    source_feature_cols = ["avg_perf", "avg_tenure_months", "monthly_exits"]

    X_attr = lagged_df[lag_feature_cols].to_numpy(dtype=float)
    y_attr = lagged_df["high_attrition_month"].to_numpy(dtype=int)

    attr_model = make_pipeline(
        StandardScaler(),
        LogisticRegression(C=0.3, max_iter=1000, random_state=42),
    )
    attr_model.fit(X_attr, y_attr)

    future_indices = np.arange(13, 19).reshape(-1, 1)

    for dept, dept_hist in history_df.groupby("department", sort=False):
        dept_sorted = dept_hist.sort_values("month_index")
        X_hc = dept_sorted[["month_index"]].to_numpy(dtype=float)
        y_hc = dept_sorted["headcount"].to_numpy(dtype=float)

        if float(np.var(y_hc)) < 1e-9:
            r2_confidence = 1.0
            low_confidence = False
            future_preds = np.full(6, float(y_hc[-1]))
        else:
            lr_model = LinearRegression()
            lr_model.fit(X_hc, y_hc)
            r2_raw = float(lr_model.score(X_hc, y_hc))
            r2_confidence = round(max(0.0, r2_raw), 3)
            low_confidence = bool(r2_confidence < 0.65)
            future_preds = lr_model.predict(future_indices)

        trend_projected_headcount = int(round(float(future_preds[-1])))

        # Build 18-month series (M1..M12 actual, M13..M18 forecast)
        series: list[dict[str, Any]] = []
        for _, row in dept_sorted.iterrows():
            series.append(
                {
                    "month_label": str(row["month_label"]),
                    "actual": int(row["headcount"]),
                    "forecast": None,
                }
            )
        for idx, pred_val in enumerate(future_preds, start=13):
            series.append(
                {
                    "month_label": f"M{idx}",
                    "actual": None,
                    "forecast": round(float(pred_val), 1),
                }
            )

        # Check if department has a single class in its 12-month history
        unique_classes = dept_sorted["high_attrition_month"].nunique()
        if unique_classes < 2:
            base_rate = float(dept_sorted["high_attrition_month"].mean())
            dept_attrition_risk_pct = max(5.0, round(base_rate * 100.0, 1))
            attrition_note = (
                "Chance next month is a high-exit month (illustrative; "
                "no high-exit months in history)"
                if base_rate == 0.0
                else "Chance next month is a high-exit month (illustrative; single-class history)"
            )
        else:
            latest_features = dept_sorted.iloc[[-1]][source_feature_cols].to_numpy(dtype=float)
            risk_prob = float(attr_model.predict_proba(latest_features)[0][1])
            dept_attrition_risk_pct = round(risk_prob * 100.0, 1)
            attrition_note = "Chance next month is a high-exit month (illustrative)"

        dept_results[str(dept)] = {
            "trend_projected_headcount": trend_projected_headcount,
            "r2_confidence": r2_confidence,
            "low_confidence": low_confidence,
            "dept_attrition_risk_pct": dept_attrition_risk_pct,
            "attrition_model_note": attrition_note,
            "series": series,
        }

        if low_confidence:
            ml_flags.append(
                {
                    "id": f"FLAG-ML-{str(dept).upper()}",
                    "department": str(dept),
                    "flag_type": "LOW_CONFIDENCE_FORECAST",
                    "severity": "MEDIUM",
                    "issue": (
                        f"Low-confidence trend projection (R^2={r2_confidence:.3f} < 0.65) "
                        f"due to historical headcount variance."
                    ),
                    "status": "OPEN",
                }
            )

    return {"departments": dept_results, "ml_flags": ml_flags}


def classify_headcount_status(hiring_gap: int, required: int) -> str:
    """Classify headcount status using the deterministic hiring-gap threshold."""
    if hiring_gap / max(required, 1) >= 0.06:
        return "RED"
    if hiring_gap > 0:
        return "AMBER"
    return "GREEN"


def evaluate_department_health(
    plan: dict[str, Any],
    clean_df: pd.DataFrame,
    ml_result: dict[str, Any],
    dept_flags: list[dict[str, Any]],
) -> dict[str, Any]:
    """Evaluate 4 signals independently and apply critical-risk override rules."""
    dept = str(plan["department"])
    dept_df = clean_df[clean_df["department"] == dept]

    required = int(plan["required"])
    current = int(len(dept_df))
    expected_exits = int(plan["expected_exits"])
    confirmed_incoming = int(plan["confirmed_incoming"])
    approved_transfers = int(plan["approved_transfers"])

    projected_available = current - expected_exits + confirmed_incoming + approved_transfers
    hiring_gap = max(0, required - projected_available)
    hiring_gap_pct = round((hiring_gap / required) * 100.0, 2) if required > 0 else 0.0

    # 1. Performance signal
    avg_perf = round(float(dept_df["performance_score"].mean()), 2)
    if avg_perf >= 3.8:
        perf_status = "GREEN"
    elif avg_perf >= 3.2:
        perf_status = "AMBER"
    else:
        perf_status = "RED"

    # 2. Skills coverage signal (strictly decoupled from data-quality flags)
    crit_df = dept_df[dept_df["is_critical_skill"] & dept_df["primary_skill"].notna()]
    crit_counts = crit_df["primary_skill"].value_counts().to_dict()
    single_holder_skills = [skill for skill, cnt in crit_counts.items() if cnt <= 1]
    min_critical_holders = min(crit_counts.values()) if crit_counts else 0

    if min_critical_holders <= 1:
        skills_status = "RED"
    elif min_critical_holders == 2:
        skills_status = "AMBER"
    else:
        skills_status = "GREEN"

    # 3. Attrition pattern signal (strictly deterministic planned exit rate)
    expected_exit_rate_pct = round((expected_exits / max(current, 1)) * 100.0, 2)
    if expected_exit_rate_pct >= 6.0:
        attrition_status = "RED"
    elif expected_exit_rate_pct >= 1.8:
        attrition_status = "AMBER"
    else:
        attrition_status = "GREEN"

    # 4. Headcount plan signal
    headcount_status = classify_headcount_status(hiring_gap, required)

    # Critical-risk override rules (never average signals)
    override_triggered = False
    reasons: list[str] = []

    if single_holder_skills:
        skills_status = "RED"
        override_triggered = True
        reasons.append(
            f"Critical-risk override: Critical skill(s) {', '.join(single_holder_skills)} "
            f"held by only 1 employee (key-person continuity risk)."
        )

    if hiring_gap / max(required, 1) >= 0.06:
        headcount_status = "RED"
        override_triggered = True
        reasons.append(
            f"Critical-risk override: Projected hiring gap of +{hiring_gap} "
            f"({hiring_gap_pct:.1f}% of {required} required) exceeds 6% threshold."
        )

    signals = {
        "performance": perf_status,
        "skills": skills_status,
        "attrition": attrition_status,
        "headcount": headcount_status,
    }

    if override_triggered or "RED" in signals.values():
        overall_status = "RED"
    elif "AMBER" in signals.values():
        overall_status = "AMBER"
    else:
        overall_status = "GREEN"

    # Plain-English supporting reasons
    if not override_triggered and hiring_gap > 0:
        reasons.append(
            f"Projected hiring gap of +{hiring_gap} ({projected_available} available vs. {required} required)."
        )
    if perf_status != "GREEN":
        reasons.append(f"Average performance score is {avg_perf:.2f} (below 3.80 target).")
    if attrition_status != "GREEN":
        reasons.append(
            f"Planned exit rate is {expected_exit_rate_pct:.2f}% "
            f"({expected_exits} expected exits)."
        )
    if ml_result["low_confidence"]:
        reasons.append(
            f"Low-confidence trend projection (R^2={ml_result['r2_confidence']:.3f})."
        )
    if not reasons:
        reasons.append("All workforce health signals are within healthy target thresholds.")

    open_dept_flags = [fl for fl in dept_flags if fl.get("status") == "OPEN"]
    if ml_result["low_confidence"] or any(fl.get("severity") == "HIGH" for fl in open_dept_flags):
        data_confidence = "LOW"
    elif open_dept_flags:
        data_confidence = "MEDIUM"
    else:
        data_confidence = "HIGH"

    city_counts = dept_df["city"].value_counts().to_dict()
    city_breakdown = {
        city: int(city_counts.get(city, 0))
        for city in ["Bengaluru", "Pune", "Hyderabad"]
    }

    return {
        "department": dept,
        "health_status": overall_status,
        "overall_status": overall_status,
        "overall_status_rule": OVERALL_STATUS_RULE,
        "last_quarter_status": str(plan.get("last_quarter_status", "GREEN")),
        "override_triggered": override_triggered,
        "data_confidence": data_confidence,
        "signals": signals,
        "metrics": {
            "required": required,
            "current": current,
            "expected_exits": expected_exits,
            "confirmed_incoming": confirmed_incoming,
            "approved_transfers": approved_transfers,
            "projected_available": projected_available,
            "hiring_gap": hiring_gap,
            "hiring_gap_pct": hiring_gap_pct,
            "avg_performance": avg_perf,
            "avg_tenure_months": round(float(dept_df["tenure_months"].mean()), 1),
            "critical_skill_holders": crit_counts,
        },
        "ml_forecast": ml_result,
        "reasons": reasons,
        "city_breakdown": city_breakdown,
        "data_quality_flags": dept_flags,
    }
