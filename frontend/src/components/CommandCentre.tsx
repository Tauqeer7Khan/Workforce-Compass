"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Database,
  ShieldAlert,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartTooltip,
  KpiCard,
  ModelTag,
  Panel,
  SlideOver,
  StatusBadge,
  Tooltip,
} from "@/components/ui";
import { useChartColors } from "@/lib/theme";
import { useIsMobile } from "@/lib/useIsMobile";
import type {
  DashboardResponse,
  DepartmentData,
  HealthStatus,
} from "@/lib/types";

interface CommandCentreProps {
  dashboard: DashboardResponse;
  onSelectDepartment: (department: string) => void;
  onOpenReviewQueue: () => void;
  onAskQuestion: (question: string) => void;
}

type SignalKey = "performance" | "skills" | "attrition" | "headcount" | "overall";

interface ActiveCellDetail {
  dept: DepartmentData;
  signalKey: SignalKey;
  signalLabel: string;
  status: HealthStatus;
  figure: string;
  ruleText: string;
  explanation: string;
}

const CELL_STYLES: Record<
  HealthStatus,
  { classes: string; word: string; Icon: typeof CheckCircle2 }
> = {
  GREEN: {
    classes:
      "border-healthy-border bg-healthy-bg text-healthy-fg hover:opacity-90",
    word: "Healthy",
    Icon: CheckCircle2,
  },
  AMBER: {
    classes:
      "border-attention-border bg-attention-bg text-attention-fg hover:opacity-90",
    word: "Attention",
    Icon: AlertCircle,
  },
  RED: {
    classes:
      "border-critical-border bg-critical-bg text-critical-fg hover:opacity-90",
    word: "Critical",
    Icon: AlertTriangle,
  },
};

function getSignalMeta(
  dept: DepartmentData,
  key: SignalKey
): Omit<ActiveCellDetail, "dept"> {
  const { metrics, signals } = dept;
  const critValues = Object.values(metrics.critical_skill_holders);
  const minHolders = critValues.length > 0 ? Math.min(...critValues) : 0;
  const exitRate =
    metrics.current > 0
      ? ((metrics.expected_exits / metrics.current) * 100).toFixed(1)
      : "0.0";

  switch (key) {
    case "performance":
      return {
        signalKey: "performance",
        signalLabel: "Performance",
        status: signals.performance,
        figure: metrics.avg_performance.toFixed(2),
        ruleText: "Healthy >= 3.80 | Attention 3.20-3.79 | Critical < 3.20",
        explanation: `Department average performance score is ${metrics.avg_performance.toFixed(
          2
        )} / 5.00.`,
      };
    case "skills":
      return {
        signalKey: "skills",
        signalLabel: "Skills Coverage",
        status: signals.skills,
        figure: `${minHolders} ${minHolders === 1 ? "holder" : "holders"}`,
        ruleText:
          "Critical <= 1 holder (override) | Attention = 2 holders | Healthy >= 3 holders",
        explanation:
          minHolders <= 1
            ? "Single-holder critical skill dependency triggers Critical-Risk Override."
            : `Minimum ${minHolders} holders across tracked critical skills.`,
      };
    case "attrition":
      return {
        signalKey: "attrition",
        signalLabel: "Planned Attrition",
        status: signals.attrition,
        figure: `${exitRate}%`,
        ruleText: "Healthy < 1.8% | Attention 1.8%-5.9% | Critical >= 6.0%",
        explanation: `${metrics.expected_exits} expected exits out of ${metrics.current} employees (${exitRate}%).`,
      };
    case "headcount":
      return {
        signalKey: "headcount",
        signalLabel: "Headcount Plan",
        status: signals.headcount,
        figure: metrics.hiring_gap > 0 ? `+${metrics.hiring_gap}` : "On plan",
        ruleText:
          "Critical >= 6% gap (override) | Attention > 0 gap | Healthy = 0 gap",
        explanation: `${metrics.projected_available} projected available vs ${metrics.required} required (${metrics.hiring_gap_pct}% gap).`,
      };
    case "overall":
      return {
        signalKey: "overall",
        signalLabel: "Overall Health Status",
        status: dept.overall_status,
        figure: CELL_STYLES[dept.overall_status].word,
        ruleText: dept.overall_status_rule,
        explanation: dept.reasons[0] ?? "All signals within healthy targets.",
      };
  }
}

export default function CommandCentre({
  dashboard,
  onSelectDepartment,
  onOpenReviewQueue,
  onAskQuestion,
}: CommandCentreProps) {
  const { summary, departments } = dashboard;
  const chartColors = useChartColors();
  const isMobile = useIsMobile();
  const [activeCell, setActiveCell] = useState<ActiveCellDetail | null>(null);

  const worstDept = useMemo(() => {
    const red = departments.find((d) => d.overall_status === "RED");
    if (red) return red;
    return departments.find((d) => d.overall_status === "AMBER") ?? null;
  }, [departments]);

  const orgSeries = useMemo(() => {
    if (departments.length === 0) return [];
    const baseLen = departments[0].ml_forecast.series.length;
    const points: {
      month_label: string;
      actual: number | null;
      forecast: number | null;
    }[] = [];

    for (let i = 0; i < baseLen; i++) {
      const label = departments[0].ml_forecast.series[i]?.month_label ?? `M${i + 1}`;
      let actualSum = 0;
      let hasActual = false;
      let forecastSum = 0;
      let hasForecast = false;

      for (const d of departments) {
        const pt = d.ml_forecast.series[i];
        if (!pt) continue;
        if (pt.actual !== null) {
          actualSum += pt.actual;
          hasActual = true;
        }
        if (pt.forecast !== null) {
          forecastSum += pt.forecast;
          hasForecast = true;
        }
      }

      points.push({
        month_label: label,
        actual: hasActual ? actualSum : null,
        forecast: hasForecast ? Math.round(forecastSum * 10) / 10 : null,
      });
    }

    for (let i = 0; i < points.length - 1; i++) {
      if (
        points[i].actual !== null &&
        points[i + 1].actual === null &&
        points[i + 1].forecast !== null
      ) {
        points[i].forecast = points[i].actual;
      }
    }
    return points;
  }, [departments]);

  const totalRequired = useMemo(
    () => departments.reduce((acc, d) => acc + d.metrics.required, 0),
    [departments]
  );

  const doughnutData = useMemo(() => {
    const counts: Record<HealthStatus, number> = { GREEN: 0, AMBER: 0, RED: 0 };
    for (const d of departments) {
      counts[d.overall_status] += d.metrics.current;
    }
    return (["GREEN", "AMBER", "RED"] as HealthStatus[]).map((status) => ({
      status,
      name: CELL_STYLES[status].word,
      value: counts[status],
      pct:
        summary.total_employees > 0
          ? Math.round((counts[status] / summary.total_employees) * 100)
          : 0,
      color: chartColors.doughnut[status],
    }));
  }, [departments, summary.total_employees, chartColors]);

  const priorities = useMemo(
    () =>
      departments
        .filter((d) => d.metrics.hiring_gap > 0)
        .sort((a, b) => b.metrics.hiring_gap - a.metrics.hiring_gap),
    [departments]
  );

  const signalCols: { key: SignalKey; label: string }[] = [
    { key: "performance", label: "Performance" },
    { key: "skills", label: "Skills" },
    { key: "attrition", label: "Attrition" },
    { key: "headcount", label: "Headcount" },
    { key: "overall", label: "Overall" },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Executive Priority Insight Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-brand-line bg-brand-soft p-4 shadow-card sm:p-5 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="shrink-0 rounded-xl border border-brand-line bg-surface p-2.5 text-brand-strong shadow-sm">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-brand-line bg-surface px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-brand-strong">
                Priority executive insight
              </span>
              {worstDept && <StatusBadge status={worstDept.overall_status} />}
            </div>
            {worstDept ? (
              <div className="mt-1.5">
                <p className="text-sm font-semibold text-ink">
                  {worstDept.department} ({CELL_STYLES[worstDept.overall_status].word})
                </p>
                <ul className="mt-1 space-y-0.5 text-xs leading-relaxed text-body">
                  {worstDept.reasons.slice(0, 2).map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted" />
                      <span>{reason.replace(/^Critical-risk override:\s*/i, "")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-1.5 text-sm leading-relaxed text-body">
                All departments are healthy. No critical-risk overrides or hiring deficits active.
              </p>
            )}
          </div>
        </div>

        {worstDept && (
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectDepartment(worstDept.department)}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-body transition-all hover:border-brand-line hover:text-brand-strong cursor-pointer"
            >
              Inspect department
            </button>
            <button
              type="button"
              onClick={() =>
                onAskQuestion(
                  `Why is ${worstDept.department} marked ${worstDept.overall_status.toLowerCase()}?`
                )
              }
              className="rounded-xl bg-orange-600 px-4 py-2 text-base font-semibold text-white shadow-sm transition-all hover:bg-orange-700 cursor-pointer"
            >
              Ask why
            </button>
          </div>
        )}
      </div>

      {/* 2. Executive KPI Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          highlight
          label="Healthy departments"
          value={`${summary.healthy_dept_pct}%`}
          icon={<Users className="h-4 w-4" />}
          note={`${summary.green_count} Green · ${summary.amber_count} Amber · ${summary.red_count} Red`}
        />

        <KpiCard
          label="Projected hires (6–12 months)"
          value={
            summary.total_projected_hires > 0
              ? `+${summary.total_projected_hires}`
              : "0"
          }
          icon={<TrendingUp className="h-4 w-4" />}
          note="Forecast only, not ATS"
        />

        <KpiCard
          label="Data trust & completeness"
          value={`${summary.data_completeness_pct}%`}
          delta={`${summary.data_freshness_pct}% fresh ≤30d`}
          positive={summary.data_freshness_pct >= 95}
          icon={<Database className="h-4 w-4" />}
          note="Quarantined duplicates excluded from metrics"
        />

        <KpiCard
          label="Open review flags"
          value={summary.open_review_flags}
          icon={<ClipboardCheck className="h-4 w-4" />}
          note={
            <button
              type="button"
              onClick={onOpenReviewQueue}
              className="inline-flex items-center gap-1 font-semibold text-brand-strong transition-colors hover:opacity-80 cursor-pointer"
            >
              <span>Open review queue</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          }
        />
      </div>

      {/* 3. Primary Charts Row (8 / 4 cols) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 8 Cols: AreaChart */}
        <Panel className="flex flex-col justify-between p-5 sm:p-6 xl:col-span-8">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-ink">
                Workforce headcount: history and trend projection
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Aggregated 12-month history (M1–M12) and 6-month linear trend projection (M13–M18)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-body">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: chartColors.actual }}
                />
                Actual
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: chartColors.forecast }}
                />
                Trend
                <ModelTag />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: chartColors.reference }}
                />
                Approved plan
              </span>
            </div>
          </div>

          <div className="h-[280px] max-sm:h-[220px] w-full sm:h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={orgSeries}
                margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
              >
                <defs>
                  <linearGradient id="hcOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={chartColors.areaStopColor}
                      stopOpacity={chartColors.areaStartOpacity}
                    />
                    <stop
                      offset="100%"
                      stopColor={chartColors.areaStopColor}
                      stopOpacity={chartColors.areaEndOpacity}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke={chartColors.grid}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="month_label"
                  stroke={chartColors.axis}
                  tick={{ fill: chartColors.axis, fontSize: 12 }}
                  tickLine={false}
                  interval={isMobile ? 2 : undefined}
                />
                <YAxis
                  stroke={chartColors.axis}
                  tick={{ fill: chartColors.axis, fontSize: 12 }}
                  tickLine={false}
                  domain={["auto", "auto"]}
                  width={isMobile ? 36 : undefined}
                />
                <RechartsTooltip
                  content={
                    <ChartTooltip
                      formatter={(val) => `${Number(val).toLocaleString()} people`}
                    />
                  }
                  cursor={{ stroke: chartColors.cursor, strokeDasharray: "4 4" }}
                  allowEscapeViewBox={{ x: true, y: true }}
                  wrapperStyle={{ zIndex: 50 }}
                />
                <ReferenceLine
                  y={totalRequired}
                  stroke={chartColors.reference}
                  strokeDasharray="4 4"
                  label={{
                    value: `Approved plan (${totalRequired})`,
                    position: "insideTopLeft",
                    fill: chartColors.reference,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="actual"
                  name="Actual headcount"
                  stroke={chartColors.actual}
                  strokeWidth={2.5}
                  fill="url(#hcOrangeGrad)"
                  dot={{ r: 2.5, fill: chartColors.actual }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="Trend-projected headcount"
                  stroke={chartColors.forecast}
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                  dot={{ r: 2.5, fill: chartColors.forecast }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Y-axis does not start at zero.
          </p>
        </Panel>

        {/* Right 4 Cols: Doughnut */}
        <Panel className="flex flex-col justify-between p-5 sm:p-6 xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Headcount by health status
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Active employees grouped by department status
                </p>
              </div>
              <span className="shrink-0 rounded-lg border border-brand-line bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong">
                {summary.total_employees.toLocaleString()} Staff
              </span>
            </div>

            <div className="relative my-4 h-[185px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={doughnutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="72%"
                    outerRadius="95%"
                    paddingAngle={
                      doughnutData.filter((d) => d.value > 0).length > 1 ? 2 : 0
                    }
                    isAnimationActive={false}
                    stroke={chartColors.surface}
                    strokeWidth={2}
                  >
                    {doughnutData.map((entry) => (
                      <Cell key={entry.status} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    content={
                      <ChartTooltip
                        formatter={(val) => `${Number(val).toLocaleString()} people`}
                      />
                    }
                    cursor={false}
                    allowEscapeViewBox={{ x: true, y: true }}
                    wrapperStyle={{ zIndex: 50 }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-ink">
                  {summary.total_employees.toLocaleString()}
                </span>
                <span className="text-[11px] font-medium text-muted">
                  Employees
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-line pt-3">
            {doughnutData.map((row) => (
              <div
                key={row.status}
                className="flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-body">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  {row.name}
                </span>
                <span
                  className={`font-semibold ${
                    row.status === "RED" ? "text-critical-fg" : "text-ink"
                  }`}
                >
                  {row.value.toLocaleString()}{" "}
                  <span className="font-normal text-muted">({row.pct}%)</span>
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* 4. Interactive Heatmap (7 Cols) + Hiring Priorities (5 Cols) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Heatmap Panel */}
        <Panel className="p-5 sm:p-6 xl:col-span-7">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-ink">
                Department Health Heatmap
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Hover cells for rules or click any cell to inspect diagnostics
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-body">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-emerald-500" />
                Healthy
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-amber-500" />
                Attention
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-rose-500" />
                Critical
              </span>
            </div>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {departments.map((dept) => (
              <div
                key={`mob-${dept.department}`}
                className="rounded-xl border border-line bg-surface-2 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectDepartment(dept.department)}
                      className="text-left text-sm font-bold text-ink hover:text-brand-strong cursor-pointer"
                    >
                      {dept.department}
                    </button>
                    <div className="text-[11px] text-muted">
                      {dept.metrics.current} people · Data: {dept.data_confidence}
                    </div>
                  </div>
                  <StatusBadge status={dept.overall_status} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["performance", "skills", "attrition", "headcount"] as const).map((key) => {
                    const meta = getSignalMeta(dept, key);
                    const labelMap = {
                      performance: "Perf",
                      skills: "Skills",
                      attrition: "Attrition",
                      headcount: "Headcount",
                    } as const;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveCell({ dept, ...meta })}
                        className="flex items-center justify-between rounded-lg border border-line bg-surface px-2.5 py-2 text-left text-xs min-h-[44px] cursor-pointer"
                      >
                        <span className="text-[11px] text-muted">{labelMap[key]}</span>
                        <span className="font-bold text-ink">{meta.figure}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto pb-1">
            <div className="min-w-[660px]">
              <div className="mb-2 grid grid-cols-[1.5fr_repeat(5,minmax(0,1fr))] gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                <div className="px-1.5 py-1">Department</div>
                {signalCols.map((col) => (
                  <div key={col.key} className="py-1 text-center">
                    {col.label}
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {departments.map((dept) => (
                  <div
                    key={dept.department}
                    className="grid grid-cols-[1.5fr_repeat(5,minmax(0,1fr))] items-center gap-1.5"
                  >
                    <div className="px-1.5 py-1.5">
                      <div className="truncate text-sm font-semibold text-ink">
                        {dept.department}
                      </div>
                      <div className="text-xs text-muted">
                        {dept.metrics.current} people
                      </div>
                      <div className="mt-0.5 whitespace-nowrap text-xs text-muted">
                        Data confidence: {dept.data_confidence}
                      </div>
                      {dept.override_triggered && (
                        <div className="mt-1">
                          <Tooltip content={dept.overall_status_rule}>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-critical-border bg-critical-bg px-1.5 py-0.5 text-[11px] font-semibold text-critical-fg">
                              <ShieldAlert className="h-3 w-3 shrink-0" />
                              Critical-risk override
                            </span>
                          </Tooltip>
                        </div>
                      )}
                    </div>

                    {signalCols.map((col) => {
                      const meta = getSignalMeta(dept, col.key);
                      if (col.key === "overall") {
                        return (
                          <Tooltip
                            key={col.key}
                            content={`${meta.signalLabel}: ${meta.explanation} (${meta.ruleText})`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveCell({ dept, ...meta })}
                              className="flex min-h-[56px] w-full items-center justify-center rounded-xl transition-colors hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-brand/40 cursor-pointer"
                            >
                              <StatusBadge status={meta.status} />
                            </button>
                          </Tooltip>
                        );
                      }
                      const cellStyle = CELL_STYLES[meta.status];
                      const Icon = cellStyle.Icon;
                      return (
                        <Tooltip
                          key={col.key}
                          content={`${meta.signalLabel}: ${meta.explanation} (${meta.ruleText})`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveCell({ dept, ...meta })}
                            className={`flex min-h-[56px] w-full flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-brand/40 cursor-pointer ${cellStyle.classes}`}
                          >
                            <span className="text-sm font-bold leading-none">
                              {meta.figure}
                            </span>
                            <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold">
                              <Icon className="h-3 w-3 shrink-0" />
                              <span>{cellStyle.word}</span>
                            </span>
                          </button>
                        </Tooltip>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Panel>

        {/* Hiring Priorities Panel (5 Cols) */}
        <Panel className="self-start p-5 sm:p-6 xl:col-span-5">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Hiring priorities
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Departments with projected 6–12 month hiring gaps
                </p>
              </div>
              {departments.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectDepartment(
                      priorities[0]?.department ?? departments[0].department
                    )
                  }
                  className="text-xs font-semibold text-brand-strong transition-colors hover:opacity-80 cursor-pointer"
                >
                  View all →
                </button>
              )}
            </div>

            {priorities.length === 0 ? (
              <div className="rounded-xl border border-healthy-border bg-healthy-bg p-4 text-xs font-medium text-healthy-fg">
                All scoped departments are on plan with zero projected hiring gap.
              </div>
            ) : (
              <div className="space-y-3">
                {priorities.map((dept) => {
                  const gapColor =
                    dept.overall_status === "RED"
                      ? "text-critical-fg"
                      : dept.overall_status === "AMBER"
                        ? "text-attention-fg"
                        : "text-healthy-fg";
                  return (
                    <button
                      key={dept.department}
                      type="button"
                      onClick={() => onSelectDepartment(dept.department)}
                      className="group w-full rounded-xl border border-line bg-surface-2 p-3.5 text-left transition-all hover:border-brand-line hover:bg-brand-soft cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold leading-snug text-ink transition-colors group-hover:text-brand-strong">
                          {dept.department}: +{dept.metrics.hiring_gap} roles
                        </span>
                        <StatusBadge status={dept.overall_status} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                        <span>
                          {dept.metrics.projected_available} available vs{" "}
                          {dept.metrics.required} required
                        </span>
                        <span className={`font-semibold ${gapColor}`}>
                          {dept.metrics.hiring_gap_pct}% gap
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
            <span>Total projected hires</span>
            <span className="text-sm font-bold text-ink">
              +{summary.total_projected_hires}
            </span>
          </div>
        </Panel>
      </div>

      {/* Heatmap Cell SlideOver Detail Drawer */}
      <SlideOver
        isOpen={activeCell !== null}
        onClose={() => setActiveCell(null)}
        tag="Signal Diagnostic"
        title={
          activeCell
            ? `${activeCell.dept.department} — ${activeCell.signalLabel}`
            : ""
        }
        footer={
          activeCell && (
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActiveCell(null)}
                className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-body hover:bg-surface-2 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const deptName = activeCell.dept.department;
                  setActiveCell(null);
                  onSelectDepartment(deptName);
                }}
                className="rounded-xl bg-orange-600 px-4 py-2 text-base font-semibold text-white shadow-sm hover:bg-orange-700 cursor-pointer"
              >
                Open department intelligence
              </button>
            </div>
          )
        }
      >
        {activeCell && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 p-4">
              <div>
                <div className="text-xs font-medium text-muted">
                  Measured Value
                </div>
                <div className="mt-0.5 text-xl font-bold text-ink">
                  {activeCell.figure}
                </div>
              </div>
              <StatusBadge status={activeCell.status} />
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Signal Explanation
              </h4>
              <p className="text-sm leading-relaxed text-body">
                {activeCell.explanation}
              </p>
            </div>

            <div className="space-y-1.5 rounded-xl border border-line bg-surface-2 p-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Deterministic Rule
              </h4>
              <p className="text-xs leading-relaxed text-body">
                {activeCell.ruleText}
              </p>
            </div>
          </div>
        )}
      </SlideOver>
    </div>
  );
}
