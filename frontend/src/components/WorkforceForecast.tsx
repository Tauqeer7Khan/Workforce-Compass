"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
  StatusBadge,
} from "@/components/ui";
import { getHeadcountStatus } from "@/lib/thresholds";
import { useChartColors } from "@/lib/theme";
import { useIsMobile } from "@/lib/useIsMobile";
import type { DepartmentData, HealthStatus } from "@/lib/types";

interface WorkforceForecastProps {
  departments: DepartmentData[];
  selectedDeptName: string;
  onSelectDept: (name: string) => void;
  onOpenAsk: (question: string) => void;
  onGoToReview: () => void;
}

const DOT_COLOR: Record<HealthStatus, string> = {
  GREEN: "bg-emerald-500",
  AMBER: "bg-amber-500",
  RED: "bg-rose-500",
};

export default function WorkforceForecast({
  departments,
  selectedDeptName,
  onSelectDept,
  onOpenAsk,
  onGoToReview,
}: WorkforceForecastProps) {
  const chartColors = useChartColors();
  const isMobile = useIsMobile();
  const dept =
    departments.find((d) => d.department === selectedDeptName) ?? departments[0];

  const [simOverrides, setSimOverrides] = useState<
    Record<
      string,
      Partial<{
        exits: number;
        incoming: number;
        transfers: number;
        required: number;
      }>
    >
  >({});

  const sortedDepts = useMemo(
    () =>
      [...departments].sort(
        (a, b) => b.metrics.hiring_gap - a.metrics.hiring_gap
      ),
    [departments]
  );

  const connectedSeries = useMemo(() => {
    if (!dept) return [];
    const pts = dept.ml_forecast.series.map((p) => ({ ...p }));
    for (let i = 0; i < pts.length - 1; i++) {
      if (
        pts[i].actual !== null &&
        pts[i + 1].actual === null &&
        pts[i + 1].forecast !== null
      ) {
        pts[i].forecast = pts[i].actual;
      }
    }
    return pts;
  }, [dept]);

  if (!dept) {
    return (
      <Panel className="p-8 text-center text-sm text-muted">
        No departments available in current role scope.
      </Panel>
    );
  }

  const { metrics, ml_forecast } = dept;
  const ov = simOverrides[dept.department] ?? {};
  const simExits = ov.exits ?? metrics.expected_exits;
  const simIncoming = ov.incoming ?? metrics.confirmed_incoming;
  const simTransfers = ov.transfers ?? metrics.approved_transfers;
  const simRequired = ov.required ?? metrics.required;

  const setSimField = (
    field: "exits" | "incoming" | "transfers" | "required",
    val: number
  ) => {
    setSimOverrides((prev) => ({
      ...prev,
      [dept.department]: { ...prev[dept.department], [field]: val },
    }));
  };
  const setSimExits = (v: number) => setSimField("exits", v);
  const setSimIncoming = (v: number) => setSimField("incoming", v);
  const setSimTransfers = (v: number) => setSimField("transfers", v);
  const setSimRequired = (v: number) => setSimField("required", v);

  const isModified =
    simExits !== metrics.expected_exits ||
    simIncoming !== metrics.confirmed_incoming ||
    simTransfers !== metrics.approved_transfers ||
    simRequired !== metrics.required;

  const simProjectedAvailable =
    metrics.current - simExits + simIncoming + simTransfers;
  const simHiringGap = Math.max(0, simRequired - simProjectedAvailable);
  const simHeadcountStatus = getHeadcountStatus(simHiringGap, simRequired);

  const maxExits = Math.max(10, Math.ceil(metrics.current * 0.12));
  const maxIncoming = Math.max(
    12,
    Math.ceil(metrics.required * 0.12),
    simIncoming
  );
  const minRequired = Math.max(1, Math.floor(metrics.required * 0.85));
  const maxRequired = Math.ceil(metrics.required * 1.15);

  const handleResetPlan = () => {
    setSimOverrides((prev) => {
      const next = { ...prev };
      delete next[dept.department];
      return next;
    });
  };

  const handleCloseGap = () => {
    const needed = Math.max(
      0,
      simRequired - (metrics.current - simExits + simTransfers)
    );
    setSimIncoming(needed);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Pill, Governance Note & Department Pills */}
      <Panel className="flex flex-col justify-between gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-line bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
              <CalendarClock className="h-3.5 w-3.5" />
              Next 6–12 months
            </span>
            <span className="text-xs text-muted">
              Projected hiring need and rationale only. Does not run recruitment or ATS workflows.
            </span>
          </div>
        </div>

        <div className="flex flex-wrap max-md:flex-nowrap max-md:overflow-x-auto max-md:snap-x items-center gap-2">
          {departments.map((d) => {
            const active = d.department === dept.department;
            return (
              <button
                key={d.department}
                type="button"
                onClick={() => onSelectDept(d.department)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 max-md:shrink-0 max-md:snap-start max-md:min-h-[44px] text-xs font-semibold transition-all cursor-pointer ${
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
        </div>
      </Panel>

      {/* 2. What-If Simulator Panel (Client-Side Only) */}
      <Panel className="p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-line pb-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-brand-strong" />
            <h2 className="text-base font-bold text-ink">
              {dept.department} — Headcount Plan What-If Simulator
            </h2>
            <span className="rounded-full border border-brand-line bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-strong">
              What-if, not saved
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetPlan}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-body transition hover:bg-surface-2 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to approved plan</span>
            </button>
            <button
              type="button"
              onClick={handleCloseGap}
              className="rounded-xl bg-orange-600 px-4 py-2 text-base font-semibold text-white shadow-sm transition hover:bg-orange-700 cursor-pointer"
            >
              Show incoming needed to close gap
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 pt-5 md:grid-cols-2 xl:grid-cols-4">
          {/* Slider 1: Expected exits */}
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="slider-exits"
                className="text-xs font-semibold text-ink"
              >
                Expected exits
              </label>
              <span className="text-sm font-bold text-brand-strong">
                {simExits}
              </span>
            </div>
            <input
              id="slider-exits"
              type="range"
              min={0}
              max={maxExits}
              value={simExits}
              onChange={(e) => setSimExits(Number(e.target.value))}
              className="w-full cursor-pointer accent-orange-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>0</span>
              <span>Approved: {metrics.expected_exits}</span>
              <span>{maxExits}</span>
            </div>
          </div>

          {/* Slider 2: Confirmed incoming */}
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="slider-incoming"
                className="text-xs font-semibold text-ink"
              >
                Confirmed incoming
              </label>
              <span className="text-sm font-bold text-brand-strong">
                {simIncoming}
              </span>
            </div>
            <input
              id="slider-incoming"
              type="range"
              min={0}
              max={maxIncoming}
              value={simIncoming}
              onChange={(e) => setSimIncoming(Number(e.target.value))}
              className="w-full cursor-pointer accent-orange-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>0</span>
              <span>Approved: {metrics.confirmed_incoming}</span>
              <span>{maxIncoming}</span>
            </div>
          </div>

          {/* Slider 3: Approved transfers */}
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="slider-transfers"
                className="text-xs font-semibold text-ink"
              >
                Approved transfers
              </label>
              <span className="text-sm font-bold text-brand-strong">
                {simTransfers > 0 ? `+${simTransfers}` : simTransfers}
              </span>
            </div>
            <input
              id="slider-transfers"
              type="range"
              min={-10}
              max={10}
              value={simTransfers}
              onChange={(e) => setSimTransfers(Number(e.target.value))}
              className="w-full cursor-pointer accent-orange-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>-10</span>
              <span>Approved: {metrics.approved_transfers}</span>
              <span>+10</span>
            </div>
          </div>

          {/* Slider 4: Required headcount */}
          <div className="rounded-xl border border-brand-line bg-brand-soft p-4">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="slider-required"
                className="text-xs font-semibold text-ink"
              >
                Required headcount
              </label>
              <span className="text-sm font-bold text-brand-strong">
                {simRequired}
              </span>
            </div>
            <input
              id="slider-required"
              type="range"
              min={minRequired}
              max={maxRequired}
              value={simRequired}
              onChange={(e) => setSimRequired(Number(e.target.value))}
              className="w-full cursor-pointer accent-orange-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>{minRequired}</span>
              <span>Approved: {metrics.required}</span>
              <span>{maxRequired}</span>
            </div>
          </div>
        </div>
      </Panel>

      {/* 3. KPI Grid (4 Cards) */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Required"
          value={simRequired}
          delta={isModified ? "what-if" : undefined}
          positive={!isModified}
          icon={<Users className="h-4 w-4" />}
          note={`Approved plan: ${metrics.required}`}
        />

        <KpiCard
          label="Projected available"
          value={simProjectedAvailable}
          icon={<Users className="h-4 w-4" />}
          note={`${metrics.current} current − ${simExits} exits + ${simIncoming} incoming`}
        />

        <KpiCard
          highlight={simHiringGap > 0}
          label="Hiring gap"
          value={simHiringGap > 0 ? `+${simHiringGap}` : "0"}
          delta={isModified ? "what-if" : undefined}
          positive={simHiringGap === 0}
          icon={<TrendingUp className="h-4 w-4" />}
          note={
            <div className="flex items-center justify-between gap-2">
              <span>Headcount signal</span>
              <StatusBadge status={simHeadcountStatus} />
            </div>
          }
        />

        <KpiCard
          label="Trend-projected headcount"
          value={ml_forecast.trend_projected_headcount}
          icon={<TrendingUp className="h-4 w-4" />}
          note={
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span>R² {(ml_forecast.r2_confidence * 100).toFixed(1)}%</span>
              <ModelTag />
            </div>
          }
        />
      </div>

      {/* 4. Chart Row (8 / 4 cols) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 8 Cols: LineChart */}
        <Panel className="p-5 sm:p-6 xl:col-span-8">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-ink">
                {dept.department} — 12-Month History &amp; 6-Month Trend Projection
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Trained live with scikit-learn LinearRegression on 12 months of synthetic department history.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ModelTag />
              <span className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-semibold text-body">
                Target: {simRequired}
              </span>
            </div>
          </div>

          <div className="h-[300px] max-sm:h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={connectedSeries}
                margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
              >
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
                <Legend wrapperStyle={{ fontSize: "12px", color: chartColors.axisLabel }} />
                <ReferenceLine
                  y={simRequired}
                  stroke={chartColors.reference}
                  strokeDasharray="4 4"
                  label={{
                    value: `Required (${simRequired})`,
                    position: "insideTopLeft",
                    fill: chartColors.reference,
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Historical headcount"
                  stroke={chartColors.actual}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: chartColors.actual }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="Trend-projected headcount"
                  stroke={chartColors.forecast}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={{ r: 3, fill: chartColors.forecast }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Y-axis does not start at zero.
          </p>
        </Panel>

        {/* Right 4 Cols: Formula Ledger + Why Hiring Is Needed + Low-Confidence Banner */}
        <Panel className="flex flex-col justify-between space-y-4 p-5 sm:p-6 xl:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-base font-bold text-ink">Formula ledger</h2>
              <button
                type="button"
                onClick={() =>
                  onOpenAsk(
                    `Explain the hiring forecast and model confidence for ${dept.department}.`
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-strong hover:opacity-80 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ask AI</span>
              </button>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between text-body">
                <dt>Required headcount</dt>
                <dd className="font-mono font-semibold text-ink">
                  {simRequired}
                </dd>
              </div>
              <div className="flex justify-between text-body">
                <dt>Current headcount</dt>
                <dd className="font-mono">{metrics.current}</dd>
              </div>
              <div className="flex justify-between text-muted">
                <dt>− Expected exits</dt>
                <dd className="font-mono text-critical-fg">−{simExits}</dd>
              </div>
              <div className="flex justify-between text-muted">
                <dt>+ Confirmed incoming</dt>
                <dd className="font-mono text-healthy-fg">+{simIncoming}</dd>
              </div>
              <div className="flex justify-between text-muted">
                <dt>± Approved transfers</dt>
                <dd className="font-mono">
                  {simTransfers >= 0 ? `+${simTransfers}` : simTransfers}
                </dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2 font-semibold text-ink">
                <dt>= Projected available</dt>
                <dd className="font-mono">{simProjectedAvailable}</dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2">
                <dt className="font-bold text-ink">Projected hiring gap</dt>
                <dd className="font-mono text-sm font-bold text-ink">
                  {simHiringGap > 0 ? `+${simHiringGap}` : "0"}
                </dd>
              </div>
            </dl>

            <div className="border-t border-line pt-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Why hiring is needed
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-body">
                {dept.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted">
                Chance next month is a high-exit month (illustrative)
                <ModelTag label="Illustrative" />
              </span>
              <span className="font-mono font-bold text-ink">
                {ml_forecast.dept_attrition_risk_pct}%
              </span>
            </div>

            {ml_forecast.low_confidence && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-attention-border bg-attention-bg p-3 text-xs text-attention-fg">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-attention-fg" />
                  <span>Low-confidence forecast</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToReview}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-attention-fg underline hover:opacity-80 cursor-pointer"
                >
                  <span>Review flag</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </Panel>
      </div>

      {/* 5. All-Departments Outlook Table */}
      <Panel className="overflow-hidden">
        <div className="border-b border-line p-5 sm:px-6">
          <h2 className="text-base font-bold text-ink">
            All-departments hiring outlook
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Sorted by hiring gap descending. Select any row or press Enter to simulate its plan.
          </p>
        </div>

        {/* Mobile Card View (< md) */}
        <div className="space-y-3 p-4 md:hidden">
          {sortedDepts.map((d) => {
            const selected = d.department === dept.department;
            return (
              <button
                key={`mob-fc-${d.department}`}
                type="button"
                onClick={() => onSelectDept(d.department)}
                className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  selected
                    ? "border-brand-line bg-brand-soft"
                    : "border-line bg-surface-2"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">{d.department}</span>
                  <StatusBadge status={d.overall_status} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-[11px] text-muted">Current / Req</div>
                    <div className="font-semibold text-ink">
                      {d.metrics.current} / {d.metrics.required}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">Hiring gap</div>
                    <div className="font-bold text-ink">
                      {d.metrics.hiring_gap > 0 ? `+${d.metrics.hiring_gap}` : "0"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">Trend (R²)</div>
                    <div className="font-semibold text-brand-strong">
                      {d.ml_forecast.trend_projected_headcount} ({(d.ml_forecast.r2_confidence * 100).toFixed(0)}%)
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5">Department</th>
                <th className="px-3 py-3.5">Status</th>
                <th className="px-3 py-3.5 text-right">Current</th>
                <th className="px-3 py-3.5 text-right">Required</th>
                <th className="px-3 py-3.5 text-right">Projected available</th>
                <th className="px-3 py-3.5 text-right">Hiring gap</th>
                <th className="px-3 py-3.5 text-right">
                  Trend-projected headcount
                </th>
                <th className="px-3 py-3.5 text-right">Model confidence</th>
                <th className="px-5 py-3.5 text-right">Attrition risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {sortedDepts.map((d) => {
                const isSelected = d.department === dept.department;
                return (
                  <tr
                    key={d.department}
                    tabIndex={0}
                    onClick={() => onSelectDept(d.department)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectDept(d.department);
                      }
                    }}
                    className={`cursor-pointer transition-colors focus:bg-brand-soft focus:outline-none ${
                      isSelected ? "bg-brand-soft" : "hover:bg-surface-2"
                    }`}
                  >
                    <td className="px-5 py-3.5 font-semibold text-ink">
                      {d.department}
                    </td>
                    <td className="px-3 py-3.5">
                      <StatusBadge status={d.overall_status} />
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-body">
                      {d.metrics.current}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-body">
                      {d.metrics.required}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-body">
                      {d.metrics.projected_available}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-bold text-ink">
                      {d.metrics.hiring_gap > 0
                        ? `+${d.metrics.hiring_gap}`
                        : "0"}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-semibold text-brand-strong">
                      {d.ml_forecast.trend_projected_headcount}
                    </td>
                    <td
                      className={`px-3 py-3.5 text-right font-mono ${
                        d.ml_forecast.low_confidence
                          ? "font-semibold text-attention-fg"
                          : "text-healthy-fg"
                      }`}
                    >
                      R² {(d.ml_forecast.r2_confidence * 100).toFixed(1)}%
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-body">
                      {d.ml_forecast.dept_attrition_risk_pct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
