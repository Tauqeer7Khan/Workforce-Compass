"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronUp,
  Download,
  IndianRupee,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { KpiCard, Panel, StatusBadge, useToast } from "@/components/ui";
import { downloadPlanPdf, fetchBudget, runBudgetScenario } from "@/lib/api";
import { formatInr } from "@/lib/currency";
import type {
  BudgetDepartment,
  BudgetResponse,
  BudgetScenarioResponse,
  RoleType,
} from "@/lib/types";

interface BudgetPlanProps {
  role: RoleType;
  selectedDeptName: string;
  onSelectDept: (deptName: string) => void;
}

export default function BudgetPlan({
  role,
  selectedDeptName,
  onSelectDept,
}: BudgetPlanProps) {
  const { showToast } = useToast();

  const [budget, setBudget] = useState<BudgetResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [hires, setHires] = useState<number>(0);
  const [exits, setExits] = useState<number>(0);
  const [scenario, setScenario] = useState<BudgetScenarioResponse | null>(null);
  const [scenarioLoading, setScenarioLoading] = useState<boolean>(false);

  const [recTab, setRecTab] = useState<"ceo" | "hr">("ceo");
  const [assumptionsOpen, setAssumptionsOpen] = useState<boolean>(false);
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);

  const loadBudget = useCallback(
    async (targetRole: RoleType) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchBudget(targetRole);
        setBudget(res);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to load budget plan.";
        setError(msg);
        showToast(msg, "warning");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadBudget(role);
    }, 0);
    return () => clearTimeout(timer);
  }, [role, loadBudget]);

  const departments = useMemo(() => budget?.departments ?? [], [budget]);

  const selectedDept: BudgetDepartment | null = useMemo(() => {
    if (departments.length === 0) return null;
    return (
      departments.find((d) => d.department === selectedDeptName) ??
      departments[0]
    );
  }, [departments, selectedDeptName]);

  const activeDeptName = selectedDept?.department ?? "";

  useEffect(() => {
    if (!activeDeptName) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setScenarioLoading(true);
      try {
        const res = await runBudgetScenario(role, activeDeptName, hires, exits);
        if (!cancelled) {
          setScenario(res);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to run budget scenario.";
          showToast(msg, "warning");
        }
      } finally {
        if (!cancelled) {
          setScenarioLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [role, activeDeptName, hires, exits, showToast]);

  if (loading && !budget) {
    return (
      <div className="space-y-5">
        <div className="h-14 rounded-2xl border border-line bg-surface shimmer-surface-2" />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 rounded-2xl border border-line bg-surface shimmer-surface-2"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl border border-line bg-surface shimmer-surface-2" />
      </div>
    );
  }

  if (error && !budget) {
    return (
      <div className="rounded-2xl border border-critical-border bg-critical-bg p-6 text-sm text-critical-fg shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-critical-fg" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadBudget(role)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-critical-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-critical-fg transition hover:bg-surface-2 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!budget || !selectedDept) {
    return null;
  }

  const { summary, assumptions, recommendations } = budget;

  const oneTimeScenarioCost = scenario
    ? scenario.hire.one_time + scenario.exit.one_time_exit_cost
    : 0;
  const annualRunRateChange = scenario
    ? scenario.hire.annual_run_rate_added -
      scenario.exits * selectedDept.assumed_cost_per_head
    : 0;

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const { blob, filename } = await downloadPlanPdf(
        role,
        activeDeptName,
        hires,
        exits
      );
      const url = URL.createObjectURL(blob);
      const isIosSafari =
        typeof navigator !== "undefined" &&
        /iPad|iPhone|iPod/.test(navigator.userAgent) &&
        !/CriOS|FxiOS/.test(navigator.userAgent);
      if (isIosSafari) {
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      showToast(`Downloaded ${filename}`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to download PDF.";
      showToast(msg, "warning");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Strip */}
      <Panel className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-line bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong">
            Illustrative planning assumptions
          </span>
          <span className="text-xs text-muted">
            Department-level cost planning only (no individual compensation or payroll)
          </span>
        </div>

        <button
          type="button"
          disabled={downloadingPdf}
          onClick={() => void handleDownloadPdf()}
          className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 max-lg:min-h-[44px] text-base font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-40 cursor-pointer"
        >
          {downloadingPdf ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span>{downloadingPdf ? "Generating PDF..." : "Download plan PDF"}</span>
        </button>
      </Panel>

      {/* RBAC Notice for ENG_DEPT_HEAD */}
      {role === "ENG_DEPT_HEAD" && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-brand-line bg-brand-soft px-4 py-3 text-xs font-medium text-brand-strong">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            RBAC Scope Active: Showing Engineering department cost figures only. Other departments are hidden.
          </span>
        </div>
      )}

      {/* 2. KPI Row (4 Cards) */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Run-rate, next 6 months"
          value={formatInr(summary.run_rate_6m)}
          note="Current team baseline"
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <KpiCard
          label="Planned 6-month cost"
          value={formatInr(summary.plan_6m)}
          note="Projected available + planned exits & incoming"
          icon={<Users className="h-4 w-4" />}
        />
        <KpiCard
          label="Cost to close hiring gaps"
          value={formatInr(summary.gap_close_total_6m)}
          note={`+${summary.total_hiring_gap} roles (one-time + 6m run-rate)`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          label="Fully staffed 6-month budget"
          value={formatInr(summary.fully_staffed_6m)}
          note="Planned cost + gap closure"
          icon={<Calculator className="h-4 w-4" />}
          highlight
        />
      </div>

      {/* 3. Department Budget Table */}
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Department 6-month cost breakdown
            </h2>
            <p className="text-xs text-muted">
              Select a row to model hiring or exit changes below.
            </p>
          </div>
          <span className="text-xs font-medium text-muted">
            Currency: {budget.currency}
          </span>
        </div>

        {/* Mobile Card View (< md) */}
        <div className="space-y-3 p-4 md:hidden">
          {departments.map((dept) => {
            const isSelected = dept.department === selectedDept.department;
            return (
              <button
                key={`mob-bgt-${dept.department}`}
                type="button"
                onClick={() => onSelectDept(dept.department)}
                className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  isSelected
                    ? "border-brand-line bg-brand-soft"
                    : "border-line bg-surface-2"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">{dept.department}</span>
                  <StatusBadge status={dept.overall_status} />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-[11px] text-muted">Plan 6m</div>
                    <div className="font-semibold text-ink">{formatInr(dept.plan_6m)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">Close gap ({dept.hiring_gap > 0 ? `+${dept.hiring_gap}` : "0"})</div>
                    <div className="font-semibold text-brand-strong">{formatInr(dept.gap_close_total_6m)}</div>
                  </div>
                </div>
              </button>
            );
          })}
          <div className="rounded-xl border border-line bg-surface-2 p-3.5 text-xs">
            <div className="font-bold text-ink">Total ({departments.length} {departments.length === 1 ? "dept" : "depts"})</div>
            <div className="mt-1 flex justify-between text-body">
              <span>Plan 6m: <strong>{formatInr(summary.plan_6m)}</strong></span>
              <span>Fully staffed: <strong>{formatInr(summary.fully_staffed_6m)}</strong></span>
            </div>
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-5 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Current</th>
                <th className="px-4 py-3 text-right">Hiring gap</th>
                <th className="px-4 py-3 text-right">Run-rate 6m</th>
                <th className="px-4 py-3 text-right">Plan 6m</th>
                <th className="px-4 py-3 text-right">Cost to close gap</th>
                <th className="px-5 py-3 text-right">Fully staffed 6m</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {departments.map((dept) => {
                const isSelected = dept.department === selectedDept.department;
                return (
                  <tr
                    key={dept.department}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectDept(dept.department)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectDept(dept.department);
                      }
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-brand-soft/70"
                        : "hover:bg-surface-2"
                    }`}
                  >
                    <td className="px-5 py-3.5 font-semibold text-ink">
                      {dept.department}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={dept.overall_status} />
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-body">
                      {dept.current}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-ink">
                      {dept.hiring_gap > 0 ? `+${dept.hiring_gap}` : "0"}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-body">
                      {formatInr(dept.run_rate_6m)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-body">
                      {formatInr(dept.plan_6m)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-brand-strong">
                      {formatInr(dept.gap_close_total_6m)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-ink">
                      {formatInr(dept.fully_staffed_6m)}
                    </td>
                  </tr>
                );
              })}

              {/* Total Row */}
              <tr className="border-t-2 border-line bg-surface-2 font-bold text-ink">
                <td className="px-5 py-3.5">
                  Total ({departments.length}{" "}
                  {departments.length === 1 ? "dept" : "depts"})
                </td>
                <td className="px-4 py-3.5 text-muted">—</td>
                <td className="px-4 py-3.5 text-right tabular-nums">
                  {departments.reduce((acc, d) => acc + d.current, 0)}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums">
                  +{summary.total_hiring_gap}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums">
                  {formatInr(summary.run_rate_6m)}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums">
                  {formatInr(summary.plan_6m)}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums text-brand-strong">
                  {formatInr(summary.gap_close_total_6m)}
                </td>
                <td className="px-5 py-3.5 text-right tabular-nums">
                  {formatInr(summary.fully_staffed_6m)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      {/* 4. People-Change Calculator */}
      <Panel className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-ink">
                People-change calculator — {selectedDept.department}
              </h2>
              <StatusBadge status={selectedDept.overall_status} />
            </div>
            <p className="mt-1 text-xs text-muted">
              Assumed annual cost per head:{" "}
              <strong className="text-ink">
                {formatInr(selectedDept.assumed_cost_per_head)}
              </strong>{" "}
              ({formatInr(selectedDept.monthly_cost_per_head)}/month)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHires(0);
                setExits(1);
              }}
              className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 max-lg:min-h-[44px] text-xs font-semibold text-body transition hover:border-brand-line hover:text-brand-strong cursor-pointer"
            >
              Remove 1
            </button>
            <button
              type="button"
              onClick={() => {
                setHires(2);
                setExits(0);
              }}
              className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 max-lg:min-h-[44px] text-xs font-semibold text-body transition hover:border-brand-line hover:text-brand-strong cursor-pointer"
            >
              Hire 2
            </button>
            <button
              type="button"
              onClick={() => {
                setHires(2);
                setExits(1);
              }}
              className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 max-lg:min-h-[44px] text-xs font-semibold text-body transition hover:border-brand-line hover:text-brand-strong cursor-pointer"
            >
              Replace 1 with 2
            </button>
            <button
              type="button"
              onClick={() => {
                setHires(0);
                setExits(0);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 max-lg:min-h-[44px] text-xs font-semibold text-muted transition hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Steppers */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 p-4">
            <div>
              <div className="text-xs font-semibold text-ink">Hire N</div>
              <div className="text-[11px] text-muted">
                Additions over plan (0–10)
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease hires"
                disabled={hires <= 0}
                onClick={() => setHires((v) => Math.max(0, v - 1))}
                className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:border-brand-line disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-8 text-center text-base font-bold tabular-nums text-ink">
                {hires}
              </span>
              <button
                type="button"
                aria-label="Increase hires"
                disabled={hires >= 10}
                onClick={() => setHires((v) => Math.min(10, v + 1))}
                className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:border-brand-line disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 p-4">
            <div>
              <div className="text-xs font-semibold text-ink">Remove N</div>
              <div className="text-[11px] text-muted">
                Planned exits added (0–10)
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease exits"
                disabled={exits <= 0}
                onClick={() => setExits((v) => Math.max(0, v - 1))}
                className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:border-brand-line disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-8 text-center text-base font-bold tabular-nums text-ink">
                {exits}
              </span>
              <button
                type="button"
                aria-label="Increase exits"
                disabled={exits >= 10}
                onClick={() => setExits((v) => Math.min(10, v + 1))}
                className="flex h-8 w-8 max-lg:h-11 max-lg:w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:border-brand-line disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Result Cards */}
        {scenario && (
          <div
            className={`space-y-4 transition-opacity ${
              scenarioLoading ? "opacity-60" : "opacity-100"
            }`}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  One-time cost
                </div>
                <div className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                  {formatInr(oneTimeScenarioCost)}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  Hiring ({formatInr(scenario.hire.one_time)}) + exit (
                  {formatInr(scenario.exit.one_time_exit_cost)})
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Monthly run-rate change
                </div>
                <div className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                  {formatInr(scenario.net.net_monthly_run_rate_change)}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  +{formatInr(scenario.hire.monthly_added)} added vs −
                  {formatInr(scenario.exit.monthly_saved)} saved
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  6-month net cost
                </div>
                <div className="mt-1.5 text-xl font-bold tabular-nums text-brand-strong">
                  {formatInr(scenario.net.net_six_month_cost)}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  6m hire cost − 6m net exit saving
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Annual run-rate change
                </div>
                <div className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                  {formatInr(annualRunRateChange)}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  12-month steady-state delta
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Payback months (exits)
                </div>
                <div className="mt-1.5 text-xl font-bold tabular-nums text-ink">
                  {scenario.exit.payback_months !== null
                    ? `${scenario.exit.payback_months} months`
                    : "N/A"}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  Months to recover exit one-time cost
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  New headcount vs required
                </div>
                <div className="mt-1.5 flex items-center gap-2.5">
                  <span className="text-xl font-bold tabular-nums text-ink">
                    {scenario.net.new_projected_available} /{" "}
                    {selectedDept.required}
                  </span>
                  <StatusBadge status={scenario.net.new_headcount_status} />
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  Remaining hiring gap:{" "}
                  {scenario.net.new_hiring_gap > 0
                    ? `+${scenario.net.new_hiring_gap}`
                    : "0"}
                </div>
              </div>
            </div>

            {/* Formula Ledger + Ramp-Up Note */}
            <div className="rounded-xl border border-line bg-surface-2 p-4 text-xs">
              <div className="mb-2 font-semibold text-ink">
                Scenario arithmetic ledger
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-body sm:grid-cols-2">
                <div>
                  Hire 6m cost = {formatInr(scenario.hire.one_time)} one-time +{" "}
                  {formatInr(
                    scenario.hire.monthly_added * assumptions.horizon_months
                  )}{" "}
                  ({assumptions.horizon_months}m run-rate) ={" "}
                  <strong className="text-ink">
                    {formatInr(scenario.hire.six_month_cost)}
                  </strong>
                </div>
                <div>
                  Exit 6m net saving ={" "}
                  {formatInr(
                    scenario.exit.monthly_saved * assumptions.horizon_months
                  )}{" "}
                  saved − {formatInr(scenario.exit.one_time_exit_cost)} exit
                  cost ={" "}
                  <strong className="text-ink">
                    {formatInr(scenario.exit.six_month_net_saving)}
                  </strong>
                </div>
              </div>
              <p className="mt-2.5 border-t border-line pt-2 text-[11px] font-medium text-muted">
                Ramp-up productivity gap:{" "}
                <strong className="text-ink">
                  {formatInr(scenario.hire.ramp_up_productivity_gap_value)}
                </strong>{" "}
                (not cash)
              </p>
            </div>
          </div>
        )}
      </Panel>

      {/* 5. Recommendations Panel */}
      <Panel className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-strong" />
            <h2 className="text-base font-semibold text-ink">
              Actionable recommendations
            </h2>
          </div>

          <div className="flex rounded-xl border border-line bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setRecTab("ceo")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                recTab === "ceo"
                  ? "bg-orange-600 text-white shadow-xs"
                  : "text-body hover:text-ink"
              }`}
            >
              For the CEO
            </button>
            <button
              type="button"
              onClick={() => setRecTab("hr")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                recTab === "hr"
                  ? "bg-orange-600 text-white shadow-xs"
                  : "text-body hover:text-ink"
              }`}
            >
              For HR
            </button>
          </div>
        </div>

        <ul className="mt-4 space-y-2.5">
          {(recTab === "ceo" ? recommendations.ceo : recommendations.hr).map(
            (item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-xs leading-relaxed text-body"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand-strong">
                  {idx + 1}
                </span>
                <span>{item}</span>
              </li>
            )
          )}
        </ul>
      </Panel>

      {/* 6. Collapsible Assumptions */}
      <Panel className="overflow-hidden">
        <button
          type="button"
          onClick={() => setAssumptionsOpen((v) => !v)}
          aria-expanded={assumptionsOpen}
          className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-surface-2 sm:px-6 cursor-pointer"
        >
          <div>
            <span className="text-sm font-semibold text-ink">Assumptions</span>
            <span className="ml-2 text-xs text-muted">
              {assumptions.note}
            </span>
          </div>
          {assumptionsOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
          )}
        </button>

        {assumptionsOpen && (
          <div className="space-y-4 border-t border-line px-5 py-4 text-xs sm:px-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Object.entries(assumptions.assumed_cost_per_head).map(
                ([deptName, annualCost]) => (
                  <div
                    key={deptName}
                    className="rounded-xl border border-line bg-surface-2 p-3"
                  >
                    <div className="font-semibold text-ink">{deptName}</div>
                    <div className="mt-1 font-bold tabular-nums text-brand-strong">
                      {formatInr(annualCost)}
                    </div>
                    <div className="text-[11px] text-muted">per head / yr</div>
                  </div>
                )
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="text-muted">Hiring one-time %</div>
                <div className="mt-1 font-bold text-ink">
                  {Math.round(assumptions.hiring_one_time_pct * 100)}%
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="text-muted">Exit one-time %</div>
                <div className="mt-1 font-bold text-ink">
                  {Math.round(assumptions.exit_one_time_pct * 100)}%
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="text-muted">Ramp-up duration</div>
                <div className="mt-1 font-bold text-ink">
                  {assumptions.ramp_up_months} months
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="text-muted">Ramp-up productivity loss</div>
                <div className="mt-1 font-bold text-ink">
                  {Math.round(assumptions.ramp_up_productivity_loss_pct * 100)}%
                </div>
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
