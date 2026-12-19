"""Deterministic synthetic data generator for Workforce Compass.

Generates three files in backend/data/:
  - employees.csv (1,000 deduplicated employees + 1 intentional duplicate row)
  - department_plans.json (approved 6-12 month workforce plans)
  - monthly_history.csv (12-month historical department metrics)
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent / "data"

CITIES = ["Bengaluru", "Pune", "Hyderabad"]
CITY_WEIGHTS = [0.42, 0.31, 0.27]

DEPARTMENT_SPECS = {
    "Engineering": {
        "headcount": 47,
        "perf_mean": 4.2,
        "perf_std": 0.30,
        "tenure_mean": 34,
        "skills": [
            ("Distributed Systems", True),
            ("Platform Architecture", True),
            ("Backend Python/Go", False),
            ("Frontend TypeScript", False),
            ("Data Engineering", False),
        ],
        "single_holder_critical_skill": "Cloud Security Architecture",
    },
    "Sales": {
        "headcount": 210,
        "perf_mean": 3.6,
        "perf_std": 0.45,
        "tenure_mean": 22,
        "skills": [
            ("Enterprise Account Strategy", True),
            ("Solution Consulting", True),
            ("Mid-Market Closing", False),
            ("Outbound Pipeline", False),
            ("Renewal Management", False),
        ],
    },
    "Support": {
        "headcount": 233,
        "perf_mean": 3.7,
        "perf_std": 0.42,
        "tenure_mean": 24,
        "skills": [
            ("Escalation Triage", True),
            ("Enterprise SLA Governance", True),
            ("Technical Troubleshooting", False),
            ("Customer Onboarding", False),
        ],
    },
    "Operations": {
        "headcount": 380,
        "perf_mean": 4.1,
        "perf_std": 0.32,
        "tenure_mean": 38,
        "skills": [
            ("Incident Command", True),
            ("Service Reliability", True),
            ("Workforce Scheduling", False),
            ("Process Automation", False),
        ],
    },
    "Marketing": {
        "headcount": 75,
        "perf_mean": 4.0,
        "perf_std": 0.35,
        "tenure_mean": 29,
        "skills": [
            ("Product Positioning", True),
            ("Demand Generation", True),
            ("Brand Strategy", False),
            ("Content Operations", False),
        ],
    },
    "Finance": {
        "headcount": 55,
        "perf_mean": 4.3,
        "perf_std": 0.25,
        "tenure_mean": 44,
        "skills": [
            ("FP&A Modeling", True),
            ("Risk & Compliance", True),
            ("Revenue Operations", False),
            ("Treasury Controls", False),
        ],
    },
}


def generate_employees(rng: np.random.default_rng) -> pd.DataFrame:
    """Generate 1,000 synthetic employees plus 1 intentional duplicate row."""
    rows: list[dict] = []
    emp_counter = 1

    for dept, spec in DEPARTMENT_SPECS.items():
        count = spec["headcount"]
        cities = rng.choice(CITIES, size=count, p=CITY_WEIGHTS)
        perfs = np.clip(
            rng.normal(spec["perf_mean"], spec["perf_std"], size=count), 1.5, 5.0
        ).round(2)
        tenures = np.clip(
            rng.normal(spec["tenure_mean"], 12.0, size=count), 2, 120
        ).astype(int)
        days_ago = rng.integers(1, 28, size=count)

        skill_pool = spec["skills"]
        for i in range(count):
            emp_id = f"EMP-{emp_counter:04d}"
            emp_counter += 1

            if dept == "Engineering" and i == 0:
                skill_name = spec["single_holder_critical_skill"]
                is_critical = True
            else:
                # Ensure non-single-holder critical skills appear multiple times
                idx = i % len(skill_pool)
                skill_name, is_critical = skill_pool[idx]

            rows.append(
                {
                    "employee_id": emp_id,
                    "department": dept,
                    "city": str(cities[i]),
                    "tenure_months": int(tenures[i]),
                    "performance_score": float(perfs[i]),
                    "primary_skill": skill_name,
                    "is_critical_skill": bool(is_critical),
                    "last_updated_days_ago": int(days_ago[i]),
                }
            )

    df = pd.DataFrame(rows)

    # Inject 14 missing primary_skill values in Sales (non-critical rows)
    sales_non_crit_idx = df.index[
        (df["department"] == "Sales") & (~df["is_critical_skill"])
    ].to_numpy()
    missing_skill_idx = rng.choice(sales_non_crit_idx, size=14, replace=False)
    df.loc[missing_skill_idx, "primary_skill"] = np.nan

    # Inject 5 missing performance_score values in Support
    support_idx = df.index[df["department"] == "Support"].to_numpy()
    missing_perf_idx = rng.choice(support_idx, size=5, replace=False)
    df.loc[missing_perf_idx, "performance_score"] = np.nan

    # Inject a few stale records (> 30 days) in Sales and Support for freshness auditing
    stale_sales = rng.choice(
        df.index[df["department"] == "Sales"].to_numpy(), size=8, replace=False
    )
    stale_support = rng.choice(
        df.index[df["department"] == "Support"].to_numpy(), size=6, replace=False
    )
    df.loc[stale_sales, "last_updated_days_ago"] = rng.integers(32, 65, size=8)
    df.loc[stale_support, "last_updated_days_ago"] = rng.integers(32, 65, size=6)

    # Append 1 intentional duplicate employee_id row from Sales to test quarantine
    dup_row = df.loc[df["department"] == "Sales"].iloc[[0]].copy()
    df = pd.concat([df, dup_row], ignore_index=True)

    return df


def generate_department_plans() -> list[dict]:
    """Return approved 6-12 month workforce plans for all 6 departments."""
    return [
        {
            "department": "Engineering",
            "required": 50,
            "current": 47,
            "expected_exits": 2,
            "confirmed_incoming": 1,
            "approved_transfers": 0,
            "last_quarter_status": "AMBER",
        },
        {
            "department": "Sales",
            "required": 210,
            "current": 210,
            "expected_exits": 4,
            "confirmed_incoming": 3,
            "approved_transfers": 0,
            "last_quarter_status": "GREEN",
        },
        {
            "department": "Support",
            "required": 233,
            "current": 233,
            "expected_exits": 5,
            "confirmed_incoming": 3,
            "approved_transfers": 0,
            "last_quarter_status": "AMBER",
        },
        {
            "department": "Operations",
            "required": 380,
            "current": 380,
            "expected_exits": 3,
            "confirmed_incoming": 3,
            "approved_transfers": 0,
            "last_quarter_status": "GREEN",
        },
        {
            "department": "Marketing",
            "required": 75,
            "current": 75,
            "expected_exits": 1,
            "confirmed_incoming": 1,
            "approved_transfers": 0,
            "last_quarter_status": "GREEN",
        },
        {
            "department": "Finance",
            "required": 55,
            "current": 55,
            "expected_exits": 0,
            "confirmed_incoming": 0,
            "approved_transfers": 0,
            "last_quarter_status": "GREEN",
        },
    ]


def generate_monthly_history(rng: np.random.default_rng) -> pd.DataFrame:
    """Generate 12 months (M1..M12) of aggregated historical department metrics."""
    # Exact 12-month headcount trajectories
    trajectories = {
        # Clear upward trend (42 -> 47) -> high R^2
        "Engineering": [42, 42, 43, 43, 44, 44, 45, 45, 46, 46, 47, 47],
        # Steady mild growth with slight noise
        "Sales": [202, 204, 203, 205, 206, 207, 206, 208, 209, 208, 210, 210],
        # Noisy month-to-month fluctuation -> R^2 < 0.65 (triggers low-confidence flag)
        "Support": [230, 236, 227, 235, 228, 238, 229, 236, 230, 237, 231, 233],
        # Smooth operational scaling
        "Operations": [370, 371, 372, 373, 374, 375, 376, 377, 378, 379, 379, 380],
        # Gentle growth
        "Marketing": [71, 71, 72, 72, 73, 73, 74, 74, 74, 75, 75, 75],
        # Flat zero-variance stability
        "Finance": [55] * 12,
    }

    exits_trajectories = {
        # 3/12 high-exit months
        "Engineering": [1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2],
        # 2/12 high-exit months
        "Sales": [3, 4, 4, 4, 6, 4, 4, 3, 4, 4, 6, 4],
        # 2/12 high-exit months
        "Support": [4, 5, 5, 5, 7, 5, 5, 4, 5, 5, 7, 5],
        # 1/12 high-exit months
        "Operations": [2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 2, 2],
        # 1/12 high-exit months
        "Marketing": [1, 1, 1, 1, 1, 1, 1, 1, 1, 3, 1, 1],
        # 0/12 high-exit months
        "Finance": [0] * 12,
    }

    rows: list[dict] = []
    for dept, hc_series in trajectories.items():
        spec = DEPARTMENT_SPECS[dept]
        exits_series = exits_trajectories[dept]
        mean_exits = float(np.mean(exits_series))
        std_exits = float(np.std(exits_series))
        threshold = mean_exits + 1.0 * std_exits

        for m_idx in range(1, 13):
            hc = hc_series[m_idx - 1]
            monthly_exits = exits_series[m_idx - 1]
            avg_perf = round(float(spec["perf_mean"] + rng.normal(0, 0.05)), 2)
            avg_tenure = round(float(spec["tenure_mean"] + rng.normal(0, 0.8)), 1)
            high_attrition_month = (
                int(monthly_exits >= threshold) if std_exits > 0 else 0
            )

            rows.append(
                {
                    "month_index": m_idx,
                    "month_label": f"M{m_idx}",
                    "department": dept,
                    "headcount": hc,
                    "monthly_exits": monthly_exits,
                    "avg_perf": avg_perf,
                    "avg_tenure_months": avg_tenure,
                    "high_attrition_month": high_attrition_month,
                }
            )

    return pd.DataFrame(rows)


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)

    employees_df = generate_employees(rng)
    plans = generate_department_plans()
    history_df = generate_monthly_history(rng)

    employees_df.to_csv(DATA_DIR / "employees.csv", index=False)
    with open(DATA_DIR / "department_plans.json", "w", encoding="utf-8") as f:
        json.dump(plans, f, indent=2)
    history_df.to_csv(DATA_DIR / "monthly_history.csv", index=False)

    print(f"Generated employees.csv ({len(employees_df)} rows)")
    print(f"Generated department_plans.json ({len(plans)} departments)")
    print(f"Generated monthly_history.csv ({len(history_df)} rows)")


if __name__ == "__main__":
    main()
