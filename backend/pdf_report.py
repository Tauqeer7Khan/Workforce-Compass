"""Server-side A4 3-page PDF workforce plan generator using ReportLab."""

from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
from typing import Any

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.legends import Legend
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from budget import compute_budget_scenario

NAVY = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
SLATE_200 = colors.HexColor("#E2E8F0")
SLATE_50 = colors.HexColor("#F8FAFC")
ORANGE = colors.HexColor("#EA580C")
ORANGE_SOFT = colors.HexColor("#FFF7ED")

HEALTHY_BG = colors.HexColor("#ECFDF5")
HEALTHY_FG = colors.HexColor("#047857")
ATTENTION_BG = colors.HexColor("#FFFBEB")
ATTENTION_FG = colors.HexColor("#B45309")
CRITICAL_BG = colors.HexColor("#FFF1F2")
CRITICAL_FG = colors.HexColor("#BE123C")

_STATUS_LABEL = {
    "GREEN": "Healthy",
    "AMBER": "Attention",
    "RED": "Critical",
}

_STATUS_COLORS = {
    "GREEN": (HEALTHY_BG, HEALTHY_FG),
    "AMBER": (ATTENTION_BG, ATTENTION_FG),
    "RED": (CRITICAL_BG, CRITICAL_FG),
}


def format_inr(amount: float) -> str:
    """Format INR using Cr / L / plain Indian grouping with 'Rs' prefix (no rupee glyph)."""
    sign = "-" if amount < 0 else ""
    abs_val = abs(float(amount))
    if abs_val >= 1e7:
        return f"{sign}Rs {abs_val / 1e7:.2f} Cr"
    if abs_val >= 1e5:
        return f"{sign}Rs {abs_val / 1e5:.1f} L"
    # Plain Indian grouping below 1 lakh
    n = int(round(abs_val))
    s = str(n)
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        groups = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        s = ",".join(groups) + "," + last3
    return f"{sign}Rs {s}"


def _section_heading(title: str, style: ParagraphStyle) -> Table:
    """Render a section heading with a small orange left accent bar."""
    tbl = Table([["", Paragraph(title, style)]], colWidths=[4, 176 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), ORANGE),
                ("LEFTPADDING", (0, 0), (0, 0), 0),
                ("RIGHTPADDING", (0, 0), (0, 0), 0),
                ("LEFTPADDING", (1, 0), (1, 0), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    return tbl


def _build_stacked_cost_chart(
    dept_budgets: list[dict[str, Any]],
) -> Drawing:
    """Build a stacked bar chart of 6-month run cost vs one-time gap-closure cost (in Rs Lakhs)."""
    drawing = Drawing(180 * mm, 58 * mm)
    chart = VerticalBarChart()
    chart.x = 18 * mm
    chart.y = 12 * mm
    chart.width = 152 * mm
    chart.height = 38 * mm

    run_lakhs = [
        round((float(d["run_rate_6m"]) + float(d["gap_close_run_6m"])) / 1e5, 2)
        for d in dept_budgets
    ]
    one_time_lakhs = [
        round(float(d["gap_close_one_time"]) / 1e5, 2) for d in dept_budgets
    ]
    labels = [str(d["department"]) for d in dept_budgets]

    chart.data = [run_lakhs, one_time_lakhs]
    chart.categoryAxis.categoryNames = labels
    chart.categoryAxis.style = "stacked"
    chart.categoryAxis.labels.fontName = "Helvetica"
    chart.categoryAxis.labels.fontSize = 8
    chart.categoryAxis.labels.fillColor = SLATE_700

    max_total = max((r + o for r, o in zip(run_lakhs, one_time_lakhs)), default=10.0)
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = max(10.0, round(max_total * 1.18, 0))
    chart.valueAxis.labels.fontName = "Helvetica"
    chart.valueAxis.labels.fontSize = 7.5
    chart.valueAxis.labels.fillColor = SLATE_500
    chart.valueAxis.labelTextFormat = "%0.0f L"

    chart.bars[0].fillColor = NAVY
    chart.bars[0].strokeColor = NAVY
    chart.bars[1].fillColor = ORANGE
    chart.bars[1].strokeColor = ORANGE

    legend = Legend()
    legend.x = 18 * mm
    legend.y = 54 * mm
    legend.fontName = "Helvetica"
    legend.fontSize = 8
    legend.dx = 8
    legend.dy = 6
    legend.deltax = 90
    legend.alignment = "right"
    legend.columnMaximum = 1
    legend.colorNamePairs = [
        (NAVY, "6m Run Cost (Rs Lakhs)"),
        (ORANGE, "Gap-Closure One-Time Cost (Rs Lakhs)"),
    ]

    drawing.add(chart)
    drawing.add(legend)
    return drawing


def generate_plan_pdf(
    dashboard: dict[str, Any],
    budget: dict[str, Any],
    assumptions_raw: dict[str, Any],
    selected_department: str | None = None,
    custom_hires: int | None = None,
    custom_exits: int | None = None,
) -> bytes:
    """Render the 3-page A4 Workforce Plan and Budget Outlook PDF."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=15 * mm,
        rightMargin=15 * mm,
        topMargin=14 * mm,
        bottomMargin=16 * mm,
        title="Workforce Plan and Budget Outlook",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "WCTitle",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=16,
        leading=20,
        textColor=colors.white,
    )
    subtitle_style = ParagraphStyle(
        "WCSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#CBD5E1"),
    )
    section_style = ParagraphStyle(
        "WCSection",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor=NAVY,
    )
    body_style = ParagraphStyle(
        "WCBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=SLATE_700,
    )
    small_style = ParagraphStyle(
        "WCSmall",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        leading=10.5,
        textColor=SLATE_500,
    )

    disclaimer = str(dashboard["disclaimer"])
    gen_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    summary = dashboard["summary"]
    bsum = budget["summary"]
    depts = dashboard["departments"]
    dept_budgets = budget["departments"]
    assumptions = budget["assumptions"]

    def draw_footer(canvas: Any, _doc: Any) -> None:
        canvas.saveState()
        canvas.setStrokeColor(SLATE_200)
        canvas.setLineWidth(0.5)
        canvas.line(15 * mm, 12 * mm, A4[0] - 15 * mm, 12 * mm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(SLATE_500)
        canvas.drawString(15 * mm, 8 * mm, disclaimer)
        canvas.drawRightString(A4[0] - 15 * mm, 8 * mm, f"Page {canvas.getPageNumber()} of 3")
        canvas.restoreState()

    story: list[Any] = []

    # ==================== PAGE 1 ====================
    cover = Table(
        [
            [
                Paragraph("Workforce Plan and Budget Outlook", title_style),
                "",
            ],
            [
                Paragraph(
                    f"Horizon: Next {assumptions['horizon_months']} months  |  "
                    f"Generated: {gen_date}  |  Scope: {budget['role_scope']}",
                    subtitle_style,
                ),
                "",
            ],
        ],
        colWidths=[176 * mm, 4 * mm],
    )
    cover.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), NAVY),
                ("BACKGROUND", (1, 0), (1, -1), ORANGE),
                ("LEFTPADDING", (0, 0), (0, -1), 12),
                ("RIGHTPADDING", (0, 0), (0, -1), 10),
                ("TOPPADDING", (0, 0), (-1, 0), 12),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 12),
                ("TOPPADDING", (0, 1), (-1, 1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
            ]
        )
    )
    story.append(cover)
    story.append(Spacer(1, 5 * mm))

    # 4 KPI Tiles
    kpi_label = ParagraphStyle(
        "KpiLabel", parent=small_style, fontName="Helvetica-Bold", textColor=SLATE_500
    )
    kpi_val = ParagraphStyle(
        "KpiVal", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=NAVY
    )
    kpi_table = Table(
        [
            [
                Paragraph("RUN-RATE (NEXT 6M)", kpi_label),
                Paragraph("PLANNED 6-MONTH COST", kpi_label),
                Paragraph("COST TO CLOSE GAPS", kpi_label),
                Paragraph("FULLY STAFFED 6M", kpi_label),
            ],
            [
                Paragraph(format_inr(bsum["run_rate_6m"]), kpi_val),
                Paragraph(format_inr(bsum["plan_6m"]), kpi_val),
                Paragraph(format_inr(bsum["gap_close_total_6m"]), kpi_val),
                Paragraph(format_inr(bsum["fully_staffed_6m"]), kpi_val),
            ],
        ],
        colWidths=[45 * mm, 45 * mm, 45 * mm, 45 * mm],
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SLATE_50),
                ("BACKGROUND", (3, 0), (3, -1), ORANGE_SOFT),
                ("BOX", (0, 0), (0, -1), 0.6, SLATE_200),
                ("BOX", (1, 0), (1, -1), 0.6, SLATE_200),
                ("BOX", (2, 0), (2, -1), 0.6, SLATE_200),
                ("BOX", (3, 0), (3, -1), 0.8, ORANGE),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 5 * mm))

    # 3-Bullet Executive Summary
    story.append(_section_heading("Executive Summary", section_style))
    story.append(Spacer(1, 2.5 * mm))
    bullets = [
        f"Workforce Health: {summary['healthy_dept_pct']}% of scoped departments are Healthy "
        f"({summary['green_count']} Healthy, {summary['amber_count']} Attention, {summary['red_count']} Critical) "
        f"across {summary['total_employees']} active employees.",
        f"Projected Hiring Needs: +{summary['total_projected_hires']} net hiring gap over the next "
        f"{assumptions['horizon_months']} months based on approved department headcount plans.",
        f"Gap-Closure Budget: {format_inr(bsum['gap_close_total_6m'])} total 6-month investment "
        f"({format_inr(bsum['gap_close_one_time'])} one-time hiring cost + "
        f"{format_inr(bsum['gap_close_run_6m'])} run-rate).",
    ]
    for b in bullets:
        story.append(Paragraph(f"- {b}", body_style))
        story.append(Spacer(1, 1.5 * mm))

    story.append(Spacer(1, 3 * mm))
    story.append(_section_heading("Department Health Status Overview", section_style))
    story.append(Spacer(1, 2.5 * mm))

    status_rows: list[list[Any]] = [
        [
            "Department",
            "Overall",
            "Performance",
            "Skills",
            "Attrition",
            "Headcount",
            "Hiring Gap",
            "Data Conf.",
        ]
    ]
    status_styles: list[tuple[Any, ...]] = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("ALIGN", (6, 1), (6, -1), "RIGHT"),
        ("ALIGN", (1, 1), (5, -1), "CENTER"),
        ("ALIGN", (7, 1), (7, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]

    for row_idx, d in enumerate(depts, start=1):
        sig = d["signals"]
        gap = int(d["metrics"]["hiring_gap"])
        status_rows.append(
            [
                d["department"],
                _STATUS_LABEL[d["overall_status"]],
                _STATUS_LABEL[sig["performance"]],
                _STATUS_LABEL[sig["skills"]],
                _STATUS_LABEL[sig["attrition"]],
                _STATUS_LABEL[sig["headcount"]],
                f"+{gap}" if gap > 0 else "0",
                d["data_confidence"],
            ]
        )
        for col_idx, st_val in enumerate(
            [
                d["overall_status"],
                sig["performance"],
                sig["skills"],
                sig["attrition"],
                sig["headcount"],
            ],
            start=1,
        ):
            bg, fg = _STATUS_COLORS[st_val]
            status_styles.append(("BACKGROUND", (col_idx, row_idx), (col_idx, row_idx), bg))
            status_styles.append(("TEXTCOLOR", (col_idx, row_idx), (col_idx, row_idx), fg))
            status_styles.append(("FONTNAME", (col_idx, row_idx), (col_idx, row_idx), "Helvetica-Bold"))

    status_tbl = Table(
        status_rows,
        colWidths=[28 * mm, 22 * mm, 23 * mm, 21 * mm, 21 * mm, 23 * mm, 21 * mm, 21 * mm],
    )
    status_tbl.setStyle(TableStyle(status_styles))
    story.append(status_tbl)

    # ==================== PAGE 2 ====================
    story.append(PageBreak())
    story.append(_section_heading("Department 6-Month Budget Breakdown", section_style))
    story.append(Spacer(1, 2.5 * mm))

    budget_rows: list[list[Any]] = [
        [
            "Department",
            "Status",
            "Current",
            "Gap",
            "Run-rate 6m",
            "Plan 6m",
            "Close Gap",
            "Fully Staffed",
        ]
    ]
    budget_styles: list[tuple[Any, ...]] = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
        ("ALIGN", (1, 1), (1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]

    for row_idx, b in enumerate(dept_budgets, start=1):
        bg, fg = _STATUS_COLORS[b["overall_status"]]
        budget_rows.append(
            [
                b["department"],
                _STATUS_LABEL[b["overall_status"]],
                str(b["current"]),
                f"+{b['hiring_gap']}" if b["hiring_gap"] > 0 else "0",
                format_inr(b["run_rate_6m"]),
                format_inr(b["plan_6m"]),
                format_inr(b["gap_close_total_6m"]),
                format_inr(b["fully_staffed_6m"]),
            ]
        )
        budget_styles.append(("BACKGROUND", (1, row_idx), (1, row_idx), bg))
        budget_styles.append(("TEXTCOLOR", (1, row_idx), (1, row_idx), fg))
        budget_styles.append(("FONTNAME", (1, row_idx), (1, row_idx), "Helvetica-Bold"))

    total_row_idx = len(dept_budgets) + 1
    budget_rows.append(
        [
            f"Total ({len(dept_budgets)} dept{'s' if len(dept_budgets) != 1 else ''})",
            "-",
            str(sum(int(b["current"]) for b in dept_budgets)),
            f"+{bsum['total_hiring_gap']}",
            format_inr(bsum["run_rate_6m"]),
            format_inr(bsum["plan_6m"]),
            format_inr(bsum["gap_close_total_6m"]),
            format_inr(bsum["fully_staffed_6m"]),
        ]
    )
    budget_styles.append(("BACKGROUND", (0, total_row_idx), (-1, total_row_idx), SLATE_50))
    budget_styles.append(("FONTNAME", (0, total_row_idx), (-1, total_row_idx), "Helvetica-Bold"))

    budget_tbl = Table(
        budget_rows,
        colWidths=[27 * mm, 20 * mm, 16 * mm, 14 * mm, 26 * mm, 26 * mm, 25 * mm, 26 * mm],
    )
    budget_tbl.setStyle(TableStyle(budget_styles))
    story.append(budget_tbl)
    story.append(Spacer(1, 4 * mm))

    story.append(_section_heading("6-Month Run Cost vs Gap-Closure One-Time Cost", section_style))
    story.append(Spacer(1, 2 * mm))
    story.append(_build_stacked_cost_chart(dept_budgets))
    story.append(Spacer(1, 4 * mm))

    # People-change scenarios for selected department (or largest gap)
    target_dept_eval = None
    if selected_department:
        target_dept_eval = next(
            (d for d in depts if d["department"] == selected_department), None
        )
    if target_dept_eval is None:
        target_dept_eval = max(depts, key=lambda d: int(d["metrics"]["hiring_gap"]))

    story.append(
        _section_heading(
            f"People-Change Scenarios — {target_dept_eval['department']}", section_style
        )
    )
    story.append(Spacer(1, 2.5 * mm))

    scenario_specs: list[tuple[str, int, int]] = [
        ("Hire 1", 1, 0),
        ("Hire 2", 2, 0),
        ("Remove 1", 0, 1),
        ("Replace 1 with 2", 2, 1),
    ]
    if (
        custom_hires is not None
        and custom_exits is not None
        and (custom_hires > 0 or custom_exits > 0)
        and not any(h == custom_hires and e == custom_exits for _, h, e in scenario_specs)
    ):
        scenario_specs.append(
            (f"Selected (Hire {custom_hires}, Exit {custom_exits})", custom_hires, custom_exits)
        )

    scen_rows: list[list[Any]] = [
        ["Scenario", "One-time cost", "Monthly change", "6-month net cost", "Payback"]
    ]
    for label, h_cnt, e_cnt in scenario_specs:
        sc = compute_budget_scenario(target_dept_eval, assumptions_raw, h_cnt, e_cnt)
        one_time_total = sc["hire"]["one_time"] + sc["exit"]["one_time_exit_cost"]
        payback = (
            f"{sc['exit']['payback_months']} months"
            if sc["exit"]["payback_months"] is not None
            else "N/A"
        )
        scen_rows.append(
            [
                label,
                format_inr(one_time_total),
                format_inr(sc["net"]["net_monthly_run_rate_change"]),
                format_inr(sc["net"]["net_six_month_cost"]),
                payback,
            ]
        )

    scen_tbl = Table(scen_rows, colWidths=[46 * mm, 36 * mm, 36 * mm, 36 * mm, 26 * mm])
    scen_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(scen_tbl)

    # ==================== PAGE 3 ====================
    story.append(PageBreak())
    story.append(_section_heading("Actionable Recommendations", section_style))
    story.append(Spacer(1, 2.5 * mm))

    ceo_recs = budget["recommendations"]["ceo"]
    hr_recs = budget["recommendations"]["hr"]
    ceo_html = "<br/><br/>".join(f"<b>{i+1}.</b> {txt}" for i, txt in enumerate(ceo_recs))
    hr_html = "<br/><br/>".join(f"<b>{i+1}.</b> {txt}" for i, txt in enumerate(hr_recs))

    rec_tbl = Table(
        [
            ["For the CEO", "For HR"],
            [Paragraph(ceo_html, body_style), Paragraph(hr_html, body_style)],
        ],
        colWidths=[90 * mm, 90 * mm],
    )
    rec_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, SLATE_200),
                ("VALIGN", (0, 1), (-1, 1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(rec_tbl)
    story.append(Spacer(1, 5 * mm))

    story.append(_section_heading("Planning Assumptions", section_style))
    story.append(Spacer(1, 2.5 * mm))

    assump_rows: list[list[Any]] = [["Department", "Assumed Annual Cost / Head", "Parameter", "Value"]]
    dept_cost_items = list(assumptions["assumed_cost_per_head"].items())
    param_items = [
        ("Hiring one-time %", f"{int(round(assumptions['hiring_one_time_pct'] * 100))}%"),
        ("Exit one-time %", f"{int(round(assumptions['exit_one_time_pct'] * 100))}%"),
        ("Ramp-up duration", f"{assumptions['ramp_up_months']} months"),
        (
            "Ramp-up productivity loss",
            f"{int(round(assumptions['ramp_up_productivity_loss_pct'] * 100))}%",
        ),
        ("Planning horizon", f"{assumptions['horizon_months']} months"),
    ]
    row_count = max(len(dept_cost_items), len(param_items))
    for i in range(row_count):
        d_name, d_cost = (
            (dept_cost_items[i][0], format_inr(dept_cost_items[i][1]))
            if i < len(dept_cost_items)
            else ("", "")
        )
        p_name, p_val = param_items[i] if i < len(param_items) else ("", "")
        assump_rows.append([d_name, d_cost, p_name, p_val])

    assump_tbl = Table(assump_rows, colWidths=[45 * mm, 45 * mm, 55 * mm, 35 * mm])
    assump_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
                ("ALIGN", (1, 1), (1, -1), "RIGHT"),
                ("ALIGN", (3, 1), (3, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(assump_tbl)
    story.append(Spacer(1, 5 * mm))

    story.append(_section_heading("Method & Data Confidence", section_style))
    story.append(Spacer(1, 2.5 * mm))
    method_lines = [
        "Run-rate 6m = current headcount x (assumed annual cost / 12) x 6 months.",
        "Planned 6m = projected available x monthly cost x 6 + planned exits x exit % + confirmed incoming x hiring %.",
        "Gap closure 6m = (hiring gap x annual cost x hiring %) + (hiring gap x monthly cost x 6 months).",
        "Scenario net 6m = hire 6m cost (one-time + 6m run-rate) - exit 6m net saving (6m saved - one-time exit cost).",
    ]
    for line in method_lines:
        story.append(Paragraph(f"- {line}", body_style))
    story.append(Spacer(1, 2.5 * mm))

    story.append(
        Paragraph(
            f"<b>Data confidence:</b> Completeness {summary['data_completeness_pct']}%  |  "
            f"Freshness (<=30d) {summary['data_freshness_pct']}%  |  "
            f"Open review flags: {summary['open_review_flags']}",
            body_style,
        )
    )
    story.append(Spacer(1, 2.5 * mm))
    story.append(
        Paragraph(
            "<b>Illustrative planning assumptions, not payroll data.</b>",
            body_style,
        )
    )

    doc.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
    return buffer.getvalue()
