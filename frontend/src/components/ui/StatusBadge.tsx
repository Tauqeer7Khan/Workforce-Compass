"use client";

import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { HealthStatus } from "@/lib/types";

interface StatusBadgeProps {
  status: HealthStatus;
  variant?: "pill" | "cell";
  className?: string;
}

const STATUS_CONFIG: Record<
  HealthStatus,
  {
    word: string;
    tokenClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  GREEN: {
    word: "Healthy",
    tokenClass: "bg-healthy-bg text-healthy-fg border-healthy-border",
    Icon: CheckCircle2,
  },
  AMBER: {
    word: "Attention",
    tokenClass: "bg-attention-bg text-attention-fg border-attention-border",
    Icon: AlertCircle,
  },
  RED: {
    word: "Critical",
    tokenClass: "bg-critical-bg text-critical-fg border-critical-border",
    Icon: AlertTriangle,
  },
};

export function StatusBadge({
  status,
  variant = "pill",
  className = "",
}: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.Icon;

  if (variant === "cell") {
    return (
      <span
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${cfg.tokenClass} ${className}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{cfg.word}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.tokenClass} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.word}</span>
    </span>
  );
}

export default StatusBadge;
