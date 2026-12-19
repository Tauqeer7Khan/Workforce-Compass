"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Building2,
  Calculator,
  LayoutDashboard,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from "lucide-react";
import AskCompassDrawer from "@/components/AskCompassDrawer";
import BudgetPlan from "@/components/BudgetPlan";
import CommandCentre from "@/components/CommandCentre";
import DeptIntelligence from "@/components/DeptIntelligence";
import ReviewValidation from "@/components/ReviewValidation";
import WorkforceForecast from "@/components/WorkforceForecast";
import {
  CompactSwitch,
  LocalAiToggle,
  ToastProvider,
  useToast,
} from "@/components/ui";
import {
  fetchDashboard,
  fetchHealth,
  resetReviews,
  resolveReviewFlag,
} from "@/lib/api";
import { useTheme } from "@/lib/theme";
import type { DashboardResponse, HealthResponse, RoleType } from "@/lib/types";

type ScreenTab = "command" | "department" | "forecast" | "review" | "budget";

const ROLE_OPTIONS: { value: RoleType; label: string }[] = [
  { value: "CEO", label: "CEO" },
  { value: "ENG_DEPT_HEAD", label: "Eng Head" },
  { value: "HR_REVIEWER", label: "HR Reviewer" },
];

const SCREEN_META: Record<ScreenTab, { title: string; subtitle: string }> = {
  command: {
    title: "CEO Command Centre",
    subtitle:
      "Organisational workforce health posture, critical-risk overrides & hiring outlook",
  },
  department: {
    title: "Department Intelligence",
    subtitle:
      "Four-signal diagnostic breakdown, critical skill redundancy & city distribution",
  },
  forecast: {
    title: "Workforce Forecast",
    subtitle:
      "6–12 month hiring gap formula, trend-projected headcount & model confidence",
  },
  review: {
    title: "Review & Validation",
    subtitle:
      "Human-in-the-loop data quality queue, quarantine clearance & immutable audit trail",
  },
  budget: {
    title: "Budget & Plan",
    subtitle:
      "Six-month cost outlook, people-change calculator and recommendations",
  },
};

function WorkforceCompassShell() {
  const { showToast } = useToast();
  const { theme, toggleTheme } = useTheme();

  const [role, setRole] = useState<RoleType>("CEO");
  const [activeTab, setActiveTab] = useState<ScreenTab>("command");
  const [selectedDepartment, setSelectedDepartment] = useState<string>("Engineering");
  const [useAi, setUseAi] = useState<boolean>(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [wakingUp, setWakingUp] = useState<boolean>(false);
  const [wakeAttempt, setWakeAttempt] = useState<number>(0);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const hasAppliedInitialAiDefault = useRef<boolean>(false);

  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(false);
  const [pendingQuestion, setPendingQuestion] = useState<string>("");
  const sidebarRef = useRef<HTMLElement | null>(null);
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);

  const loadData = useCallback(
    async (targetRole: RoleType, attempt = 0) => {
      setLoading(true);
      setError(null);
      try {
        const [dashRes, healthRes] = await Promise.all([
          fetchDashboard(targetRole),
          fetchHealth().catch(() => null),
        ]);
        setDashboard(dashRes);
        setWakingUp(false);
        setWakeAttempt(0);
        if (healthRes) {
          setHealth(healthRes);
          if (!hasAppliedInitialAiDefault.current) {
            hasAppliedInitialAiDefault.current = true;
            if (healthRes.ai_status !== "online") {
              setUseAi(false);
            }
          }
        }
        if (
          dashRes.departments.length > 0 &&
          !dashRes.departments.some((d) => d.department === selectedDepartment)
        ) {
          setSelectedDepartment(dashRes.departments[0].department);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to load dashboard.";
        if (attempt < 12) {
          setWakingUp(true);
          setWakeAttempt(attempt + 1);
        } else {
          setWakingUp(false);
          setError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [selectedDepartment]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData(role, 0);
    }, 0);
    return () => clearTimeout(timer);
  }, [role, loadData]);

  useEffect(() => {
    if (!wakingUp || wakeAttempt === 0 || wakeAttempt >= 12) return;
    const retryTimer = setTimeout(() => {
      void loadData(role, wakeAttempt);
    }, 5000);
    return () => clearTimeout(retryTimer);
  }, [wakingUp, wakeAttempt, role, loadData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isSmall = window.innerWidth < 1024;
    if (isSmall && (mobileSidebarOpen || aiDrawerOpen)) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [mobileSidebarOpen, aiDrawerOpen]);

  useEffect(() => {
    if (typeof window === "undefined" || !mobileSidebarOpen) return;
    if (window.innerWidth >= 1024) return;
    const sidebar = sidebarRef.current;
    const focusTimer = setTimeout(() => {
      if (!sidebar) return;
      const focusables = sidebar.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) focusables[0].focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobileSidebarOpen(false);
        hamburgerRef.current?.focus();
        return;
      }
      if (e.key === "Tab" && sidebar) {
        const focusables = Array.from(
          sidebar.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileSidebarOpen]);

  const handleSelectDepartment = (deptName: string) => {
    setSelectedDepartment(deptName);
    setActiveTab("department");
  };

  const handleAskQuestion = (question: string) => {
    setPendingQuestion(question);
    setAiDrawerOpen(true);
  };

  const handleResolveFlag = async (flagId: string, note: string) => {
    setIsMutating(true);
    setError(null);
    try {
      await resolveReviewFlag(flagId, role, note);
      await loadData(role);
      showToast(`Verified and resolved ${flagId}.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to resolve flag.";
      setError(msg);
      showToast(msg, "warning");
    } finally {
      setIsMutating(false);
    }
  };

  const handleResetReviews = async () => {
    setIsMutating(true);
    setError(null);
    try {
      await resetReviews();
      await loadData(role);
      showToast("Review queue and audit trail reset.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset reviews.");
    } finally {
      setIsMutating(false);
    }
  };

  const openFlagsCount = dashboard?.summary.open_review_flags ?? 0;
  const ollamaOnline = health?.ai_status === "online";
  const modelName = health?.configured_model ?? "qwen3.5:4b";
  const screenMeta = SCREEN_META[activeTab];
  const themeToggleLabel =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  const navItems: {
    id: ScreenTab;
    label: string;
    Icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: "command", label: "CEO Command Centre", Icon: LayoutDashboard },
    { id: "department", label: "Department Intelligence", Icon: Building2 },
    { id: "forecast", label: "Workforce Forecast", Icon: TrendingUp },
    {
      id: "review",
      label: "Review & Validation",
      Icon: ShieldCheck,
      badge: openFlagsCount,
    },
    { id: "budget", label: "Budget & Plan", Icon: Calculator },
  ];

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-overlay backdrop-blur-[2px] transition-opacity duration-200 lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* Fixed 272px Left Executive Sidebar */}
      <aside
        id="mobile-sidebar"
        ref={sidebarRef}
        className={`fixed inset-y-0 left-0 z-50 flex h-screen max-lg:h-dvh w-[272px] max-w-[272px] max-lg:w-[min(272px,85vw)] flex-col justify-between border-r border-line bg-surface transition-transform duration-200 ease-out lg:translate-x-0 ${
          mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-1 flex-col overflow-y-auto">
          {/* Typographic Brand Wordmark (No Logo) */}
          <div className="flex items-start justify-between border-b border-line px-6 pt-6 pb-5">
            <div>
              <div className="text-[19px] font-bold leading-none tracking-tight text-ink">
                Workforce Compass
              </div>
              <div className="mt-1.5 text-xs font-semibold tracking-wide text-brand-strong">
                Executive Workforce Intelligence
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileSidebarOpen(false);
                hamburgerRef.current?.focus();
              }}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 max-lg:min-h-[44px] max-lg:min-w-[44px] max-lg:flex max-lg:items-center max-lg:justify-center text-muted transition-colors hover:bg-surface-2 hover:text-ink lg:hidden cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Primary Navigation Links */}
          <nav className="space-y-1.5 px-3.5 py-5" aria-label="Executive workspaces">
            <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Executive workspaces
            </div>
            {navItems.map((item) => {
              const Icon = item.Icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex min-h-[42px] max-lg:min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm leading-tight transition-all duration-150 cursor-pointer ${
                    active
                      ? "bg-orange-600 font-semibold text-white shadow-sm shadow-orange-600/20"
                      : "font-medium text-body hover:bg-surface-2 hover:text-ink"
                  }`}
                >
                  <span className="flex items-center gap-3 text-left leading-tight">
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="text-left leading-tight">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-canvas shadow-sm">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Local AI Toggle */}
          <div className="px-4">
            <LocalAiToggle
              connected={ollamaOnline}
              modelName={modelName}
              useAi={useAi}
              onToggle={() => setUseAi((prev) => !prev)}
            />
          </div>
        </div>

        {/* Sidebar Footer: Compact Dark Mode Row + 3-Option RBAC Role Switcher */}
        <div className="shrink-0 space-y-2.5 border-t border-line p-4 max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex h-10 max-lg:h-11 items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3">
            <span className="flex items-center gap-2 text-sm font-medium text-ink">
              <Moon className="h-4 w-4 text-muted" />
              <span>Dark mode</span>
            </span>
            <CompactSwitch
              checked={theme === "dark"}
              onChange={toggleTheme}
              label={themeToggleLabel}
            />
          </div>

          <div className="rounded-xl border border-line bg-surface-2 p-2.5">
            <div className="mb-2 text-[10px] max-lg:text-[11px] font-semibold uppercase tracking-wider text-muted">
              RBAC Access Scope
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-line p-0.5">
              {ROLE_OPTIONS.map((opt) => {
                const active = role === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRole(opt.value)}
                    className={`rounded-md px-1.5 py-1.5 max-lg:min-h-[44px] text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? "bg-surface text-brand-strong ring-1 ring-brand-line shadow-xs"
                        : "text-body hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 line-clamp-2 text-[11px] font-medium leading-snug text-muted">
              {dashboard?.role_scope ?? "Loading scope..."}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Workspace Wrapper */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[272px]">
        {/* Sticky 72px Executive Header */}
        <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md max-lg:pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-4 max-sm:gap-2 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3 max-sm:gap-2">
              <button
                ref={hamburgerRef}
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open navigation"
                aria-expanded={mobileSidebarOpen}
                aria-controls="mobile-sidebar"
                className="rounded-xl border border-line p-2 max-lg:min-h-[44px] max-lg:min-w-[44px] max-lg:flex max-lg:items-center max-lg:justify-center text-body transition-colors hover:bg-surface-2 lg:hidden cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-lg max-sm:text-base font-bold tracking-tight text-ink sm:text-xl">
                    {activeTab === "command" && role !== "CEO"
                      ? "Command Centre"
                      : screenMeta.title}
                  </h1>
                  <span className="lg:hidden shrink-0 rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-brand-strong">
                    {ROLE_OPTIONS.find((r) => r.value === role)?.label}
                  </span>
                </div>
                <p className="hidden truncate text-xs text-muted sm:block">
                  {screenMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {/* Mobile Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={themeToggleLabel}
                className="rounded-xl border border-line bg-surface p-2 max-lg:min-h-[44px] max-lg:min-w-[44px] max-lg:flex max-lg:items-center max-lg:justify-center text-body transition hover:border-brand-line hover:text-ink lg:hidden cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-brand-strong" />
                ) : (
                  <Moon className="h-4 w-4 text-brand-strong" />
                )}
              </button>

              {/* Bell Button -> Screen 4 */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab("review");
                  showToast(
                    `${openFlagsCount} open validation flag(s) in Review & Validation.`,
                    "info"
                  );
                }}
                title="Open Review & Validation Queue"
                aria-label={`Review queue (${openFlagsCount} open flags)`}
                className="relative inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 max-lg:min-h-[44px] text-xs font-semibold text-body transition-all hover:border-brand-line hover:text-ink cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span>{openFlagsCount}</span>
                {openFlagsCount > 0 && (
                  <span className="h-2 w-2 rounded-full bg-brand" />
                )}
              </button>

              {/* Primary Orange CTA */}
              <button
                type="button"
                onClick={() => {
                  setPendingQuestion("");
                  setAiDrawerOpen(true);
                }}
                aria-label="Ask Workforce Compass"
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 max-sm:min-h-[44px] max-sm:min-w-[44px] max-sm:justify-center max-sm:px-0 py-2 text-base font-semibold text-white shadow-sm shadow-orange-600/20 transition-all hover:bg-orange-700 active:scale-[0.99] cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span className="hidden sm:inline">Ask Workforce Compass</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Screen Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {loading && !dashboard && !wakingUp && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
              <div className="flex items-center gap-2 text-sm font-medium text-muted">
                <RefreshCw className="h-4 w-4 animate-spin text-brand-strong" />
                <span>Loading executive workforce intelligence...</span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-24 rounded-xl border border-line shimmer-surface-2"
                  />
                ))}
              </div>
            </div>
          )}

          {wakingUp && !dashboard && (
            <div className="rounded-2xl border border-brand-line bg-brand-soft p-6 text-sm text-brand-strong shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
                  <div>
                    <div className="font-semibold">
                      Waking up the server, this can take up to a minute
                    </div>
                    <div className="mt-0.5 text-xs text-body">
                      Retrying automatically every 5s (attempt {wakeAttempt} of 12)...
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadData(role, wakeAttempt)}
                  className="rounded-xl border border-brand-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-brand-strong transition hover:bg-surface-2 cursor-pointer"
                >
                  Retry now
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-critical-border bg-critical-bg p-5 text-sm text-critical-fg shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-critical-fg" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadData(role, 0)}
                  className="rounded-xl border border-critical-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-critical-fg transition hover:bg-surface-2 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {dashboard && activeTab === "command" && (
            <CommandCentre
              dashboard={dashboard}
              onSelectDepartment={handleSelectDepartment}
              onOpenReviewQueue={() => setActiveTab("review")}
              onAskQuestion={handleAskQuestion}
            />
          )}

          {dashboard && activeTab === "department" && (
            <DeptIntelligence
              departments={dashboard.departments}
              selectedDeptName={selectedDepartment}
              onSelectDept={setSelectedDepartment}
              onOpenAsk={handleAskQuestion}
              onGoToForecast={() => setActiveTab("forecast")}
              onGoToReview={() => setActiveTab("review")}
            />
          )}

          {dashboard && activeTab === "forecast" && (
            <WorkforceForecast
              departments={dashboard.departments}
              selectedDeptName={selectedDepartment}
              onSelectDept={setSelectedDepartment}
              onOpenAsk={handleAskQuestion}
              onGoToReview={() => setActiveTab("review")}
            />
          )}

          {dashboard && activeTab === "review" && (
            <ReviewValidation
              dashboard={dashboard}
              role={role}
              onResolveFlag={handleResolveFlag}
              onResetReviews={handleResetReviews}
              isMutating={isMutating}
            />
          )}

          {dashboard && activeTab === "budget" && (
            <BudgetPlan
              role={role}
              selectedDeptName={selectedDepartment}
              onSelectDept={setSelectedDepartment}
            />
          )}
        </main>

        {/* Slim Exploratory Disclosure Footer */}
        <footer className="border-t border-line bg-surface/80 py-3 max-lg:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 px-4 text-[11px] max-sm:text-center text-muted sm:flex-row sm:px-6 lg:px-8">
            <span>
              {dashboard?.disclaimer ??
                "Illustrative synthetic data. Exploratory prototype — not a live Empulz capability."}
            </span>
            <span>
              Local AI Only (Ollama) · Strictly Department-Level Analytics
            </span>
          </div>
        </footer>
      </div>

      {/* Embedded Executive AI Assistant Drawer */}
      <AskCompassDrawer
        isOpen={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        role={role}
        deptCount={dashboard?.departments.length ?? 0}
        useAi={useAi}
        onToggleUseAi={() => setUseAi((prev) => !prev)}
        ollamaHealth={health}
        initialQuestion={pendingQuestion}
        onClearInitialQuestion={() => setPendingQuestion("")}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <ToastProvider>
      <WorkforceCompassShell />
    </ToastProvider>
  );
}
