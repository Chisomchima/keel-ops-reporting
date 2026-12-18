import AutoRefresh from '@/components/AutoRefresh';
import { Notice, Shell } from '@/components/Chrome';
import { deptInsights, deptIssues, DeptPage, SourcePill } from '@/components/Departments';
import { DataQuality, ISSUE_COLS } from '@/components/Diagnostics';
import ExecutiveSummary from '@/components/ExecutiveSummary';
import ExplorerTable from '@/components/ExplorerTable';
import { HeadlineMetrics } from '@/components/Metrics';
import ReadyToast from '@/components/ReadyToast';
import { ActionCentre, RiskMonitor } from '@/components/RisksActions';
import type { Badges } from '@/components/Sidebar';
import type { TabBadges } from '@/components/Tabs';
import { EmptyState, RunningState } from '@/components/States';
import { DEPT_META, type Dept } from '@/lib/kpis';
import { redirect } from 'next/navigation';
import { canSeeRecords, canView, homeView, seesWholeReport, visibleIssues } from '@/lib/access';
import { getSession } from '@/lib/auth';
import type { Role } from '@/lib/roles';
import { getCleanSource, getRun, latestPerPeriod, listAnswers, listRuns } from '@/lib/supabase';
import type { DqIssue, LatestPerPeriod, ReportRun, RunOption } from '@/lib/types';
import { parseTab, parseView, viewHref, type DeptTab, type ViewKey } from '@/lib/views';

export const dynamic = 'force-dynamic';

const DEPTS: Dept[] = ['sales', 'delivery', 'people'];
const isDept = (v: ViewKey): v is Dept => (DEPTS as string[]).includes(v);

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string; view?: string; tab?: string }> }) {
  const { run: runParam, view: viewParam, tab: tabParam } = await searchParams;
  const session = await getSession();
  if (!session) redirect('/login');
  const role = session.role;
  const asked = parseView(viewParam);
  const runOk = runParam && /^[0-9a-f-]{36}$/i.test(runParam) ? runParam : undefined;
  // A link to a view this role can't open lands on the role's own view instead
  if (!canView(role, asked)) {
    if (viewParam) redirect(viewHref(runOk, homeView(role)));
  }
  const view = canView(role, asked) ? asked : homeView(role);
  const tab = parseTab(view, tabParam);

  let runs: RunOption[] = [], latest: LatestPerPeriod[] = [];
  try { [runs, latest] = await Promise.all([listRuns(), latestPerPeriod()]); }
  catch (e) {
    return (
      <Shell runs={[]} latest={[]}>
        <EmptyState tone="crit" title="We couldn't load the reports">
          <p>The dashboard could not reach the database where reports are saved.</p>
          <p className="mut small">For an admin: check the Supabase settings in <code>.env.local</code> and that the schema SQL has been run. The error was: {(e as Error).message}</p>
        </EmptyState>
      </Shell>
    );
  }

  const id = runOk ?? runs[0]?.id;
  if (!id) return (
    <Shell runs={runs} latest={latest}>
      <EmptyState title="No reports yet" illo="charts">
        <p className="mut">{role === 'admin' ? <>Select <b>Run report</b> at the top to make the first one. It takes about a minute.</> : 'An admin needs to run the first report. It will show here once it is ready.'}</p>
      </EmptyState>
    </Shell>
  );

  let data: Awaited<ReturnType<typeof getRun>>;
  try { data = await getRun(id); }
  catch { return <Shell runs={runs} latest={latest}><EmptyState tone="crit" illo="not-found" title="We couldn't find that report"><p className="mut">It may have been deleted, or the link is wrong. Open your name at the top right to pick another one from the report history.</p></EmptyState></Shell>; }
  const run = data.run, dq = visibleIssues(role, data.dq);

  if (run.status === 'running') return (
    <Shell runs={runs} latest={latest} run={run} view={view} tab={tab}>
      <AutoRefresh active />
      <RunningState label={run.period_label} />
    </Shell>
  );
  if (run.status === 'failed' && !run.metrics) return (
    <Shell runs={runs} latest={latest} run={run} view={view} tab={tab}>
      <ReadyToast runId={run.id} status={run.status} />
      <EmptyState tone="crit" title="This report could not be made">
        <p>{run.status_detail ?? 'Something went wrong while making it.'}</p>
        <p className="mut small">Run it again. If it keeps failing, an admin should check the n8n execution log.</p>
      </EmptyState>
    </Shell>
  );

  const notes = [...new Set([run.status_detail, run.comparison_note, ...(run.dq_summary?.notes ?? []), run.dq_summary?.truncated].filter(Boolean) as string[])];
  const showNotice = (view === 'overview' && tab === 'summary') || run.status !== 'completed';

  return (
    <Shell runs={runs} latest={latest} run={run} view={view} tab={tab} badges={badgesFor(run, dq)} tabBadges={tabBadgesFor(view, run, dq)}
      tabAside={isDept(view) ? <SourcePill dept={view} health={run.source_health ?? undefined} /> : undefined}>
      <ReadyToast runId={run.id} status={run.status} />
      {showNotice && <Notice tone={run.status === 'partial' || run.status === 'failed' ? 'warn' : 'info'} items={notes} />}
      <View view={view} tab={tab} run={run} dq={dq} role={role} />
    </Shell>
  );
}

/** Only the selected view and tab are fetched and rendered, so each page stays light. */
async function View({ view, tab, run, dq, role }: { view: ViewKey; tab: string; run: ReportRun; dq: DqIssue[]; role: Role }) {
  const ai = run.insights;
  if (isDept(view)) {
    const allowed = canSeeRecords(role, view);
    const records = tab === 'records' && allowed ? await getCleanSource(run.id, DEPT_META[view].sourceKey).catch(() => []) : undefined;
    const answers = tab === 'quality' ? await listAnswers() : undefined;
    return <DeptPage dept={view} tab={tab as DeptTab} run={run} dq={dq} records={records} canSeeRecords={allowed} wholeReport={seesWholeReport(role)} role={role} answers={answers} />;
  }
  switch (view) {
    case 'risks':
      return tab === 'actions' ? <ActionCentre actions={ai?.recommended_actions ?? []} /> : <RiskMonitor risks={ai?.risks_and_anomalies ?? []} />;
    case 'quality':
      return tab === 'log'
        ? (
          <section className="panel" aria-label="Issue log">
            <div className="panel-head"><h2>Every problem found</h2><p className="mut">Each problem found in the data, and what was done about it. Select a row to see all of it.</p></div>
            <ExplorerTable rows={dq} cols={ISSUE_COLS} filters={[{ key: 'severity', label: 'Severities' }, { key: 'department', label: 'Departments' }, { key: 'issue_type', label: 'Issue types' }]}
              idKey="record_id" noun={['problem', 'problems']} empty="No problems found in the data." />
          </section>
        )
        : <DataQuality run={run} dq={dq} role={role} answers={await listAnswers()} />;
    default:
      return tab === 'scorecard'
        ? <HeadlineMetrics metrics={run.metrics!} prev={run.previous_metrics} run={run} />
        : <ExecutiveSummary run={run} dq={dq} />;
  }
}

/** Small counts in the sidebar so problems are visible from any view. */
function badgesFor(run: ReportRun, dq: DqIssue[]): Badges {
  const risks = run.insights?.risks_and_anomalies ?? [];
  const high = risks.filter(r => r.severity === 'high').length;
  const issues = run.dq_summary?.total_issues ?? dq.length;
  const b: Badges = {};
  if (risks.length) b.risks = { text: String(risks.length), tone: high ? 'crit' : 'warn' };
  if (issues) b.quality = { text: String(issues), tone: dq.some(i => i.severity === 'error') ? 'crit' : 'neutral' };
  for (const d of DEPTS) {
    const h = run.source_health?.[DEPT_META[d].sourceKey];
    if (!run.metrics?.[d] || (h && h.status !== 'ok')) b[d] = { text: '!', tone: 'warn' };
  }
  return b;
}

/** Counts on the tabs themselves, so a reader sees where the risks and issues are before opening a tab. */
function tabBadgesFor(view: ViewKey, run: ReportRun, dq: DqIssue[]): TabBadges {
  const b: TabBadges = {};
  if (isDept(view)) {
    const { risks } = deptInsights(view, run.insights);
    if (risks.length) b.insights = { text: String(risks.length), tone: risks.some(r => r.severity === 'high') ? 'crit' : 'warn' };
    const issues = deptIssues(view, dq);
    if (issues.length) b.quality = { text: String(issues.length), tone: issues.some(i => i.severity === 'error') ? 'crit' : 'neutral' };
  } else if (view === 'risks') {
    const r = run.insights?.risks_and_anomalies ?? [], a = run.insights?.recommended_actions ?? [];
    if (r.length) b.risks = { text: String(r.length), tone: r.some(x => x.severity === 'high') ? 'crit' : 'warn' };
    if (a.length) b.actions = { text: String(a.length), tone: 'neutral' };
  } else if (view === 'quality' && dq.length) {
    b.log = { text: String(dq.length), tone: dq.some(i => i.severity === 'error') ? 'crit' : 'neutral' };
  }
  return b;
}
