"use client";

import {
  ArrowRight,
  Award,
  CheckCircle2,
  MapPin,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  StatusBadge,
  Tooltip,
} from "@/components/ui";
import { useChartColors } from "@/lib/theme";
import type { DepartmentData, HealthStatus } from "@/lib/types";

interface DeptIntelligenceProps {
  departments: DepartmentData[];
  selectedDeptName: string;
  onSelectDept: (name: string) => void;
  onOpenAsk: (question: string) => void;
  onGoToForecast: () => void;
  onGoToReview: () => void;
}

const DOT_COLOR: Record<HealthStatus, string> = {
  GREEN: "bg-emerald-500",
  AMBER: "bg-amber-500",
  RED: "bg-rose-500",
};

export default function DeptIntelligence({
  departments,
  selectedDeptName,
  onSelectDept,
  onOpenAsk,
  onGoToForecast,
  onGoToReview,
}: DeptIntelligenceProps) {
  const chartColors = useChartColors();
  const dept =
    departments.find((d) => d.department === selectedDeptName) ?? departments[0];

  if (!dept) {
    return (
      <Panel className="p-8 text-center text-sm text-muted">
        No departments available in current role scope.
      </Panel>
    );
  }

  const { metrics, signals, ml_forecast } = dept;
  const critEntries = Object.entries(metrics.critical_skill_holders).sort(
    (a, b) => a[1] - b[1]
  );
  const minHolders =
    critEntries.length > 0 ? Math.min(...critEntries.map(([, c]) => c)) : 0;
  const maxHolders =
    critEntries.length > 0 ? Math.max(...critEntries.map(([, c]) => c), 1) : 1;

  const plannedExitRate =
    metrics.current > 0
      ? Number(((metrics.expected_exits / metrics.current) * 100).toFixed(2))
      : 0;

  const openDeptFlags = dept.data_quality_flags.filter(
    (fl) => fl.status === "OPEN"
  );

  const chartData = departments.map((d) => {
    const rate =
      d.metrics.current > 0
        ? Number(((d.metrics.expected_exits / d.metrics.current) * 100).toFixed(2))
        : 0;
    return {
      department: d.department,
      plannedExitRate: rate,
      modelAttritionRisk: d.ml_forecast.dept_attrition_risk_pct,
      isSelected: d.department === dept.department,
    };
  });

  return (
    <div className="space-y-6">
      {/* 1. Toolbar Panel: Department Selector Pills */}
      <Panel className="flex flex-wrap max-md:flex-nowrap max-md:overflow-x-auto max-md:snap-x items-center gap-2 p-4">
        {departments.map((d) => {
          const active = d.department === dept.department;
          return (
            <button
              key={d.department}
              type="button"
              onClick={() => onSelectDept(d.department)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 max-md:shrink-0 max-md:snap-start max-md:min-h-[44px] text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? "bg-orange-600 text-white shadow-sm"
                  : "bg-surface-2 text-body hover:bg-line hover:text-ink"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  active ? "bg-white" : DOT_COLOR[d.overall_status]
                }`}
              />
              <span>{d.department}</span>
            </button>
          );
        })}
      </Panel>

      {/* 2. Department Header Row & Override Banner */}
      <Panel className="p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-ink">
                {dept.department}
              </h2>
              <StatusBadge status={dept.overall_status} />
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-body">
                Data confidence: {dept.data_confidence}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Last quarter</span>
              <StatusBadge status={dept.last_quarter_status} />
              <span>→ now</span>
              <StatusBadge status={dept.overall_status} />
              <span className="text-faint">·</span>
              <span>{metrics.current} people</span>
              <span className="text-faint">·</span>
              <span>Avg tenure {metrics.avg_tenure_months} mo</span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onOpenAsk(
                  `Why is ${dept.department} marked ${dept.overall_status.toLowerCase()}?`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-base font-semibold text-white shadow-sm transition-all hover:bg-orange-700 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask why</span>
            </button>
            <button
              type="button"
              onClick={onGoToForecast}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-body transition-all hover:border-brand-line hover:text-brand-strong cursor-pointer"
            >
              <span>View forecast</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {dept.override_triggered && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-critical-border bg-critical-bg px-4 py-3 text-xs text-critical-fg">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-critical-fg" />
              <span className="font-semibold">
                Critical-risk override active: status follows business-continuity rules, not an average of the four signals.
              </span>
            </div>
            <Tooltip content={dept.overall_status_rule}>
              <span className="cursor-help rounded-lg border border-critical-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-critical-fg">
                View rule
              </span>
            </Tooltip>
          </div>
        )}
      </Panel>

      {/* 3. KPI Grid (4 Cards) */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Performance"
          value={`${metrics.avg_performance.toFixed(2)} / 5.0`}
          icon={<Award className="h-4 w-4" />}
          note={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Healthy at 3.8 or above</span>
              <StatusBadge status={signals.performance} />
            </div>
          }
        />

        <KpiCard
          label="Skills coverage"
          value={minHolders <= 1 ? "1 person" : `${minHolders} holders`}
          icon={<ShieldAlert className="h-4 w-4" />}
          note={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {minHolders <= 1
                  ? "1 person: key-person dependency risk"
                  : "Min holders per critical skill"}
              </span>
              <StatusBadge status={signals.skills} />
            </div>
          }
        />

        <KpiCard
          label="Attrition"
          value={`${plannedExitRate}%`}
          icon={<TrendingDown className="h-4 w-4" />}
          note={
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-body">
                  Chance next month is a high-exit month (illustrative):{" "}
                  {ml_forecast.dept_attrition_risk_pct}%
                  <ModelTag />
                </span>
                <StatusBadge status={signals.attrition} />
              </div>
              <p className="text-[11px] text-muted">
                Department-level estimate, never individual
              </p>
            </div>
          }
        />

        <KpiCard
          label="Headcount"
          value={
            metrics.hiring_gap > 0 ? `Hiring gap +${metrics.hiring_gap}` : "On plan"
          }
          icon={<Users className="h-4 w-4" />}
          note={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {metrics.current} current / {metrics.required} req (
                {metrics.projected_available} avail)
              </span>
              <StatusBadge status={signals.headcount} />
            </div>
          }
        />
      </div>

      {/* 4. Chart Row (7 / 5 cols) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 7 Cols: Two Side-by-Side Horizontal Bar Charts */}
        <Panel className="p-5 sm:p-6 xl:col-span-7">
          <div className="mb-4">
            <h2 className="text-base font-bold text-ink">
              Attrition signals by department
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {dept.department} highlighted across visible departments
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Horizontal Chart 1: Planned exit rate (0-10%) */}
            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <div className="mb-2 text-xs font-bold text-ink">
                Planned exit rate (rule-based)
              </div>
              <div className="h-[230px] max-sm:h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={chartData}
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      stroke={chartColors.grid}
                      strokeDasharray="3 3"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      domain={[0, 10]}
                      unit="%"
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.axis, fontSize: 12 }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="department"
                      width={84}
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.axisLabel, fontSize: 12, fontWeight: 500 }}
                      tickLine={false}
                    />
                    <RechartsTooltip
                      content={<ChartTooltip formatter={(val) => `${val}%`} />}
                      cursor={{ fill: chartColors.barCursor }}
                      allowEscapeViewBox={{ x: true, y: true }}
                      wrapperStyle={{ zIndex: 50 }}
                    />
                    <Bar
                      dataKey="plannedExitRate"
                      name="Planned exit rate (%)"
                      radius={[0, 6, 6, 0]}
                      isAnimationActive={false}
                    >
                      {chartData.map((entry) => (
                        <Cell
                          key={entry.department}
                          fill={chartColors.actual}
                          fillOpacity={entry.isSelected ? 1 : 0.35}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Horizontal Chart 2: Chance next month is a high-exit month (0-100%) */}
            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-ink">
                  Chance next month is a high-exit month (model)
                </span>
                <ModelTag />
              </div>
              <div className="h-[230px] max-sm:h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={chartData}
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      stroke={chartColors.grid}
                      strokeDasharray="3 3"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      unit="%"
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.axis, fontSize: 12 }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="department"
                      width={84}
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.axisLabel, fontSize: 12, fontWeight: 500 }}
                      tickLine={false}
                    />
                    <RechartsTooltip
                      content={<ChartTooltip formatter={(val) => `${val}%`} />}
                      cursor={{ fill: chartColors.barCursor }}
                      allowEscapeViewBox={{ x: true, y: true }}
                      wrapperStyle={{ zIndex: 50 }}
                    />
                    <Bar
                      dataKey="modelAttritionRisk"
                      name="Chance next month is a high-exit month (%)"
                      radius={[0, 6, 6, 0]}
                      isAnimationActive={false}
                    >
                      {chartData.map((entry) => (
                        <Cell
                          key={entry.department}
                          fill={chartColors.modelRiskFill}
                          stroke={chartColors.modelRiskStroke}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                          fillOpacity={entry.isSelected ? 1 : 0.45}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </Panel>

        {/* Right 5 Cols: Critical Skill Coverage */}
        <Panel className="flex flex-col justify-between p-5 sm:p-6 xl:col-span-5">
          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Critical skill coverage
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Holders per critical skill in {dept.department}
                </p>
              </div>
              <StatusBadge status={signals.skills} />
            </div>

            <div className="space-y-3.5">
              {critEntries.map(([skill, holders]) => {
                const skillStatus: HealthStatus =
                  holders <= 1 ? "RED" : holders === 2 ? "AMBER" : "GREEN";
                const barPct = Math.round((holders / maxHolders) * 100);
                const barColor =
                  skillStatus === "RED"
                    ? "bg-rose-500"
                    : skillStatus === "AMBER"
                      ? "bg-amber-500"
                      : "bg-emerald-500";
                return (
                  <div
                    key={skill}
                    className="rounded-xl border border-line bg-surface-2 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {skill}
                      </span>
                      <StatusBadge status={skillStatus} />
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.max(8, barPct)}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-body">
                        {holders} {holders === 1 ? "holder" : "holders"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-line pt-3.5 text-xs text-muted">
            <span>Continuity rule</span>
            <span className="font-medium text-body">
              ≤1 holder triggers Critical override
            </span>
          </div>
        </Panel>
      </div>

      {/* 5. Bottom Panel: City Split Table + Why This Status + Data Quality Flags */}
      <Panel className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left 7 Cols: City Headcount Split Table */}
          <div className="lg:col-span-7">
            <div className="border-b border-line p-5 sm:px-6">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-brand-strong" />
                <h2 className="text-base font-bold text-ink">
                  City headcount split
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                Distribution across Bengaluru, Pune, and Hyderabad
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <th className="px-6 py-3">City</th>
                    <th className="px-4 py-3 text-right">People</th>
                    <th className="px-4 py-3 text-right">Share</th>
                    <th className="px-6 py-3">Distribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {Object.entries(dept.city_breakdown).map(([city, count]) => {
                    const pct =
                      metrics.current > 0
                        ? Math.round((count / metrics.current) * 100)
                        : 0;
                    return (
                      <tr key={city} className="hover:bg-surface-2">
                        <td className="px-6 py-3.5 font-semibold text-ink">
                          {city}
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium text-body">
                          {count}
                        </td>
                        <td className="px-4 py-3.5 text-right text-muted">
                          {pct}%
                        </td>
                        <td className="px-6 py-3.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className="h-full rounded-full bg-orange-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right 5 Cols: Why This Status */}
          <div className="p-5 sm:p-6 lg:col-span-5">
            <h2 className="text-base font-bold text-ink">Why this status</h2>
            <p className="mt-0.5 text-xs text-muted">
              Deterministic rules and supporting evidence for {dept.department}
            </p>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-body">
              {dept.reasons.map((r, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Data-Quality Flags Strip Below */}
        <div className="border-t border-line bg-surface-2 p-5 sm:px-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Data-quality flags ({dept.department})
              </h3>
              {openDeptFlags.length === 0 ? (
                <div className="mt-1.5 inline-flex items-center gap-2 text-xs font-medium text-healthy-fg">
                  <CheckCircle2 className="h-4 w-4 text-healthy-fg" />
                  <span>All records verified, no open flags</span>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {openDeptFlags.map((fl) => (
                    <span
                      key={fl.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-attention-border bg-attention-bg px-2.5 py-1 text-xs text-attention-fg"
                    >
                      <strong className="font-mono">{fl.id}</strong>
                      <span>· {fl.issue}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onGoToReview}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-brand-strong transition-all hover:border-brand-line sm:self-center cursor-pointer"
            >
              <span>Open review queue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
