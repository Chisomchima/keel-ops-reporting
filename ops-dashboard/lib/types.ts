export type LeadSourceRow = {
  lead_source: string; leads: number; deals_won: number; deals_lost: number; revenue_won: number;
  pipeline_value: number; win_rate: number | null; share_of_revenue: number | null;
};
export type SalesMetrics = {
  total_leads: number; closed_won_deals: number; closed_lost_deals: number; open_deals: number;
  open_share_of_leads?: number | null; early_results?: boolean;   // missing on runs before v2.3
  pipeline_value: number | null; revenue_won: number | null; win_rate: number | null;
  marketing_spend: number | null; cost_per_lead: number | null; marketing_spend_basis?: string;
  revenue_to_spend_ratio: number | null; pipeline_to_spend_ratio: number | null; average_deal_size_won: number | null;
  revenue_by_lead_source: LeadSourceRow[];
};
export type DeliveryMetrics = {
  active_projects: number; completed_projects: number; blocked_projects: number;
  blocked_share_of_active: number | null; overdue_active_projects: number;
  completed_with_due_date?: number; on_time_projects?: number; costed_projects?: number; total_budget?: number | null;   // missing on runs before v2.4
  on_time_completion_rate: number | null; average_delay_days: number | null; late_completed_projects: number;
  budget_variance: number | null; budget_variance_pct: number | null; over_budget_projects: number;
  delivery_load_by_team: { team: string; active: number; blocked: number; completed: number; late: number; over_budget: number }[];
  active_load_by_owner: { owner: string; active: number; blocked: number }[];
};
export type PeopleMetrics = {
  applications: number; offers_accepted: number; new_hires: number; exits: number; net_headcount_change: number;
  upcoming_starts: number; active_headcount: number; headcount_at_start: number;
  time_to_hire_days: number | null; offer_acceptance_time_days: number | null; attrition_rate: number | null;
  headcount_by_department: { department: string; active_headcount: number; headcount_at_start: number; applications: number;
    new_hires: number; exits: number | null; attrition_rate: number | null; exits_hidden?: boolean }[];
};
export type Metrics = { sales: SalesMetrics | null; delivery: DeliveryMetrics | null; people: PeopleMetrics | null };

export type TrendPoint = {
  month: string; partial: boolean; leads: number | null; deals_won: number | null; revenue_won: number | null;
  win_rate: number | null; marketing_spend: number | null; projects_completed: number | null; late_completions: number | null;
  new_hires: number | null; exits: number | null; applications: number | null;
};

export type Insights = {
  executive_summary: string;
  risks_and_anomalies: { title: string; department: string; severity: 'high' | 'medium' | 'low'; evidence: string }[];
  recommended_actions: { action: string; owner: string; priority: 'now' | 'next' | 'later'; rationale: string }[];
  data_quality_warnings: string[];
  department_insights?: { sales?: string; delivery?: string; people?: string };
};

export type SourceHealth = Record<string, { status: string; rows: number; detail?: string }>;

export type ReportRun = {
  id: string; created_at: string; period_key: string; period_label: string;
  period_start: string; period_end: string; reference_date: string;
  previous_start: string | null; previous_end: string | null;
  metrics: Metrics | null; previous_metrics: Metrics | null; insights: Insights | null; trend: TrendPoint[] | null;
  model: string | null; input_tokens: number | null; output_tokens: number | null; latency_ms: number | null;
  status: 'running' | 'completed' | 'partial' | 'failed'; status_detail: string | null; finished_at: string | null;
  insights_source: 'claude' | 'claude_fallback_model' | 'cache' | 'rule_based' | null; ai_error: string | null;
  cost_usd: number | null; requested_model: string | null; comparison_note: string | null;
  source_health: SourceHealth | null;
  grounding: { numbers_checked: number; unverified: string[]; score: number | null } | null;
  dq_summary: {
    total_issues: number; truncated?: string; notes?: string[]; metric_warnings?: string[];
    records_loaded?: Record<string, number>; records_in_period?: Record<string, number>;
    records_with_issues?: Record<string, number>; spend_mode?: string;
    column_map?: Record<string, Record<string, string | string[] | null>>;
    currency?: string | null; currency_seen?: Record<string, number>; needs_review?: ReviewItem[];   // missing on runs before v2.4
    review_open?: number; duplicates?: Record<string, DuplicateSummary>;                              // missing on runs before v2.5
  } | null;
};

/** Something the pipeline could not decide on its own: a person has to confirm it. */
export type ReviewItem = {
  department: string; topic: string; count: number | null; title: string; detail: string; what_we_did: string; question: string;
  // v2.5: answers from the dashboard. Older runs have none of these, and every item counts as open.
  key?: string; kind?: 'setting' | 'records'; status?: 'open' | 'answered'; fingerprint?: string; seen?: string[]; reopened?: string;
  answer?: { value: string; label: string; note: string | null; by: string; at: string };
};
export const isOpen = (r: ReviewItem) => r.status !== 'answered';
export const reviewKey = (r: { department: string; topic: string }) => `${r.department}|${r.topic}`;

/** An answer saved on the dashboard that the next report will use (review_answers, not withdrawn). */
export type LiveAnswer = { department: string; topic: string; answer: string; note: string | null; fingerprint: string | null; answered_by: string; answered_at: string };

export type DuplicateSummary = { rows_checked: number; exact: number; conflicting: number; rule: string };

export type DqIssue = {
  severity: string; department: string; source: string; record_id: string; field: string;
  issue_type: string; detail: string; action: string;
};

export type CleanSales = { record_id: string; lead_date: string | null; status: string | null; deal_amount: number | null;
  lead_source: string | null; marketing_spend: number | null; in_period: boolean; dq_flags: string[] };
export type CleanProject = { record_id: string; project_name: string | null; client: string | null; team: string | null; owner: string | null;
  status: string | null; start_date: string | null; due_date: string | null; completed_date: string | null; budget: number | null;
  actual_cost: number | null; in_period: boolean; dq_flags: string[] };
export type CleanPerson = { record_id: string; department: string | null; role: string | null; status: string | null;
  application_date: string | null; offer_accepted_date: string | null; start_date: string | null; exit_date: string | null;
  in_period: boolean; dq_flags: string[] };
export type CleanRecords = { sales: CleanSales[]; projects: CleanProject[]; people: CleanPerson[] };

export type RunOption = { id: string; created_at: string; period_label: string; period_key: string; status: string };
export type LatestPerPeriod = { id: string; period_key: string; period_label: string; created_at: string };
