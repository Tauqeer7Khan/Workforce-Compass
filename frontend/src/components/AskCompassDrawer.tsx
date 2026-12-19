"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Send,
  Sparkles,
} from "lucide-react";
import { LocalAiToggle, SlideOver } from "@/components/ui";
import { askCompass } from "@/lib/api";
import type { AskResponse, HealthResponse, RoleType } from "@/lib/types";

interface AskCompassDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  role: RoleType;
  deptCount: number;
  useAi: boolean;
  onToggleUseAi: () => void;
  ollamaHealth: HealthResponse | null;
  initialQuestion: string;
  onClearInitialQuestion: () => void;
}

interface InsightTurn {
  id: string;
  question: string;
  role: RoleType;
  response?: AskResponse;
  error?: string;
}

function getRoleScopeLabel(role: RoleType, deptCount: number): string {
  const unit = deptCount === 1 ? "Dept" : "Depts";
  if (role === "ENG_DEPT_HEAD") return `Scope: Eng Dept Head (${deptCount} ${unit})`;
  if (role === "HR_REVIEWER") return `Scope: HR Reviewer (${deptCount} ${unit})`;
  return `Scope: CEO (${deptCount} ${unit})`;
}

const BASE_PROMPTS = [
  { label: "Why is Engineering marked red?", query: "Why is Engineering marked red?" },
  {
    label: "Which department needs hiring first?",
    query: "Which department needs hiring first?",
  },
  {
    label: "What changed compared with last quarter?",
    query: "What changed compared with last quarter?",
  },
];

export default function AskCompassDrawer({
  isOpen,
  onClose,
  role,
  deptCount,
  useAi,
  onToggleUseAi,
  ollamaHealth,
  initialQuestion,
  onClearInitialQuestion,
}: AskCompassDrawerProps) {
  const [turns, setTurns] = useState<InsightTurn[]>([]);
  const [input, setInput] = useState<string>("");
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const submitQuestion = useCallback(
    async (questionText: string) => {
      const trimmed = questionText.trim();
      if (!trimmed || isAsking) return;

      const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setTurns((prev) => [...prev, { id: turnId, question: trimmed, role }]);
      setIsAsking(true);

      try {
        const res = await askCompass(trimmed, role, useAi);
        setTurns((prev) =>
          prev.map((t) => (t.id === turnId ? { ...t, response: res } : t))
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to reach assistant.";
        setTurns((prev) =>
          prev.map((t) => (t.id === turnId ? { ...t, error: msg } : t))
        );
      } finally {
        setIsAsking(false);
      }
    },
    [isAsking, role, useAi]
  );

  useEffect(() => {
    if (isOpen && initialQuestion.trim()) {
      const q = initialQuestion;
      const timer = setTimeout(() => {
        onClearInitialQuestion();
        void submitQuestion(q);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isOpen, initialQuestion, onClearInitialQuestion, submitQuestion]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isAsking]);

  const modelName = ollamaHealth?.configured_model ?? "qwen3.5:4b";

  return (
    <SlideOver
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      tag="Grounded on verified metrics"
      title="Ask Workforce Compass"
      headerExtra={
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-body">
            <Lock className="h-3 w-3 text-muted" />
            {getRoleScopeLabel(role, deptCount)}
          </span>

          <LocalAiToggle
            connected={ollamaHealth?.ai_status === "online"}
            modelName={modelName}
            useAi={useAi}
            onToggle={onToggleUseAi}
          />
        </div>
      }
      footer={
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = input;
            setInput("");
            void submitQuestion(q);
          }}
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isAsking}
              placeholder="Ask about department health, hiring gaps, or last quarter..."
              className="flex-1 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isAsking || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 max-lg:min-h-[44px] text-base font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-muted">
            AI explains verified figures only and never predicts individual employee exits.
          </p>
        </form>
      }
    >
      <div className="space-y-5">
        {ollamaHealth && ollamaHealth.ai_status !== "online" && (
          <div className="rounded-xl border border-attention-border bg-attention-bg px-3 py-2 text-[11px] font-medium text-attention-fg">
            Local AI runs on the presenter&apos;s machine. This hosted demo uses Rules mode with the same figures and citations.
          </div>
        )}

        {/* Executive Quick Prompts */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Executive Quick Prompts
          </p>
          <div className="flex flex-wrap gap-1.5">
            {BASE_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={isAsking}
                onClick={() => void submitQuestion(p.query)}
                className="rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 max-lg:min-h-[44px] text-xs font-medium text-body transition hover:border-brand-line hover:bg-brand-soft hover:text-brand-strong disabled:opacity-50 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
            {role === "ENG_DEPT_HEAD" && (
              <button
                type="button"
                disabled={isAsking}
                onClick={() => void submitQuestion("How is Sales performing?")}
                className="rounded-xl border border-critical-border bg-critical-bg px-2.5 py-1.5 max-lg:min-h-[44px] text-xs font-medium text-critical-fg transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                How is Sales performing? (Test RBAC)
              </button>
            )}
          </div>
        </div>

        {/* Conversation / Insight Stream */}
        <div className="space-y-4">
          {turns.length === 0 && !isAsking && (
            <div className="rounded-xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-muted">
              Select a quick prompt above or ask a question below. Every response is grounded on aggregated department data with explicit rule &amp; formula citations.
            </div>
          )}

          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2.5">
              {/* User Question */}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl bg-orange-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs">
                  {turn.question}
                </div>
              </div>

              {/* Error State */}
              {turn.error && (
                <div className="rounded-xl border border-critical-border bg-critical-bg p-3.5 text-xs text-critical-fg">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="h-4 w-4 text-critical-fg" />
                    <span>Request Failed</span>
                  </div>
                  <p className="mt-1">{turn.error}</p>
                </div>
              )}

              {/* Assistant Response Card */}
              {turn.response && (
                <div className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4 shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        turn.response.engine_used === "deterministic-rules"
                          ? "border-attention-border bg-attention-bg text-attention-fg"
                          : "border-brand-line bg-brand-soft text-brand-strong"
                      }`}
                    >
                      {turn.response.mode} ·{" "}
                      {turn.response.latency_ms >= 1000
                        ? `${(turn.response.latency_ms / 1000).toFixed(1)}s`
                        : `${turn.response.latency_ms}ms`}
                    </span>
                  </div>

                  {turn.response.fallback_triggered && (
                    <div className="rounded-lg border border-attention-border bg-attention-bg px-2.5 py-1.5 text-[11px] font-medium text-attention-fg">
                      Ollama unavailable — automatically served via Non-AI fallback.
                    </div>
                  )}

                  <p className="text-sm leading-relaxed text-ink">
                    {turn.response.answer}
                  </p>

                  {turn.response.citations.length > 0 && (
                    <div className="border-t border-line pt-2.5">
                      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Verified evidence
                      </div>
                      <ul className="space-y-1.5">
                        {turn.response.citations.map((cit, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-body"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-healthy-fg" />
                            <span>{cit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {isAsking && (
            <div className="space-y-2 rounded-2xl border border-line bg-surface-2 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-brand-strong">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                <span>Analyzing verified metrics…</span>
              </div>
              <div className="h-3 w-4/5 rounded shimmer-surface-2" />
              <div className="h-3 w-3/5 rounded shimmer-surface-2" />
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>
    </SlideOver>
  );
}
