"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Database,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { KpiCard, Panel, useToast } from "@/components/ui";
import type { DashboardResponse, ReviewFlag, RoleType } from "@/lib/types";

interface ReviewValidationProps {
  dashboard: DashboardResponse;
  role: RoleType;
  onResolveFlag: (flagId: string, note: string) => Promise<void>;
  onResetReviews: () => Promise<void>;
  isMutating: boolean;
}

type FilterMode = "ALL" | "OPEN" | "RESOLVED";

const FLAG_TYPE_LABELS: Record<string, string> = {
  DUPLICATE_ID: "Duplicate ID",
  MISSING_SKILL: "Missing skill",
  MISSING_PERFORMANCE: "Missing performance",
  STALE_RECORDS: "Stale records",
  LOW_CONFIDENCE_FORECAST: "Low-confidence forecast",
};

const HOW_HANDLED: Record<string, string> = {
  DUPLICATE_ID:
    "Duplicate employee_id records are quarantined before any department headcount or performance metric is calculated.",
  MISSING_SKILL:
    "Records missing primary_skill are excluded from critical-skill holder counts and flagged for HR metadata completion; no values are invented.",
  MISSING_PERFORMANCE:
    "Records missing performance_score are excluded from department averages without altering headcount totals.",
  STALE_RECORDS:
    "Records not updated within 30 days reduce data freshness telemetry and are queued for HR verification.",
  LOW_CONFIDENCE_FORECAST:
    "Departments with historical headcount variance yielding R² < 0.65 are flagged so executives rely on the approved plan rather than linear extrapolation.",
};

const SEVERITY_BADGE: Record<string, string> = {
  HIGH: "border-critical-border bg-critical-bg text-critical-fg",
  MEDIUM: "border-attention-border bg-attention-bg text-attention-fg",
  LOW: "border-line bg-surface-2 text-body",
};

function formatFlagType(flagType: string): string {
  return FLAG_TYPE_LABELS[flagType] ?? flagType;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ReviewValidation({
  dashboard,
  role,
  onResolveFlag,
  onResetReviews,
  isMutating,
}: ReviewValidationProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<FilterMode>("ALL");
  const [selectedFlagId, setSelectedFlagId] = useState<string>(
    dashboard.review_queue[0]?.id ?? ""
  );
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [highlightedAuditId, setHighlightedAuditId] = useState<string | null>(
    null
  );
  const prevAuditTopRef = useRef<string | undefined>(
    dashboard.audit_log[0]?.id
  );

  const { summary, review_queue, audit_log } = dashboard;
  const openCount = review_queue.filter((f) => f.status === "OPEN").length;
  const resolvedCount = review_queue.filter(
    (f) => f.status === "RESOLVED"
  ).length;

  const filteredFlags = useMemo(() => {
    return review_queue.filter((fl) => {
      if (filter === "OPEN") return fl.status === "OPEN";
      if (filter === "RESOLVED") return fl.status === "RESOLVED";
      return true;
    });
  }, [review_queue, filter]);

  const selectedFlag =
    filteredFlags.find((f) => f.id === selectedFlagId) ??
    filteredFlags[0] ??
    review_queue[0] ??
    null;

  useEffect(() => {
    const topId = audit_log[0]?.id;
    if (topId && topId !== prevAuditTopRef.current) {
      prevAuditTopRef.current = topId;
      const highlightTimer = setTimeout(() => setHighlightedAuditId(topId), 0);
      const clearTimer = setTimeout(() => setHighlightedAuditId(null), 2600);
      return () => {
        clearTimeout(highlightTimer);
        clearTimeout(clearTimer);
      };
    }
    prevAuditTopRef.current = topId;
  }, [audit_log]);

  const getNote = (flag: ReviewFlag) =>
    notes[flag.id] ?? "Verified by HR Reviewer — approved for executive view";

  const duplicateFlagsCount = review_queue.filter(
    (f) => f.flag_type === "DUPLICATE_ID"
  ).length;
  const missingFieldFlagsCount = review_queue.filter(
    (f) =>
      f.flag_type === "MISSING_SKILL" || f.flag_type === "MISSING_PERFORMANCE"
  ).length;
  const staleFlagsCount = review_queue.filter(
    (f) => f.flag_type === "STALE_RECORDS"
  ).length;

  const handleResolve = async (flag: ReviewFlag) => {
    await onResolveFlag(flag.id, getNote(flag));
    showToast(`Resolved ${flag.id}. Logged to audit trail.`, "success");
  };

  const handleReset = async () => {
    await onResetReviews();
    showToast("Demo review state reset.", "info");
  };

  return (
    <div className="space-y-6">
      {/* Header Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Review data-quality exceptions and low-confidence model flags. Resolving flags updates completeness tracking without altering business health status.
        </p>
        <button
          type="button"
          disabled={isMutating}
          onClick={() => void handleReset()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-body shadow-card transition hover:bg-surface-2 disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset demo state</span>
        </button>
      </div>

      {/* 1. KPI Grid (4 Cards) */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          highlight={openCount > 0}
          label="Open flags"
          value={openCount}
          icon={<ShieldCheck className="h-4 w-4" />}
          note={`${review_queue.length} total in current scope`}
        />
        <KpiCard
          label="Data completeness"
          value={`${summary.data_completeness_pct}%`}
          icon={<Database className="h-4 w-4" />}
          note="Across scoped employee records"
        />
        <KpiCard
          label="Data freshness (≤30d)"
          value={`${summary.data_freshness_pct}%`}
          icon={<Clock className="h-4 w-4" />}
          note="Updated within 30 days"
        />
        <KpiCard
          label="Resolved flags"
          value={resolvedCount}
          icon={<CheckCircle2 className="h-4 w-4" />}
          note="Verified by HR Reviewer"
        />
      </div>

      {/* 2. Split Pane (5 / 7 cols) */}
      {review_queue.length === 0 ? (
        <Panel className="flex items-start gap-3 p-6 text-sm text-body">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-healthy-fg" />
          <div>
            <p className="font-semibold text-ink">
              Zero open validation flags in Engineering.
            </p>
            <p className="mt-1 text-xs text-muted">
              Other departments&apos; review items are hidden under your current role permissions.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          {/* Left 5 Cols: Queue List */}
          <Panel className="overflow-hidden xl:col-span-5">
            <div className="space-y-3 border-b border-line p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-ink">
                  Validation Queue
                </h2>
                <span className="rounded-full border border-brand-line bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
                  {openCount} Open
                </span>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-surface-2 p-1">
                {(["ALL", "OPEN", "RESOLVED"] as FilterMode[]).map((mode) => {
                  const active = filter === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setFilter(mode)}
                      className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? "bg-surface text-ink shadow-xs"
                          : "text-body hover:text-ink"
                      }`}
                    >
                      {mode === "ALL"
                        ? `All (${review_queue.length})`
                        : mode === "OPEN"
                          ? `Open (${openCount})`
                          : `Resolved (${resolvedCount})`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="max-h-[580px] divide-y divide-line overflow-y-auto">
              {filteredFlags.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted">
                  No flags match the selected filter.
                </div>
              ) : (
                filteredFlags.map((flag) => {
                  const isSelected = selectedFlag?.id === flag.id;
                  const sevClass =
                    SEVERITY_BADGE[flag.severity] ?? SEVERITY_BADGE.LOW;
                  return (
                    <button
                      key={flag.id}
                      type="button"
                      onClick={() => {
                        setSelectedFlagId(flag.id);
                        if (typeof window !== "undefined" && window.innerWidth < 768) {
                          setTimeout(() => {
                            inspectorRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                          }, 50);
                        }
                      }}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "border-l-4 border-l-brand bg-brand-soft"
                          : "hover:bg-surface-2"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-ink">
                          {flag.id} · {flag.department}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] max-lg:text-[11px] font-bold ${
                            flag.status === "OPEN"
                              ? "border-attention-border bg-attention-bg text-attention-fg"
                              : "border-healthy-border bg-healthy-bg text-healthy-fg"
                          }`}
                        >
                          {flag.status}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-body">
                          {formatFlagType(flag.flag_type)}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] max-lg:text-[11px] font-bold uppercase ${sevClass}`}
                        >
                          {flag.severity}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-xs text-muted">
                        {flag.issue}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </Panel>

          {/* Right 7 Cols: Inspector + Data Validation Checks */}
          <div ref={inspectorRef} className="space-y-6 xl:col-span-7">
            {selectedFlag && (
              <Panel className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg border border-brand-line bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
                        {formatFlagType(selectedFlag.flag_type)}
                      </span>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold uppercase ${
                          SEVERITY_BADGE[selectedFlag.severity] ??
                          SEVERITY_BADGE.LOW
                        }`}
                      >
                        {selectedFlag.severity}
                      </span>
                      <span className="text-xs font-semibold text-muted">
                        {selectedFlag.department}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-ink">
                      {selectedFlag.id} — {selectedFlag.issue}
                    </h3>
                  </div>

                  {selectedFlag.status === "RESOLVED" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-healthy-border bg-healthy-bg px-2.5 py-1 text-xs font-semibold text-healthy-fg">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-line bg-surface-2 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                    How this is handled
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-body">
                    {HOW_HANDLED[selectedFlag.flag_type] ??
                      "Flagged records are isolated for HR review without inventing values."}
                  </p>
                </div>

                {selectedFlag.status === "OPEN" ? (
                  <div className="space-y-3 border-t border-line pt-4">
                    <label
                      htmlFor="reviewer-note"
                      className="block text-xs font-semibold text-body"
                    >
                      Reviewer note
                    </label>
                    <input
                      id="reviewer-note"
                      type="text"
                      value={getNote(selectedFlag)}
                      onChange={(e) =>
                        setNotes((prev) => ({
                          ...prev,
                          [selectedFlag.id]: e.target.value,
                        }))
                      }
                      disabled={role !== "HR_REVIEWER" || isMutating}
                      className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:text-muted"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {role !== "HR_REVIEWER" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                          <Lock className="h-3.5 w-3.5" />
                          Only the HR reviewer can resolve flags.
                        </span>
                      ) : (
                        <span className="text-xs text-muted">
                          Logged immediately to the audit trail.
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={role !== "HR_REVIEWER" || isMutating}
                        onClick={() => void handleResolve(selectedFlag)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 max-md:w-full max-md:justify-center max-lg:min-h-[44px] text-base font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {isMutating ? "Resolving..." : "Verify and resolve"}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-body">
                    <span className="font-semibold text-healthy-fg">
                      Resolved by {selectedFlag.resolved_by}
                    </span>
                    <span>·</span>
                    <span>{formatTimestamp(selectedFlag.resolved_at)}</span>
                    {selectedFlag.resolution_note && (
                      <>
                        <span>·</span>
                        <span className="text-ink">
                          {selectedFlag.resolution_note}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </Panel>
            )}

            {/* 3. Data Validation Checks Panel */}
            <Panel className="p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Data validation checks
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Computed from active review flags and scoped workforce telemetry
                  </p>
                </div>
                <span className="rounded-full border border-healthy-border bg-healthy-bg px-2.5 py-1 text-xs font-semibold text-healthy-fg">
                  {summary.data_completeness_pct}% complete
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      Duplicates quarantined
                    </span>
                    <span className="font-bold text-ink">
                      {duplicateFlagsCount}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Isolated before metric aggregation
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      Missing fields
                    </span>
                    <span className="font-bold text-ink">
                      {missingFieldFlagsCount}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Completeness: {summary.data_completeness_pct}%
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      Stale records
                    </span>
                    <span className="font-bold text-ink">
                      {staleFlagsCount}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Freshness ≤30d: {summary.data_freshness_pct}%
                  </p>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {/* 4. Audit Trail Panel */}
      <Panel className="p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <History className="h-4 w-4 text-brand-strong" />
          <h2 className="text-base font-bold text-ink">Audit trail</h2>
        </div>

        {audit_log.length === 0 ? (
          <p className="text-xs text-muted">
            No audit events recorded in your current role scope.
          </p>
        ) : (
          <div className="space-y-4">
            {audit_log.map((entry) => {
              const isNew = entry.id === highlightedAuditId;
              return (
                <div
                  key={entry.id}
                  className={`relative border-l-2 pl-4 transition-colors duration-300 ${
                    isNew
                      ? "rounded-r-xl border-l-brand bg-brand-soft py-2 pr-3"
                      : "border-l-line pb-1"
                  }`}
                >
                  <span
                    className={`absolute -left-[5px] top-2 h-2 w-2 rounded-full ${
                      isNew ? "bg-brand" : "bg-orange-600"
                    }`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-ink">
                      {entry.action}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-body">
                        {entry.actor}
                      </span>
                      <span className="text-[11px] text-muted">
                        {formatTimestamp(entry.timestamp)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-body">{entry.detail}</p>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
