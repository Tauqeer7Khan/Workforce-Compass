import type {
  AskResponse,
  BudgetResponse,
  BudgetScenarioResponse,
  DashboardResponse,
  HealthResponse,
  ResetReviewsResponse,
  ResolveFlagResponse,
  RoleType,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      `Unable to reach Workforce Compass backend at ${API_BASE}. Ensure the FastAPI server is running.`
    );
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // Ignore JSON parse failure on error body
    }
    throw new Error(`API error (${detail}) while requesting ${path}`);
  }

  return (await response.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchDashboard(role: RoleType): Promise<DashboardResponse> {
  return requestJson<DashboardResponse>(`/api/dashboard?role=${encodeURIComponent(role)}`);
}

export function resolveReviewFlag(
  flagId: string,
  reviewerRole: string,
  note: string
): Promise<ResolveFlagResponse> {
  return requestJson<ResolveFlagResponse>(
    `/api/reviews/${encodeURIComponent(flagId)}/resolve`,
    {
      method: "POST",
      body: JSON.stringify({ reviewer_role: reviewerRole, note }),
    }
  );
}

export function resetReviews(): Promise<ResetReviewsResponse> {
  return requestJson<ResetReviewsResponse>("/api/reviews/reset", {
    method: "POST",
  });
}

export function askCompass(
  question: string,
  role: RoleType,
  useAi: boolean
): Promise<AskResponse> {
  return requestJson<AskResponse>("/api/ask", {
    method: "POST",
    body: JSON.stringify({ question, role, use_ai: useAi }),
  });
}

export function fetchBudget(role: RoleType): Promise<BudgetResponse> {
  return requestJson<BudgetResponse>(`/api/budget?role=${encodeURIComponent(role)}`);
}

export function runBudgetScenario(
  role: RoleType,
  department: string,
  hires: number,
  exits: number
): Promise<BudgetScenarioResponse> {
  return requestJson<BudgetScenarioResponse>("/api/budget/scenario", {
    method: "POST",
    body: JSON.stringify({ role, department, hires, exits }),
  });
}

export async function downloadPlanPdf(
  role: RoleType,
  department?: string,
  hires?: number,
  exits?: number
): Promise<{ blob: Blob; filename: string }> {
  const params = new URLSearchParams({ role });
  if (department) params.set("department", department);
  if (hires !== undefined) params.set("hires", String(hires));
  if (exits !== undefined) params.set("exits", String(exits));

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/report/plan.pdf?${params.toString()}`, {
      cache: "no-store",
    });
  } catch {
    throw new Error(
      `Unable to reach Workforce Compass backend at ${API_BASE}. Ensure the FastAPI server is running.`
    );
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // Ignore parse error
    }
    throw new Error(`Failed to generate PDF (${detail})`);
  }

  const disp = response.headers.get("Content-Disposition") || "";
  const match = disp.match(/filename="?([^"]+)"?/i);
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = match?.[1] || `workforce_plan_${role}_${dateStr}.pdf`;
  const blob = await response.blob();
  return { blob, filename };
}
