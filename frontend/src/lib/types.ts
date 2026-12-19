export type HealthStatus = "GREEN" | "AMBER" | "RED";

export type DataConfidence = "HIGH" | "MEDIUM" | "LOW";

export type RoleType = "CEO" | "ENG_DEPT_HEAD" | "HR_REVIEWER";

export interface HealthResponse {
  status: string;
  ollama_connected: boolean;
  configured_model: string;
  model_available: boolean;
  ai_enabled: boolean;
  ai_status: "online" | "offline" | "disabled";
  message: string;
}

export interface ReviewFlag {
  id: string;
  department: string;
  flag_type: string;
  severity: "HIGH" | "MEDIUM" | "LOW" | string;
  issue: string;
  status: "OPEN" | "RESOLVED";
  resolved_at?: string;
  resolved_by?: string;
  resolution_note?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  department?: string;
  action: string;
  detail: string;
}

export interface MlSeriesPoint {
  month_label: string;
  actual: number | null;
  forecast: number | null;
}

export interface MlForecast {
  trend_projected_headcount: number;
  r2_confidence: number;
  low_confidence: boolean;
  dept_attrition_risk_pct: number;
  attrition_model_note?: string;
  series: MlSeriesPoint[];
}

export interface DepartmentMetrics {
  required: number;
  current: number;
  expected_exits: number;
  confirmed_incoming: number;
  approved_transfers: number;
  projected_available: number;
  hiring_gap: number;
  hiring_gap_pct: number;
  avg_performance: number;
  avg_tenure_months: number;
  critical_skill_holders: Record<string, number>;
}

export interface DepartmentSignals {
  performance: HealthStatus;
  skills: HealthStatus;
  attrition: HealthStatus;
  headcount: HealthStatus;
}

export interface DepartmentData {
  department: string;
  health_status: HealthStatus;
  overall_status: HealthStatus;
  overall_status_rule: string;
  last_quarter_status: HealthStatus;
  override_triggered: boolean;
  data_confidence: DataConfidence;
  signals: DepartmentSignals;
  metrics: DepartmentMetrics;
  ml_forecast: MlForecast;
  reasons: string[];
  city_breakdown: Record<string, number>;
  data_quality_flags: ReviewFlag[];
}

export interface DashboardSummary {
  total_employees: number;
  healthy_dept_pct: number;
  green_count: number;
  amber_count: number;
  red_count: number;
  total_projected_hires: number;
  data_completeness_pct: number;
  data_freshness_pct: number;
  open_review_flags: number;
}

export interface DashboardResponse {
  disclaimer: string;
  overall_status_rule: string;
  role: RoleType;
  role_scope: string;
  summary: DashboardSummary;
  departments: DepartmentData[];
  review_queue: ReviewFlag[];
  audit_log: AuditLogEntry[];
}

export interface ResolveFlagResponse {
  flag: ReviewFlag;
  open_review_flags: number;
  audit_log: AuditLogEntry[];
}

export interface ResetReviewsResponse {
  status: string;
  open_review_flags: number;
  audit_log: AuditLogEntry[];
}

export interface AskResponse {
  mode: string;
  engine_used: string;
  fallback_triggered: boolean;
  latency_ms: number;
  answer: string;
  citations: string[];
  ai_note?: string | null;
}

export interface BudgetDepartment {
  department: string;
  overall_status: HealthStatus;
  assumed_cost_per_head: number;
  monthly_cost_per_head: number;
  current: number;
  required: number;
  projected_available: number;
  hiring_gap: number;
  run_rate_6m: number;
  plan_6m: number;
  gap_close_one_time: number;
  gap_close_run_6m: number;
  gap_close_total_6m: number;
  fully_staffed_6m: number;
}

export interface BudgetSummary {
  total_hiring_gap: number;
  run_rate_6m: number;
  plan_6m: number;
  gap_close_one_time: number;
  gap_close_run_6m: number;
  gap_close_total_6m: number;
  fully_staffed_6m: number;
}

export interface BudgetAssumptions {
  note: string;
  assumed_cost_per_head: Record<string, number>;
  hiring_one_time_pct: number;
  exit_one_time_pct: number;
  ramp_up_months: number;
  ramp_up_productivity_loss_pct: number;
  horizon_months: number;
}

export interface BudgetRecommendations {
  ceo: string[];
  hr: string[];
}

export interface BudgetResponse {
  disclaimer: string;
  role: RoleType;
  role_scope: string;
  currency: string;
  assumptions: BudgetAssumptions;
  summary: BudgetSummary;
  departments: BudgetDepartment[];
  recommendations: BudgetRecommendations;
}

export interface BudgetScenarioResponse {
  department: string;
  currency: string;
  hires: number;
  exits: number;
  hire: {
    one_time: number;
    monthly_added: number;
    six_month_cost: number;
    annual_run_rate_added: number;
    ramp_up_productivity_gap_value: number;
    ramp_up_note: string;
  };
  exit: {
    monthly_saved: number;
    one_time_exit_cost: number;
    six_month_net_saving: number;
    payback_months: number | null;
  };
  net: {
    net_monthly_run_rate_change: number;
    net_six_month_cost: number;
    new_projected_available: number;
    new_hiring_gap: number;
    new_headcount_status: HealthStatus;
  };
}
