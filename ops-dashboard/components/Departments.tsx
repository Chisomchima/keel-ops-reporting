import Link from 'next/link';
import type { ReactNode } from 'react';
import { dateRange, fmt, monthLabel } from '@/lib/format';
import { DEPT_META, type Dept } from '@/lib/kpis';
import type { Role } from '@/lib/roles';
import { isOpen, type DqIssue, type Insights, type LiveAnswer, type Metrics, type ReportRun, type SourceHealth, type TrendPoint } from '@/lib/types';
import { viewHref, type DeptTab } from '@/lib/views';
import { BarTable, ColumnChart, SplitBar, type Point } from './Charts';
import ExplorerTable, { type ExplorerCol, type ExplorerFilter } from './ExplorerTable';
import { KpiCards } from './Metrics';
import { ActionList, RiskList } from './RisksActions';
import { DuplicatesPanel, IssueSummary, ISSUE_COLS, ReviewList } from './Diagnostics';
import { Illustration, Prose, SOURCE_LABEL, SOURCE_TONE, StatusDot } from './ui';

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
const TrendNote = () => <p className="trend-note">Month-by-month charts need a period of three months or more. Choose Last 90 days or Year to date to see them.</p>;
const pts = (trend: TrendPoint[] | null, pick: (t: TrendPoint) => (number | null)[]): Point[] =>
  (trend ?? []).map(t => ({ label: monthLabel(t.month), tipLabel: monthLabel(t.month, true), partial: t.partial, values: pick(t) }));
const firstSentence = (t: string) => t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z])/)[0] ?? '';

/** Which rows count as "in this period", per department (matches in_period in Build Report). */
const IN_PERIOD: Record<Dept, string> = {
  sales: 'A lead is listed when its lead date falls in the period.',
  delivery: 'A project is listed when it finished in the period or was still in progress during it.',
  people: 'A person is listed when they applied, got an offer, joined or left in the period, or were still employed at its end.',
};

/** The source pill shown at the right of the tab strip. */
export function SourcePill({ dept, health }: { dept: Dept; health?: SourceHealth }) {
  const meta = DEPT_META[dept], h = health?.[meta.sourceKey];
  return <span className="dept-src">{h ? <StatusDot tone={SOURCE_TONE[h.status] ?? 'warn'}>{meta.source}: {fmt.num(h.rows)} rows read (all dates), {(SOURCE_LABEL[h.status] ?? h.status).toLowerCase()}</StatusDot> : `Data from ${meta.source}`}</span>;
}

function Unavailable({ dept, health }: { dept: Dept; health?: SourceHealth }) {
  const meta = DEPT_META[dept], h = health?.[meta.sourceKey];
  return (
    <section className="panel state">
      <Illustration name="no-signal" size={160} />
      <h2>No figures for {meta.title} in this report</h2>
      <p>We couldn&rsquo;t read {meta.source} while making this report{h?.detail ? ` (${h.detail})` : ''}.</p>
      <p className="mut">We show nothing rather than zeros, because a zero would look like real news. The other departments are not affected. Run the report again once {meta.source} is working.</p>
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
export function DeptPage({ dept, tab, run, dq, records, canSeeRecords = true, wholeReport = true, role, answers }: { dept: Dept; tab: DeptTab; run: ReportRun; dq: DqIssue[]; records?: Row[]; canSeeRecords?: boolean; wholeReport?: boolean; role?: Role; answers?: LiveAnswer[] }) {
  const m = run.metrics?.[dept] ?? null;
  const health = run.source_health ?? undefined;
  switch (tab) {
    case 'records': {
      if (!canSeeRecords) return (
        <section className="panel" aria-label={`${DEPT_META[dept].title} records`}>
          <div className="panel-head"><h2>Records in this period</h2></div>
          <div className="empty-illo"><Illustration name="access" size={150} /></div>
          <p className="empty-line center">Individual {DEPT_META[dept].title} records are restricted to that department&rsquo;s lead and admins. The other tabs show totals only.</p>
        </section>
      );
      const r = RECORDS[dept], shown = records?.length ?? 0, read = health?.[DEPT_META[dept].sourceKey]?.rows;
      return (
        <section className="panel" aria-label={`${DEPT_META[dept].title} records`}>
          <div className="panel-head">
            <h2>Records in this period</h2>
            <p className="records-count"><b className="tnum">{fmt.num(shown)}</b> {shown === 1 ? r.noun[0] : r.noun[1]} from {dateRange(run.period_start, run.period_end)}
              {read != null && <>, out of <b className="tnum">{fmt.num(read)}</b> rows read from {DEPT_META[dept].source}</>}.</p>
            <p className="mut">{IN_PERIOD[dept]} The other rows are outside this period, but they still count for the comparison, the month-by-month charts and the data checks. Select a row to see every field.</p>
          </div>
          <ExplorerTable rows={records ?? []} cols={r.cols} filters={r.filters} flagKey="dq_flags" idKey="record_id" noun={r.noun}
            exportName={`${DEPT_META[dept].sourceKey}_${run.period_start}_to_${run.period_end}.csv`}
            empty="No cleaned records stored for this run (an older run, or pruned by the retention setting)." />
        </section>
      );
    }
    case 'quality': {
      const issues = deptIssues(dept, dq);
      const review = (run.dq_summary?.needs_review ?? []).filter(r => r.department === DEPT_META[dept].label || r.department === 'All departments');
      return (<>
        {review.length > 0 && <ReviewList items={review} role={role} answers={answers} />}
        <DuplicatesPanel label={DEPT_META[dept].label} source={DEPT_META[dept].source} summary={run.dq_summary?.duplicates?.[DEPT_META[dept].label]}
          issues={issues} rowsRead={health?.[DEPT_META[dept].sourceKey]?.rows} />
        <IssueSummary issues={issues} health={health ? Object.fromEntries(Object.entries(health).filter(([k]) => k === DEPT_META[dept].sourceKey)) : undefined} />
        <section className="panel" aria-label="Issue log">
          <div className="panel-head"><h2>Every problem found</h2><p className="mut">Each problem found in {DEPT_META[dept].source}, and what was done about it.</p></div>
          <ExplorerTable rows={issues} cols={ISSUE_COLS.filter(c => c.key !== 'department')} filters={[{ key: 'severity', label: 'Severities' }, { key: 'issue_type', label: 'Issue types' }]}
            idKey="record_id" noun={['problem', 'problems']} empty="No problems found in this department's data." />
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
        <div className="panel-head"><h2 id="h-analysis">What the analysis says</h2><p className="mut">Written by AI from the numbers on the Overview tab.</p></div>
        {text ? <Prose className="analysis" text={text} /> : <p className="empty-line">No department analysis for this run.</p>}
      </section>
      <div className="split">
        <section className="panel" aria-labelledby="h-drisks">
          <div className="panel-head"><h2 id="h-drisks">Things to watch</h2><span className="mut">{risks.length ? `${risks.length} flagged for ${DEPT_META[dept].title}` : ''}</span></div>
          <RiskList risks={risks} empty="No risks flagged for this department." />
        </section>
        <section className="panel" aria-labelledby="h-dacts">
          <div className="panel-head"><h2 id="h-dacts">Suggested actions</h2></div>
          <ActionList actions={actions} empty="No actions mention this department." />
          {wholeReport && run.insights?.recommended_actions?.length ? <Link className="more" href={viewHref(run.id, 'risks', 'actions')}>All recommended actions →</Link> : null}
        </section>
      </div>
    </>);
  }

  if (tab === 'trends') return <Trends dept={dept} metrics={run.metrics!} trend={trend} />;

  // Overview
  const takeaway = text ? firstSentence(text) : '';
  const review = (run.dq_summary?.needs_review ?? []).filter(r => isOpen(r) && (r.department === DEPT_META[dept].label || r.department === 'All departments'));
  return (<>
    <div className="page-intro">
      <p className="page-q">{DEPT_META[dept].question}</p>
      {takeaway && (
        <div className="page-takeaway"><span className="rb-label">In short</span> <Prose text={takeaway} /> <Link href={viewHref(run.id, dept, 'insights')}>Read more</Link></div>
      )}
    </div>
    {review.length > 0 && (
      <Link className="callout" href={viewHref(run.id, dept, 'quality')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7" r="3" /><path d="M4 17c.9-3 3.2-4.5 6-4.5s5.1 1.5 6 4.5" /></svg>
        <span><b>{review.length} {review.length === 1 ? 'question needs' : 'questions need'} an answer before these numbers are certain.</b> {review.map(r => r.title.charAt(0).toLowerCase() + r.title.slice(1)).slice(0, 2).join(', ')}{review.length > 2 ? ' and more' : ''}.</span>
        <span className="more">See what and why →</span>
      </Link>
    )}
    <KpiCards dept={dept} cur={m} prev={prev ? prev[dept] : null} run={run} />
  </>);
}

/* ---------- Trends tab: charts first, then the breakdown table ---------- */
function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2><p className="mut">{sub}</p></div>{children}</section>;
}

function Trends({ dept, metrics, trend }: { dept: Dept; metrics: Metrics; trend: TrendPoint[] | null }) {

  if (dept === 'sales') {
    const s = metrics.sales!;
    const rows = [...s.revenue_by_lead_source].sort((a, b) => (b.revenue_won ?? 0) - (a.revenue_won ?? 0));
    return (<>
      <Section title="Month by month" sub="How revenue and the win rate moved during the period">
        <div className="charts-2">
          {hasTrend(trend) ? (<>
            <ColumnChart title="Revenue won each month" points={pts(trend, t => [t.revenue_won])} series={[{ name: 'Revenue won', tone: 'accent' }]} f={fmt.money} axisF={fmt.moneyShort}
              how="Each bar is one month. A taller bar means more money from won deals." />
            <ColumnChart title="Win rate each month" scaleMax={1} points={pts(trend, t => [t.win_rate])} series={[{ name: 'Win rate', tone: 'accent' }]} f={fmt.pct} axisF={fmt.pct0}
              how="Each bar is one month: of the deals decided that month, the share we won." note="A month with no bar had no deals decided, so it has no win rate." />
          </>) : <TrendNote />}
        </div>
      </Section>
      <Section title="Where leads come from" sub="Revenue and win rate for each lead source, biggest earner first. The bar shows revenue won.">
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
      <Section title="Finished and stuck projects" sub="Projects finished each month, and how many projects in progress are stuck">
        <div className="charts-2">
          {hasTrend(trend)
            ? <ColumnChart title="Projects finished each month" mode="stacked" points={completion} series={[{ name: 'On time', tone: 'accent' }, { name: 'Late', tone: 'ember' }]} f={fmt.num}
                how="Each bar is one month and its full height is the projects finished that month. The orange part finished after its due date." />
            : <TrendNote />}
          <div className="chart">
            <div className="chart-title">Projects in progress at the end of the period</div>
            <SplitBar caption="Projects in progress" total={d.active_projects}
              parts={[{ name: 'Moving', value: d.active_projects - d.blocked_projects, tone: 'accent' }, { name: 'Blocked', value: d.blocked_projects, tone: 'ember' }]} />
            <p className="chart-how">The bar is all {fmt.num(d.active_projects)} projects in progress, split into moving and blocked.</p>
            <dl className="facts">
              <div><dt>In progress and past due</dt><dd className="tnum">{fmt.num(d.overdue_active_projects)}</dd></div>
              <div><dt>Finished late</dt><dd className="tnum">{fmt.num(d.late_completed_projects)}</dd></div>
              <div><dt>Over or under budget</dt><dd className="tnum">{fmt.signedMoney(d.budget_variance)}</dd></div>
            </dl>
          </div>
        </div>
      </Section>
      <Section title="Teams" sub="Projects in progress for each team. The orange part of each bar is blocked.">
        <BarTable caption="Delivery load by team" labelH="Team" rows={teams} label="team" bar="active" stackK="blocked" barName="In progress" stackName="Blocked" barF={fmt.num}
          cols={[{ h: 'Blocked', k: 'blocked', f: fmt.num }, { h: 'Finished', k: 'completed', f: fmt.num }, { h: 'Late', k: 'late', f: fmt.num }, { h: 'Over budget', k: 'over_budget', f: fmt.num }]} />
      </Section>
      {d.active_load_by_owner.length > 0 && (
        <Section title="Projects in progress per owner" sub={`The ${Math.min(8, d.active_load_by_owner.length)} owners with the most projects. The orange part is blocked.`}>
          <BarTable caption="Active load by owner" labelH="Owner" rows={d.active_load_by_owner.slice(0, 8)} label="owner" bar="active" stackK="blocked" barName="In progress" stackName="Blocked" barF={fmt.num}
            cols={[{ h: 'Blocked', k: 'blocked', f: fmt.num }]} />
        </Section>
      )}
    </>);
  }

  const pe = metrics.people!;
  const depts = [...pe.headcount_by_department].sort((a, b) => b.active_headcount - a.active_headcount);
  return (<>
    <Section title="People joining and leaving" sub="Who joined and who left each month, and the effect on the size of the team">
      <div className="charts-2">
        {hasTrend(trend)
          ? <ColumnChart title="Joined and left each month" mode="grouped" points={pts(trend, t => [t.new_hires, t.exits])}
              series={[{ name: 'Joined', tone: 'accent' }, { name: 'Left', tone: 'ember' }]} f={fmt.num}
              how="Each month has two bars side by side: blue for people who joined, orange for people who left." />
          : <TrendNote />}
        <div className="chart">
          <div className="chart-title">Team size over the period</div>
          <div className="hc">
            <div><span className="hc-k">Start</span><span className="hc-v tnum">{fmt.num(pe.headcount_at_start)}</span></div>
            <svg viewBox="0 0 60 12" aria-hidden="true" className="hc-arrow"><path d="M2 6h54M50 2l6 4-6 4" /></svg>
            <div><span className="hc-k">End</span><span className="hc-v tnum">{fmt.num(pe.active_headcount)}</span></div>
            <div className="hc-net"><span className="hc-k">Net change</span><span className="hc-v tnum">{fmt.signed(pe.net_headcount_change)}</span></div>
          </div>
          <p className="chart-how">{fmt.num(pe.new_hires)} joined and {fmt.num(pe.exits)} left during the period. {fmt.num(pe.upcoming_starts)} more {pe.upcoming_starts === 1 ? 'person has' : 'people have'} accepted an offer and start{pe.upcoming_starts === 1 ? 's' : ''} later.</p>
        </div>
      </div>
    </Section>
    <Section title="Departments" sub="Staff at the end of the period for each department (the bar), with hiring and leaving">
      <BarTable caption="Staff by department" labelH="Department" rows={depts} label="department" bar="active_headcount" barName="Staff at the end" barF={fmt.num}
        cols={[{ h: 'Applications', k: 'applications', f: fmt.num }, { h: 'Joined', k: 'new_hires', f: fmt.num },
          { h: 'Left', k: 'exits', f: fmt.num, cell: r => r.exits_hidden ? 'Under 3' : null },
          { h: 'Share who left', k: 'attrition_rate', f: fmt.pct, cell: r => r.exits_hidden ? 'Hidden' : r.attrition_rate != null ? `${fmt.pct(r.attrition_rate)} (${r.exits} of ${r.headcount_at_start})` : null }]} />
      {depts.some(d => d.exits_hidden) && <p className="chart-note">Where only 1 or 2 people left a department, we hide the number so nobody can work out who it was.</p>}
    </Section>
  </>);
}
