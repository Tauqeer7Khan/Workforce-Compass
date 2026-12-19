import type { HealthStatus } from "./types";

/**
 * Mirrors the deterministic headcount signal rule in backend/engine.py
 * (evaluate_department_health):
 *   - hiring_gap / required >= 0.06 -> RED (Critical-Risk Override)
 *   - hiring_gap > 0                -> AMBER (Attention)
 *   - hiring_gap === 0              -> GREEN (Healthy)
 */
export const HEADCOUNT_CRITICAL_GAP_RATIO = 0.06;

export function getHeadcountStatus(
  hiringGap: number,
  requiredHeadcount: number
): HealthStatus {
  const denom = Math.max(requiredHeadcount, 1);
  if (hiringGap / denom >= HEADCOUNT_CRITICAL_GAP_RATIO) return "RED";
  if (hiringGap > 0) return "AMBER";
  return "GREEN";
}
