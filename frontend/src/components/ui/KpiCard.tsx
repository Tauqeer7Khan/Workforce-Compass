"use client";

import type { ReactNode } from "react";

interface KpiCardProps {
  label: string;
  value: string | number;
  delta?: string;
  positive?: boolean;
  note?: ReactNode;
  icon: ReactNode;
  highlight?: boolean;
}

export default function KpiCard({
  label,
  value,
  delta,
  positive = true,
  note,
  icon,
  highlight = false,
}: KpiCardProps) {
  const highlightBorder = highlight
    ? "border-brand-line ring-1 ring-brand/15 bg-gradient-to-b from-surface to-brand-soft"
    : "border-line bg-surface";

  const deltaStyle = positive
    ? "text-healthy-fg bg-healthy-bg border-healthy-border"
    : "text-attention-fg bg-attention-bg border-attention-border";

  return (
    <div
      className={`rounded-2xl border ${highlightBorder} p-5 shadow-card hover:shadow-cardHover transition-all duration-200`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{label}</span>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong">
          {icon}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
        <span className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {value}
        </span>
        {delta && (
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${deltaStyle}`}
          >
            {delta}
          </span>
        )}
      </div>
      {note && <div className="mt-2.5 text-xs text-muted">{note}</div>}
    </div>
  );
}
