"use client";

interface SwitchProps {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}

export function CompactSwitch({
  checked,
  onChange,
  disabled = false,
  label,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
        checked ? "bg-orange-600" : "bg-slate-300 dark:bg-zinc-600"
      } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

interface LocalAiToggleProps {
  connected: boolean;
  modelName: string;
  useAi: boolean;
  onToggle: () => void;
}

export default function LocalAiToggle({
  connected,
  modelName,
  useAi,
  onToggle,
}: LocalAiToggleProps) {
  const effectiveOn = connected && useAi;
  const statusLabel = !connected
    ? "Local AI offline, Rules mode active"
    : effectiveOn
    ? `${modelName} online, AI mode on`
    : "AI mode off, Rules mode";

  return (
    <div>
      <div
        title={statusLabel}
        className="flex h-10 max-lg:h-11 items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3"
      >
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              connected ? "bg-emerald-500" : "bg-slate-400"
            }`}
            aria-hidden="true"
          />
          <span className="text-sm font-medium text-ink">Local AI</span>
        </div>

        <CompactSwitch
          checked={effectiveOn}
          onChange={onToggle}
          disabled={!connected}
          label={statusLabel}
        />
      </div>

      {!connected && (
        <p className="mt-1.5 px-1 text-[11px] text-muted">
          Offline, Rules mode
        </p>
      )}
    </div>
  );
}
