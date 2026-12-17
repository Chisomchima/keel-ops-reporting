import Link from 'next/link';
import type { ReactNode } from 'react';
import { fmt, monthLabel } from '@/lib/format';
import { DEPT_META, type Dept } from '@/lib/kpis';
import type { DqIssue, Insights, Metrics, ReportRun, SourceHealth, TrendPoint } from '@/lib/types';
import { viewHref, type DeptTab } from '@/lib/views';
import { BarTable, ColumnChart, Meter, type Point } from './Charts';
import ExplorerTable, { type ExplorerCol, type ExplorerFilter } from './ExplorerTable';
import { KpiCards } from './Metrics';
import { ActionList, RiskList } from './RisksActions';
import { IssueSummary, ISSUE_COLS } from './Diagnostics';
import { Prose, SOURCE_TONE, StatusDot } from './ui';

// A department page is one view with five tabs (see DEPT_TABS in lib/views.ts):
//   Overview  the KPI scorecard and a one-line AI takeaway
//   Insights  Claude's analysis, plus the risks and actions that concern this department
//   Trends    monthly charts and the breakdown tables (lead source, team, department)
//   Records   the cleaned source rows for the period, searchable and filterable
//   Data quality  the issues logged against this department's source

type Row = Record<string, unknown>;

/* ---------- Records: one column set per source ---------- */
const RECORDS: Record<Dept, { cols: ExplorerCol[]; filters: ExplorerFilter[]; noun: [string, string] }> = {
  sales: {
    noun: ['lead', 'leads'],
    cols: [{ key: 'record_id', label: 'Lead' }, { key: 'lead_date', label: 'Date', kind: 'date' }, { key: 'status', label: 'Status' },
      { key: 'lead_source', label: 'Source' }, { key: 'deal_amount', label: 'Amount', kind: 'money', num: true },
      { key: 'marketing_spend', label: 'Monthly marketing budget', kind: 'money', detailOnly: true },
      { key: 'dq_flags', label: 'Flags', kind: 'list', muted: true }],
    filters: [{ key: 'status', label: 'Statuses' }, { key: 'lead_source', label: 'Sources' }],
  },
  delivery: {
    noun: ['project', 'projects'],
    cols: [{ key: 'record_id', label: 'Project' }, { key: 'project_name', label: 'Name' }, { key: 'client', label: 'Client', detailOnly: true },
      { key: 'team', label: 'Team' }, { key: 'owner', label: 'Owner' }, { key: 'status', label: 'Status' },
      { key: 'start_date', label: 'Start', kind: 'date', detailOnly: true }, { key: 'due_date', label: 'Due', kind: 'date' },
      { key: 'completed_date', label: 'Completed', kind: 'date' }, { key: 'budget', label: 'Budget', kind: 'money', num: true },
      { key: 'actual_cost', label: 'Actual', kind: 'money', num: true }, { key: 'dq_flags', label: 'Flags', kind: 'list', muted: true }],
    filters: [{ key: 'status', label: 'Statuses' }, { key: 'team', label: 'Teams' }],
  },
  people: {
    noun: ['person', 'people'],
    cols: [{ key: 'record_id', label: 'Employee' }, { key: 'department', label: 'Department' }, { key: 'role', label: 'Role', detailOnly: true },
      { key: 'status', label: 'Status' }, { key: 'application_date', label: 'Applied', kind: 'date' }, { key: 'offer_accepted_date', label: 'Offer accepted', kind: 'date' },
      { key: 'start_date', label: 'Start', kind: 'date' }, { key: 'exit_date', label: 'Exit', kind: 'date' }, { key: 'dq_flags', label: 'Flags', kind: 'list', muted: true }],
    filters: [{ key: 'status', label: 'Statuses' }, { key: 'department', label: 'Departments' }],
  },
};

/* ---------- Helpers shared by the tabs ---------- */
const hasTrend = (trend: TrendPoint[] | null) => (trend?.length ?? 0) >= 3;
const TrendNote = () => <p className="trend-note">Monthly charts appear for periods that span three or more months. Choose Last 90 days or Year to date to see them.</p>;
const pts = (trend: TrendPoint[] | null, pick: (t: TrendPoint) => (number | null)[]): Point[] =>
  (trend ?? []).map(t => ({ label: monthLabel(t.month), tipLabel: monthLabel(t.month, true), partial: t.partial, values: pick(t) }));
const firstSentence = (t: string) => t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z])/)[0] ?? '';

/** The source pill shown at the right of the tab strip. */
export function SourcePill({ dept, health }: { dept: Dept; health?: SourceHealth }) {
  const meta = DEPT_META[dept], h = health?.[meta.sourceKey];
  return <span className="dept-src">{h ? <StatusDot tone={SOURCE_TONE[h.status] ?? 'warn'}>{meta.source} · {fmt.num(h.rows)} rows</StatusDot> : meta.source}</span>;
}

function Unavailable({ dept, health }: { dept: Dept; health?: SourceHealth }) {
  const meta = DEPT_META[dept], h = health?.[meta.sourceKey];
  return (
    <section className="panel">
      <div className="state-inline">
        <p><b>No figures for {meta.title}.</b> {meta.source} could not be read during this run{h?.detail ? `: ${h.detail}` : '.'}</p>
        <p className="mut">The other departments were still calculated. Run the report again once the source is reachable.</p>
      </div>
    </section>
  );
}

/** Risks and actions that concern one department. Risks are tagged by the AI; actions are matched by owner and wording. */
export function deptInsights(dept: Dept, ai: Insights | null) {
  const meta = DEPT_META[dept];
  const risks = (ai?.risks_and_anomalies ?? []).filter(r => r.department === meta.label);
  const actions = (ai?.recommended_actions ?? []).filter(a => meta.actionWords.test(`${a.owner} ${a.action}`));
  return { risks, actions };
}

/** Issues logged against one department's source. */
export const deptIssues = (dept: Dept, dq: DqIssue[]) => dq.filter(i => i.department === DEPT_META[dept].label);

/* ---------- The page ---------- */
export function DeptPage({ dept, tab, run, dq, records, canSeeRecords = true, wholeReport = true }: { dept: Dept; tab: DeptTab; run: ReportRun; dq: DqIssue[]; records?: Row[]; canSeeRecords?: boolean; wholeReport?: boolean }) {
  const m = run.metrics?.[dept] ?? null;
  const health = run.source_health ?? undefined;
  switch (tab) {
    case 'records': {
      if (!canSeeRecords) return (
        <section className="panel" aria-label={`${DEPT_META[dept].title} records`}>
          <div className="panel-head"><h2>Records in this period</h2></div>
          <p className="empty-line">Individual {DEPT_META[dept].title} records are restricted to that department&rsquo;s lead and admins. The figures on the other tabs are aggregates.</p>
        </section>
      );
      const r = RECORDS[dept];
      return (
        <section className="panel" aria-label={`${DEPT_META[dept].title} records`}>
          <div className="panel-head"><h2>Records in this period</h2><p className="mut">Cleaned rows from {DEPT_META[dept].source} that fall inside the reporting period. Select a row to see every field.</p></div>
          <ExplorerTable rows={records ?? []} cols={r.cols} filters={r.filters} flagKey="dq_flags" idKey="record_id" noun={r.noun}
            exportHref={`/api/export?run=${run.id}&source=${DEPT_META[dept].sourceKey}`}
            empty="No cleaned records stored for this run (an older run, or pruned by the retention setting)." />
        </section>
      );
    }
    case 'quality': {
      const issues = deptIssues(dept, dq);
      return (<>
        <IssueSummary issues={issues} health={health ? Object.fromEntries(Object.entries(health).filter(([k]) => k === DEPT_META[dept].sourceKey)) : undefined} />
        <section className="panel" aria-label="Issue log">
          <div className="panel-head"><h2>Issue log</h2><p className="mut">Every problem found in {DEPT_META[dept].source} and what the pipeline did about it.</p></div>
          <ExplorerTable rows={issues} cols={ISSUE_COLS.filter(c => c.key !== 'department')} filters={[{ key: 'severity', label: 'Severities' }, { key: 'issue_type', label: 'Issue types' }]}
            idKey="record_id" noun={['issue', 'issues']} empty="No data quality issues for this department." />
        </section>
      </>);
    }
  }
  if (!m) return <Unavailable dept={dept} health={health} />;
  const prev = run.previous_metrics, trend = run.trend, text = run.insights?.department_insights?.[dept];

  if (tab === 'insights') {
    const { risks, actions } = deptInsights(dept, run.insights);
    return (<>
      <section className="panel" aria-labelledby="h-analysis">
        <div className="panel-head"><h2 id="h-analysis">AI analysis</h2></div>
        {text ? <Prose className="analysis" text={text} /> : <p className="empty-line">No department analysis for this run.</p>}
      </section>
      <div className="split">
        <section className="panel" aria-labelledby="h-drisks">
          <div className="panel-head"><h2 id="h-drisks">Risks</h2><span className="mut">{risks.length ? `${risks.length} flagged for ${DEPT_META[dept].title}` : ''}</span></div>
          <RiskList risks={risks} empty="No risks flagged for this department." />
        </section>
        <section className="panel" aria-labelledby="h-dacts">
          <div className="panel-head"><h2 id="h-dacts">Related actions</h2></div>
          <ActionList actions={actions} empty="No actions mention this department." />
          {wholeReport && run.insights?.recommended_actions?.length ? <Link className="more" href={viewHref(run.id, 'risks', 'actions')}>All recommended actions →</Link> : null}
        </section>
      </div>
    </>);
  }

  if (tab === 'trends') return <Trends dept={dept} metrics={run.metrics!} trend={trend} />;

  // Overview
  const takeaway = text ? firstSentence(text) : '';
  return (<>
    {takeaway && (
      <Link className="takeaway" href={viewHref(run.id, dept, 'insights')}>
        <span className="rb-label">AI takeaway</span>
        <Prose text={takeaway} />
        <span className="more">Read the full analysis →</span>
      </Link>
    )}
    <KpiCards dept={dept} cur={m} prev={prev ? prev[dept] : null} trend={trend} />
  </>);
}

/* ---------- Trends tab: charts first, then the breakdown table ---------- */
function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2><span className="mut">{sub}</span></div>{children}</section>;
}

function Trends({ dept, metrics, trend }: { dept: Dept; metrics: Metrics; trend: TrendPoint[] | null }) {

  if (dept === 'sales') {
    const s = metrics.sales!;
    const rows = [...s.revenue_by_lead_source].sort((a, b) => (b.revenue_won ?? 0) - (a.revenue_won ?? 0));
    return (<>
      <Section title="Monthly trend" sub="Revenue and conversion by month">
        <div className="charts-2">
          {hasTrend(trend) ? (<>
            <ColumnChart title="Revenue won by month" points={pts(trend, t => [t.revenue_won])} series={[{ name: 'Revenue won', tone: 'accent' }]} f={fmt.money} axisF={fmt.moneyShort} />
            <ColumnChart title="Win rate by month" mode="line" scaleMax={1} points={pts(trend, t => [t.win_rate])} series={[{ name: 'Win rate', tone: 'accent' }]} f={fmt.pct} axisF={fmt.pct0}
              note="Months with no closed deals have no win rate." />
          </>) : <TrendNote />}
        </div>
      </Section>
      <Section title="Lead sources" sub="Revenue contribution and conversion by source">
        <BarTable caption="Revenue by lead source" labelH="Source" rows={rows} label="lead_source" bar="revenue_won" barName="Revenue won" barF={fmt.money}
          cols={[{ h: 'Share', k: 'share_of_revenue', f: fmt.pct }, { h: 'Leads', k: 'leads', f: fmt.num }, { h: 'Won', k: 'deals_won', f: fmt.num },
            { h: 'Win rate', k: 'win_rate', f: fmt.pct }, { h: 'Pipeline', k: 'pipeline_value', f: fmt.money, muted: true }]} />
      </Section>
    </>);
  }

  if (dept === 'delivery') {
    const d = metrics.delivery!;
    // On-time = completed minus late (both counted by completion month in the same run); never below zero.
    const completion = pts(trend, t => t.projects_completed == null ? [null, null] : [Math.max(0, t.projects_completed - (t.late_completions ?? 0)), t.late_completions ?? 0]);
    const teams = [...d.delivery_load_by_team].sort((a, b) => b.active - a.active || b.completed - a.completed);
    return (<>
      <Section title="Delivery health" sub="Completions by month and how much active work is blocked">
        <div className="charts-2">
          {hasTrend(trend)
            ? <ColumnChart title="Projects completed by month" mode="stacked" points={completion} series={[{ name: 'On time', tone: 'accent' }, { name: 'Late', tone: 'ember' }]} f={fmt.num} />
            : <TrendNote />}
          <div className="chart">
            <div className="chart-title">Blocked vs active</div>
            <Meter part={d.blocked_projects} whole={d.active_projects} partName="Blocked" wholeName="Active projects" />
            <dl className="facts">
              <div><dt>Active past due date</dt><dd className="tnum">{fmt.num(d.overdue_active_projects)}</dd></div>
              <div><dt>Late completions</dt><dd className="tnum">{fmt.num(d.late_completed_projects)}</dd></div>
              <div><dt>Budget variance</dt><dd className="tnum">{fmt.signedMoney(d.budget_variance)}{d.budget_variance_pct != null && <span className="mut"> · {fmt.pct(d.budget_variance_pct)}</span>}</dd></div>
            </dl>
          </div>
        </div>
      </Section>
      <Section title="Team delivery" sub="Active load per team, with blocked projects">
        <BarTable caption="Delivery load by team" labelH="Team" rows={teams} label="team" bar="active" stackK="blocked" barName="Active" stackName="Blocked" barF={fmt.num}
          cols={[{ h: 'Blocked', k: 'blocked', f: fmt.num }, { h: 'Completed', k: 'completed', f: fmt.num }, { h: 'Late', k: 'late', f: fmt.num }, { h: 'Over budget', k: 'over_budget', f: fmt.num }]} />
      </Section>
      {d.active_load_by_owner.length > 0 && (
        <Section title="Active load by owner" sub={`Top ${Math.min(8, d.active_load_by_owner.length)}`}>
          <BarTable caption="Active load by owner" labelH="Owner" rows={d.active_load_by_owner.slice(0, 8)} label="owner" bar="active" stackK="blocked" barName="Active" stackName="Blocked" barF={fmt.num}
            cols={[{ h: 'Blocked', k: 'blocked', f: fmt.num }]} />
        </Section>
      )}
    </>);
  }

  const pe = metrics.people!;
  const depts = [...pe.headcount_by_department].sort((a, b) => b.active_headcount - a.active_headcount);
  return (<>
    <Section title="Headcount movement" sub="Hires, exits and the net effect on headcount">
      <div className="charts-2">
        {hasTrend(trend)
          ? <ColumnChart title="Hires and exits by month" mode="diverging" points={pts(trend, t => [t.new_hires, t.exits])}
              series={[{ name: 'New hires', tone: 'accent' }, { name: 'Exits', tone: 'ember' }]} f={fmt.num} />
          : <TrendNote />}
        <div className="chart">
          <div className="chart-title">Headcount over the period</div>
          <div className="hc">
            <div><span className="hc-k">Start</span><span className="hc-v tnum">{fmt.num(pe.headcount_at_start)}</span></div>
            <svg viewBox="0 0 60 12" aria-hidden="true" className="hc-arrow"><path d="M2 6h54M50 2l6 4-6 4" /></svg>
            <div><span className="hc-k">End</span><span className="hc-v tnum">{fmt.num(pe.active_headcount)}</span></div>
            <div className="hc-net"><span className="hc-k">Net change</span><span className="hc-v tnum">{fmt.signed(pe.net_headcount_change)}</span></div>
          </div>
          <p className="chart-note">{fmt.num(pe.new_hires)} {pe.new_hires === 1 ? 'hire' : 'hires'} and {fmt.num(pe.exits)} {pe.exits === 1 ? 'exit' : 'exits'} in the period. {fmt.num(pe.upcoming_starts)} accepted {pe.upcoming_starts === 1 ? 'offer starts' : 'offers start'} after it.</p>
        </div>
      </div>
    </Section>
    <Section title="Departments" sub="Headcount at period end, hiring and attrition">
      <BarTable caption="Headcount by department" labelH="Department" rows={depts} label="department" bar="active_headcount" barName="Headcount" barF={fmt.num}
        cols={[{ h: 'Applications', k: 'applications', f: fmt.num }, { h: 'Hires', k: 'new_hires', f: fmt.num },
          { h: 'Exits', k: 'exits', f: fmt.num, cell: r => r.exits_hidden ? 'Under 3' : null },
          { h: 'Attrition', k: 'attrition_rate', f: fmt.pct, cell: r => r.exits_hidden ? 'Hidden' : r.attrition_rate != null ? `${fmt.pct(r.attrition_rate)} (${r.exits} of ${r.headcount_at_start})` : null }]} />
      {depts.some(d => d.exits_hidden) && <p className="chart-note">Exits are hidden for departments with fewer than 3, so no one can be picked out.</p>}
    </Section>
  </>);
}
