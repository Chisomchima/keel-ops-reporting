// One place that says how every KPI is labelled, formatted, judged and explained.
// The values themselves always come from the stored run: nothing here calculates a metric.
// `sum` only shows the arithmetic behind a stored figure, using other stored figures of the same run.
import { fmt, type Formatter, type Polarity } from './format';
import type { DeliveryMetrics, PeopleMetrics, SalesMetrics } from './types';

export type Dept = 'sales' | 'delivery' | 'people';
type MetricsOf = { sales: SalesMetrics; delivery: DeliveryMetrics; people: PeopleMetrics };

export type KpiDef<D extends Dept = Dept> = {
  key: keyof MetricsOf[D] & string;
  label: string;
  f: Formatter;
  kind?: 'rate' | 'count';
  polarity: Polarity;
  /** What the number means, in one plain sentence. */
  what: string;
  /** How it is worked out, in words. */
  how: string;
  /** The same sum with this run's numbers, when the parts are stored. */
  sum?: (m: MetricsOf[D]) => string | null;
  /** Why the direction of change counts as better or worse (or why it doesn't). */
  why?: string;
  headline?: boolean;           // one of the three big numbers on the department page
};

export const DEPT_META: Record<Dept, {
  title: string; eyebrow: string; source: string; sourceKey: 'sales' | 'projects' | 'people';
  /** How the pipeline names this department on risks and data quality issues. */
  label: string;
  /** Recommended actions carry an owner, not a department: these words tie an action to this department. */
  actionWords: RegExp;
  /** The question the department page answers. */
  question: string;
}> = {
  sales:    { title: 'Sales', eyebrow: 'Revenue and deals', source: 'Google Sheets', sourceKey: 'sales', label: 'Sales',
    question: 'Are we winning deals, and is marketing money turning into revenue?',
    actionWords: /\b(sales|marketing|revenue|pipeline|leads?|deals?|win rate|campaign)\b/i },
  delivery: { title: 'Project Delivery', eyebrow: 'Projects and budgets', source: 'Airtable', sourceKey: 'projects', label: 'Project Delivery',
    question: 'Are projects finishing on time and on budget, and is anything stuck?',
    actionWords: /\b(delivery|projects?|pmo|blocked|overdue|budget|team leads?)\b/i },
  people:   { title: 'People Operations', eyebrow: 'Hiring and staff', source: 'People API', sourceKey: 'people', label: 'People Ops',
    question: 'Are we hiring enough people, and are people leaving?',
    actionWords: /\b(people|hr|talent|recruit\w*|hiring|hires?|attrition|headcount|retention|onboarding)\b/i },
};

const n = fmt.num, p = fmt.pct, m = fmt.money;
const of = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? null : `${n(a)} of ${n(b)}`);

function budgetSum(d: DeliveryMetrics): string | null {
  if (d.budget_variance == null) return null;
  const lead = d.costed_projects != null ? `${n(d.costed_projects)} finished projects: ` : '';
  let text = `${lead}${fmt.signedMoney(d.budget_variance)} in total`;
  if (d.budget_variance_pct != null) {
    const side = d.budget_variance >= 0 ? 'over' : 'under';
    const total = d.total_budget != null ? ` of ${m(d.total_budget)}` : '';
    text += `, ${p(Math.abs(d.budget_variance_pct))} ${side} their combined budget${total}`;
  }
  return text;
}

export const SALES_KPIS: KpiDef<'sales'>[] = [
  { key: 'revenue_won', label: 'Revenue won', f: m, polarity: 'up', headline: true,
    what: 'Money from deals marked Closed Won in this period.',
    how: 'Add up the deal amount of every lead dated in this period whose status is Closed Won.',
    sum: s => `${n(s.closed_won_deals)} deals won, together worth ${m(s.revenue_won)}`,
    why: 'More revenue is better.' },
  { key: 'win_rate', label: 'Win rate', f: p, kind: 'rate', polarity: 'up', headline: true,
    what: 'Of the deals that were decided, the share we won.',
    how: 'Deals won ÷ (deals won + deals lost). Deals still open are left out, because they have not been decided yet.',
    sum: s => (s.win_rate == null ? null : `${n(s.closed_won_deals)} won ÷ (${n(s.closed_won_deals)} won + ${n(s.closed_lost_deals)} lost) = ${p(s.win_rate)}`),
    why: 'A higher win rate is better. A change is shown in percentage points: 40% to 45% is "up 5 points".' },
  { key: 'pipeline_value', label: 'Open deals value', f: m, polarity: 'up', headline: true,
    what: 'What the deals still being worked on are worth, if they are all won.',
    how: 'Add up the deal amount of every lead in this period with status Qualified or Proposal Sent.',
    sum: s => `${n(s.open_deals)} open deals, together worth ${m(s.pipeline_value)}`,
    why: 'More open deals value is better: it is possible future revenue.' },
  { key: 'total_leads', label: 'Leads', f: n, polarity: 'up',
    what: 'New potential customers that came in during this period.',
    how: 'Count every lead whose date falls in this period, whatever its status.',
    why: 'More leads is better.' },
  { key: 'closed_won_deals', label: 'Deals won', f: n, polarity: 'up',
    what: 'Deals marked Closed Won.', how: 'Count the leads in this period with status Closed Won.', why: 'More is better.' },
  { key: 'closed_lost_deals', label: 'Deals lost', f: n, polarity: 'down',
    what: 'Deals marked Closed Lost.', how: 'Count the leads in this period with status Closed Lost.', why: 'Fewer is better.' },
  { key: 'marketing_spend', label: 'Marketing spend', f: m, polarity: 'none',
    what: 'Money spent on marketing during this period.',
    how: 'Each month has one marketing budget. Each month counts in full when it is fully inside the period; a month that is only partly inside counts for its share of days.',
    why: 'Spending more is neither good nor bad on its own, so the change is not judged.' },
  { key: 'cost_per_lead', label: 'Cost per lead', f: m, polarity: 'down',
    what: 'On average, how much marketing money each lead cost.',
    how: 'Marketing spend ÷ leads.',
    sum: s => (s.cost_per_lead == null ? null : `${m(s.marketing_spend)} spend ÷ ${n(s.total_leads)} leads = ${m(s.cost_per_lead)}`),
    why: 'Lower is better: each lead cost less.' },
  { key: 'revenue_to_spend_ratio', label: 'Revenue for each 1 spent on marketing', f: fmt.ratio, polarity: 'up',
    what: 'How many times over the marketing money came back as revenue.',
    how: 'Revenue won ÷ marketing spend. 3.0× means every 1 spent brought in 3.',
    sum: s => (s.revenue_to_spend_ratio == null ? null : `${m(s.revenue_won)} revenue ÷ ${m(s.marketing_spend)} spend = ${fmt.ratio(s.revenue_to_spend_ratio)}`),
    why: 'Higher is better.' },
  { key: 'average_deal_size_won', label: 'Average won deal', f: m, polarity: 'up',
    what: 'The typical size of a deal we won.',
    how: 'Revenue won ÷ deals won that have an amount.',
    why: 'Bigger is better.' },
];

export const DELIVERY_KPIS: KpiDef<'delivery'>[] = [
  { key: 'on_time_completion_rate', label: 'Finished on time', f: p, kind: 'rate', polarity: 'up', headline: true,
    what: 'Of the projects finished in this period, the share finished on or before their due date.',
    how: 'Projects finished on time ÷ projects finished that have a due date. Projects with no due date are left out, because they can\'t be late.',
    sum: d => (d.on_time_completion_rate == null ? null
      : d.completed_with_due_date != null ? `${n(d.on_time_projects)} on time ÷ ${n(d.completed_with_due_date)} finished with a due date = ${p(d.on_time_completion_rate)}`
      : `${n(d.late_completed_projects)} of the finished projects were late`),
    why: 'Higher is better. A change is shown in percentage points.' },
  { key: 'active_projects', label: 'Projects in progress', f: n, polarity: 'none', headline: true,
    what: 'Projects started but not finished at the end of the period, including blocked ones.',
    how: 'Count projects with status In Progress or Blocked that had started by the end of the period and have no finish date.',
    sum: d => `${n(d.active_projects - d.blocked_projects)} moving + ${n(d.blocked_projects)} blocked = ${n(d.active_projects)}`,
    why: 'More or fewer projects is neither good nor bad on its own, so the change is not judged. Look at how many are blocked or past due.' },
  { key: 'budget_variance', label: 'Over or under budget', f: fmt.signedMoney, polarity: 'down', headline: true,
    what: 'For projects finished in this period, how far actual cost was above (+) or below (-) budget, added together.',
    how: 'For each finished project with both a budget and an actual cost: actual cost minus budget. Then add them up.',
    sum: budgetSum,
    why: 'Lower is better. A + figure means over budget and a - figure means under budget. If the figure goes down, projects went less over budget (or further under), which is better.' },
  { key: 'blocked_projects', label: 'Blocked projects', f: n, polarity: 'down',
    what: 'Projects in progress that are stuck.', how: 'Count projects in progress with status Blocked.', why: 'Fewer is better.' },
  { key: 'completed_projects', label: 'Projects finished', f: n, polarity: 'up',
    what: 'Projects with a finish date in this period.', how: 'Count projects whose finish date falls in this period.', why: 'More is better.' },
  { key: 'average_delay_days', label: 'Average delay of late projects', f: fmt.days, polarity: 'down',
    what: 'How late the late projects were, on average.',
    how: 'For each project finished after its due date: days between due date and finish date. Then the average. On-time projects are left out, so they don\'t hide how late the late ones were.',
    why: 'Shorter is better.' },
  { key: 'over_budget_projects', label: 'Projects over budget', f: n, polarity: 'down',
    what: 'Finished projects that cost more than their budget.', how: 'Count finished projects whose actual cost is above their budget.', why: 'Fewer is better.' },
  { key: 'overdue_active_projects', label: 'In progress and past due', f: n, polarity: 'down',
    what: 'Projects not finished yet whose due date has already passed.', how: 'Count projects in progress whose due date is before the end of the period.', why: 'Fewer is better.' },
];

export const PEOPLE_KPIS: KpiDef<'people'>[] = [
  { key: 'active_headcount', label: 'Staff at the end', f: n, polarity: 'none', headline: true,
    what: 'People employed on the last day of the period.',
    how: 'Count people who had started by the end of the period and had not left.',
    sum: x => `${n(x.headcount_at_start)} at the start + ${n(x.new_hires)} joined - ${n(x.exits)} left = ${n(x.headcount_at_start + x.new_hires - x.exits)}${x.headcount_at_start + x.new_hires - x.exits !== x.active_headcount ? ` (the stored figure, ${n(x.active_headcount)}, differs because some records have dates that contradict each other; see Data checks)` : ''}`,
    why: 'More or fewer staff is neither good nor bad on its own, so the change is not judged.' },
  { key: 'attrition_rate', label: 'Staff who left', f: p, kind: 'rate', polarity: 'down', headline: true,
    what: 'Of the people employed at the start of the period, the share who left during it (also called attrition).',
    how: 'People who left in the period ÷ people employed at the start of the period. New joiners are not counted, because they could not have left yet.',
    sum: x => (x.attrition_rate == null ? null : `${n(x.exits)} left ÷ ${n(x.headcount_at_start)} at the start = ${p(x.attrition_rate)}`),
    why: 'Lower is better. With a team this size one person moves the figure a lot, so read it with the count.' },
  { key: 'new_hires', label: 'People who joined', f: n, polarity: 'up', headline: true,
    what: 'People whose start date falls in this period.', how: 'Count people whose start date is in this period.', why: 'More is better.' },
  { key: 'applications', label: 'Applications', f: n, polarity: 'up',
    what: 'Job applications received.', how: 'Count application dates in this period.', why: 'More is better.' },
  { key: 'offers_accepted', label: 'Offers accepted', f: n, polarity: 'up',
    what: 'Job offers that were accepted.', how: 'Count offer-accepted dates in this period.', why: 'More is better.' },
  { key: 'exits', label: 'People who left', f: n, polarity: 'down',
    what: 'People whose leaving date falls in this period.', how: 'Count leaving dates in this period.', why: 'Fewer is better.' },
  { key: 'time_to_hire_days', label: 'Time to hire', f: fmt.days, polarity: 'down',
    what: 'How long it took from application to first day, on average.',
    how: 'For each person who joined in this period: days from application to start date. Then the average.', why: 'Shorter is better.' },
  { key: 'offer_acceptance_time_days', label: 'Time to accepted offer', f: fmt.days, polarity: 'down',
    what: 'How long it took from application to an accepted offer, on average.',
    how: 'For each offer accepted in this period: days from application to acceptance. Then the average.', why: 'Shorter is better.' },
  { key: 'net_headcount_change', label: 'Joined minus left', f: fmt.signed, polarity: 'none',
    what: 'Whether the team grew or shrank in this period.',
    how: 'People who joined minus people who left.',
    sum: x => `${n(x.new_hires)} joined - ${n(x.exits)} left = ${fmt.signed(x.net_headcount_change)}`,
    why: 'Growing or shrinking is neither good nor bad on its own, so the change is not judged.' },
  { key: 'upcoming_starts', label: 'Accepted, starting later', f: n, polarity: 'none',
    what: 'People who accepted an offer but start after this period.', how: 'Count people with an accepted offer by the end of the period and a later start date.',
    why: 'This is for planning, so the change is not judged.' },
];

export const KPIS = { sales: SALES_KPIS, delivery: DELIVERY_KPIS, people: PEOPLE_KPIS } as unknown as Record<Dept, KpiDef[]>;

/** Read a KPI value safely from a department's metrics object. */
export const valueOf = (mt: object | null | undefined, key: string): number | null | undefined =>
  mt == null ? undefined : ((mt as Record<string, unknown>)[key] as number | null | undefined);

/** A short fact under a headline number, from the same run. */
export function contextLine(dept: Dept, key: string, cur: object): string | null {
  const v = (k: string) => valueOf(cur, k) as number | null | undefined;
  if (dept === 'delivery' && key === 'active_projects') return `${n(v('blocked_projects'))} blocked, ${n(v('overdue_active_projects'))} past their due date`;
  if (dept === 'delivery' && key === 'budget_variance' && v('budget_variance') != null) return (v('budget_variance') ?? 0) > 0 ? 'Finished projects cost more than planned' : (v('budget_variance') ?? 0) < 0 ? 'Finished projects cost less than planned' : 'Exactly on budget';
  if (dept === 'delivery' && key === 'on_time_completion_rate') return of(v('on_time_projects'), v('completed_with_due_date')) ? `${of(v('on_time_projects'), v('completed_with_due_date'))} finished projects` : null;
  if (dept === 'people' && key === 'active_headcount') return `${n(v('headcount_at_start'))} at the start of the period`;
  if (dept === 'people' && key === 'new_hires') return `${n(v('exits'))} ${v('exits') === 1 ? 'person' : 'people'} left in the same period`;
  if (dept === 'people' && key === 'attrition_rate' && v('attrition_rate') != null) return `${of(v('exits'), v('headcount_at_start'))} people`;
  if (dept === 'sales' && key === 'win_rate') return (cur as { early_results?: boolean }).early_results === true
    ? `Early: ${n(v('open_deals'))} of ${n(v('total_leads'))} leads are still open`
    : `${n(v('closed_won_deals'))} won, ${n(v('closed_lost_deals'))} lost`;
  if (dept === 'sales' && key === 'pipeline_value') return `${n(v('open_deals'))} deals still open`;
  if (dept === 'sales' && key === 'revenue_won') return `From ${n(v('closed_won_deals'))} deals won`;
  return null;
}
