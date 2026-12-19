"use client";

import ModelTag from "./ModelTag";

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string | null;
  dataKey?: string | number;
  color?: string;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string | number;
  formatter?: (
    value: number | string,
    name?: string,
    dataKey?: string
  ) => string;
  modelDataKeys?: string[];
}

export default function ChartTooltip({
  active,
  payload,
  label,
  formatter,
  modelDataKeys = ["forecast", "modelAttritionRisk"],
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const visibleEntries = payload.filter((entry) => {
    if (entry.value === null || entry.value === undefined) return false;
    const key = String(entry.dataKey ?? "");
    if (
      key === "forecast" &&
      entry.payload &&
      entry.payload.actual !== null &&
      entry.payload.actual !== undefined
    ) {
      return false;
    }
    return true;
  });

  if (visibleEntries.length === 0) return null;

  const title =
    label !== undefined && label !== ""
      ? String(label)
      : String(visibleEntries[0]?.name ?? "");

  return (
    <div className="min-w-[180px] rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 shadow-floating">
      {title && (
        <div className="mb-1.5 text-[13px] font-semibold text-ink">
          {title}
        </div>
      )}
      <div className="space-y-1.5">
        {visibleEntries.map((entry, idx) => {
          const key = String(entry.dataKey ?? idx);
          const dotColor =
            entry.color ||
            (typeof entry.payload?.color === "string"
              ? entry.payload.color
              : "#EA580C");
          const rawVal = entry.value as number | string;
          const displayVal = formatter
            ? formatter(rawVal, entry.name, key)
            : String(rawVal);
          const isModel = modelDataKeys.includes(key);

          return (
            <div
              key={`${key}-${idx}`}
              className="flex items-center justify-between gap-4 text-xs"
            >
              <span className="flex items-center gap-2 text-body">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                <span>{entry.name}</span>
                {isModel && <ModelTag className="px-1.5 py-0 text-[10px]" />}
              </span>
              <span className="font-semibold tabular-nums text-ink">
                {displayVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
