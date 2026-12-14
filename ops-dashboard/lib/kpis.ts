// One place that says how every KPI is labelled, formatted and judged.
// The values themselves always come from the stored run: nothing here calculates a metric.
import { fmt, type Formatter, type Polarity } from './format';
import type { DeliveryMetrics, PeopleMetrics, SalesMetrics, TrendPoint } from './types';

export type Dept = 'sales' | 'delivery' | 'people';
type MetricsOf = { sales: SalesMetrics; delivery: DeliveryMetrics; people: PeopleMetrics };

export type KpiDef<D extends Dept = Dept> = {
  key: keyof MetricsOf[D] & string;
  label: string;
  f: Formatter;
  kind?: 'rate' | 'count';
  polarity: Polarity;
  hint?: string;
  trend?: keyof TrendPoint;     // monthly series for a sparkline, when one exists
  headline?: boolean;           // shown in the headline strip rather than the department section
};

export const DEPT_META: Record<Dept, {
  title: string; eyebrow: string; source: string; sourceKey: 'sales' | 'projects' | 'people';
  /** How the pipeline names this department on risks and data quality issues. */
  label: string;
  /** Recommended actions carry an owner, not a department: these words tie an action to this department. */
  actionWords: RegExp;
}> = {
  sales:    { title: 'Sales', eyebrow: 'Revenue & pipeline', source: 'Google Sheets', sourceKey: 'sales', label: 'Sales',
    actionWords: /\b(sales|marketing|revenue|pipeline|leads?|deals?|win rate|campaign)\b/i },
  delivery: { title: 'Project Delivery', eyebrow: 'Execution & budget', source: 'Airtable', sourceKey: 'projects', label: 'Project Delivery',
    actionWords: /\b(delivery|projects?|pmo|blocked|overdue|budget|team leads?)\b/i },
  people:   { title: 'People Operations', eyebrow: 'Hiring & retention', source: 'People API', sourceKey: 'people', label: 'People Ops',
    actionWords: /\b(people|hr|talent|recruit\w*|hiring|hires?|attrition|headcount|retention|onboarding)\b/i },
};

export const SALES_KPIS: KpiDef<'sales'>[] = [
  { key: 'revenue_won', label: 'Revenue won', f: fmt.money, polarity: 'up', trend: 'revenue_won', headline: true },
  { key: 'win_rate', label: 'Win rate', f: fmt.pct, kind: 'rate', polarity: 'up', trend: 'win_rate', headline: true, hint: 'Closed won ÷ (closed won + closed lost)' },
  { key: 'pipeline_value', label: 'Pipeline value', f: fmt.money, polarity: 'up', headline: true, hint: 'Open deals: Qualified + Proposal Sent' },
  { key: 'total_leads', label: 'Total leads', f: fmt.num, polarity: 'up', trend: 'leads' },
  { key: 'closed_won_deals', label: 'Closed won', f: fmt.num, polarity: 'up', trend: 'deals_won' },
  { key: 'closed_lost_deals', label: 'Closed lost', f: fmt.num, polarity: 'down' },
  { key: 'marketing_spend', label: 'Marketing spend', f: fmt.money, polarity: 'none', trend: 'marketing_spend' },
  { key: 'cost_per_lead', label: 'Cost per lead', f: fmt.money, polarity: 'down' },
  { key: 'revenue_to_spend_ratio', label: 'Revenue ÷ spend', f: fmt.ratio, polarity: 'up' },
  { key: 'average_deal_size_won', label: 'Average deal size', f: fmt.money, polarity: 'up', hint: 'Revenue won ÷ deals won' },
];

export const DELIVERY_KPIS: KpiDef<'delivery'>[] = [
  { key: 'on_time_completion_rate', label: 'On-time completion', f: fmt.pct, kind: 'rate', polarity: 'up', headline: true, hint: 'Of completed projects that have a due date' },
  { key: 'active_projects', label: 'Active projects', f: fmt.num, polarity: 'none', headline: true, hint: 'In progress or blocked, not completed' },
  { key: 'budget_variance', label: 'Budget variance', f: fmt.signedMoney, polarity: 'down', headline: true, hint: 'Actual − budget, completed projects with both values' },
  { key: 'blocked_projects', label: 'Blocked projects', f: fmt.num, polarity: 'down' },
  { key: 'completed_projects', label: 'Completed projects', f: fmt.num, polarity: 'up', trend: 'projects_completed' },
  { key: 'average_delay_days', label: 'Average delay', f: fmt.days, polarity: 'down', hint: 'Late completed projects only' },
  { key: 'over_budget_projects', label: 'Over-budget projects', f: fmt.num, polarity: 'down' },
  { key: 'overdue_active_projects', label: 'Active past due date', f: fmt.num, polarity: 'down' },
];

export const PEOPLE_KPIS: KpiDef<'people'>[] = [
  { key: 'active_headcount', label: 'Active headcount', f: fmt.num, polarity: 'none', headline: true, hint: 'Employed at the end of the period' },
  { key: 'attrition_rate', label: 'Attrition rate', f: fmt.pct, kind: 'rate', polarity: 'down', headline: true, hint: 'Exits ÷ headcount at the start of the period' },
  { key: 'new_hires', label: 'New hires', f: fmt.num, polarity: 'up', trend: 'new_hires', headline: true },
  { key: 'applications', label: 'Applications', f: fmt.num, polarity: 'up', trend: 'applications' },
  { key: 'offers_accepted', label: 'Offers accepted', f: fmt.num, polarity: 'up' },
  { key: 'exits', label: 'Exits', f: fmt.num, polarity: 'down', trend: 'exits' },
  { key: 'time_to_hire_days', label: 'Time to hire', f: fmt.days, polarity: 'down', hint: 'Application → start, hires in the period' },
  { key: 'offer_acceptance_time_days', label: 'Offer acceptance time', f: fmt.days, polarity: 'down', hint: 'Application → offer accepted' },
  { key: 'net_headcount_change', label: 'Net headcount change', f: fmt.signed, polarity: 'none' },
  { key: 'upcoming_starts', label: 'Accepted, starting later', f: fmt.num, polarity: 'none', hint: 'Offer accepted, start date after the period' },
];

export const KPIS = { sales: SALES_KPIS, delivery: DELIVERY_KPIS, people: PEOPLE_KPIS } as unknown as Record<Dept, KpiDef[]>;

/** Read a KPI value safely from a department's metrics object. */
export const valueOf = (m: object | null | undefined, key: string): number | null | undefined =>
  m == null ? undefined : ((m as Record<string, unknown>)[key] as number | null | undefined);
