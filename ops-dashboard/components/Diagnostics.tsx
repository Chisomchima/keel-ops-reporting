import { dateRange, fmt, modelName, NA } from '@/lib/format';
import { canAnswer, whoCanAnswer } from '@/lib/access';
import type { Role } from '@/lib/roles';
import { isOpen, reviewKey, type DqIssue, type DuplicateSummary, type LiveAnswer, type ReportRun, type ReviewItem, type SourceHealth } from '@/lib/types';
import AnswerForm from './AnswerForm';
import type { ExplorerCol } from './ExplorerTable';
import { DataTable, Illustration, SEVERITY_LABEL, SEVERITY_TONE, SOURCE_LABEL, SOURCE_TONE, StatusDot } from './ui';

const SRC: Record<string, { name: string; system: string }> = {
  sales: { name: 'Sales', system: 'Google Sheets' }, projects: { name: 'Project Delivery', system: 'Airtable' }, people: { name: 'People Ops', system: 'People API' },
};
const SEV_RANK: Record<string, number> = { error: 0, warning: 1, info: 2 };
const INSIGHT_SRC: Record<string, string> = {
  claude: 'Claude (AI)', claude_fallback_model: 'The backup AI model', cache: 'Reused from an earlier report with the same numbers (no new cost)', rule_based: 'Fixed rules, because the AI was not available',
};

/** Columns for any issue log (the Data quality view and each department's Data quality tab). */
export const ISSUE_COLS: ExplorerCol[] = [
  { key: 'severity', label: 'How serious', kind: 'severity' }, { key: 'department', label: 'Department' }, { key: 'record_id', label: 'Record' },
  { key: 'field', label: 'Column', muted: true }, { key: 'issue_type', label: 'Problem' }, { key: 'detail', label: 'What we found' },
  { key: 'action', label: 'What we did', muted: true }, { key: 'source', label: 'Source', detailOnly: true },
];

/** Count, severity split and source health for a set of issues. Used for the whole run and per department. */
export function IssueSummary({ issues, health, records }: { issues: DqIssue[]; health?: SourceHealth; records?: number | null }) {
  const bySev = issues.reduce<Record<string, number>>((a, i) => { a[i.severity] = (a[i.severity] ?? 0) + 1; return a; }, {});
  const groups = Object.entries(issues.reduce<Record<string, number>>((acc, i) => {
    const k = `${i.severity}|${i.department}|${i.issue_type}`; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {}))
    .map(([k, count]) => { const [severity, department, issue] = k.split('|'); return { severity, department, issue: issue.replace(/_/g, ' '), count }; })
    .sort((a, b) => (SEV_RANK[a.severity] ?? 3) - (SEV_RANK[b.severity] ?? 3) || b.count - a.count);
  const sources = Object.entries(health ?? {});
  return (
    <div className="split">
      <section className="panel" aria-label="Issues found">
        <div className="panel-head"><h2>Problems found in the data</h2></div>
        <div className="dq-stat"><span className="tnum">{fmt.num(issues.length)}</span><span>{issues.length === 1 ? 'problem' : 'problems'} found{records != null && <> across <b className="tnum">{fmt.num(records)}</b> records</>}</span></div>
        <div className="dq-sev">
          {(['error', 'warning', 'info'] as const).map(s => <StatusDot key={s} tone={SEVERITY_TONE[s]}><span className="tnum">{bySev[s] ?? 0}</span> {SEVERITY_LABEL[s].toLowerCase()}</StatusDot>)}
        </div>
        <p className="mut small">Serious: needs fixing before you rely on the figures it touches. Check: worth a look. Note: for information only. Each row in the full list says exactly what was done.</p>
        {issues.length === 0 && <div className="empty-illo"><Illustration name="all-checked" size={150} /><p className="empty-line">No problems found in this data.</p></div>}
        {groups.length > 0 && (
          <div className="dq-groups">
            <DataTable caption="Problems by type" rows={groups.map(g => ({ ...g, severity: SEVERITY_LABEL[g.severity] ?? g.severity }))} cols={[{ h: 'How serious', k: 'severity' }, { h: 'Department', k: 'department' }, { h: 'Problem', k: 'issue' }, { h: 'Records', k: 'count', f: fmt.num, num: true }]} />
          </div>
        )}
      </section>
      <section className="panel" aria-label="Source health">
        <div className="panel-head"><h2>Where the data comes from</h2></div>
        <ul className="sources">
          {sources.length === 0 ? <li className="mut">Not recorded for this report.</li> : sources.map(([k, h]) => (
            <li key={k} title={h.detail}>
              <StatusDot tone={SOURCE_TONE[h.status] ?? 'warn'}><b>{SRC[k]?.system ?? k}</b></StatusDot>
              <span className="mut tnum">{fmt.num(h.rows)} rows · {SOURCE_LABEL[h.status] ?? h.status}</span>
              {h.detail && <span className="src-detail">{h.detail}</span>}
            </li>))}
        </ul>
      </section>
    </div>
  );
}

/** How a saved answer reads in a sentence. */
function answerLabel(topic: string, answer: string) {
  return ({ DMY: 'Day first (03/04 = 3 April)', MDY: 'Month first (03/04 = 4 March)', monthly_repeated: 'One monthly budget, repeated on each lead row',
    per_record: 'A cost for each lead, added up', accept: 'Keep what the report did' } as Record<string, string>)[answer] ?? answer;
}
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Decisions the pipeline would not make on its own. Open ones can be answered here by whoever may answer them;
 *  an answer is used by the next report. Decided ones stay listed, with who decided and when. */
export function ReviewList({ items, role, answers = [] }: { items: ReviewItem[]; role?: Role; answers?: LiveAnswer[] }) {
  if (!items.length) return null;
  const open = items.filter(isOpen), decided = items.filter(r => !isOpen(r));
  const live = (r: ReviewItem) => answers.find(a => reviewKey(a) === reviewKey(r));
  const mayAnswer = (r: ReviewItem) => !!role && !!r.kind && canAnswer(role, r.department);   // older runs: no answer form
  const saved = (a: LiveAnswer) => <><b>{answerLabel(a.topic, a.answer)}</b>, by {a.answered_by} on {when(a.answered_at)}{a.note ? <>. Note: &ldquo;{a.note}&rdquo;</> : ''}</>;
  return (
    <section className="panel review" aria-labelledby="h-review">
      <div className="review-head">
        <div className="panel-head">
          <h2 id="h-review">Needs your decision <span className="count tnum">{open.length}</span></h2>
          <p className="mut">{open.length
            ? <>We don&rsquo;t guess when something in the data is unclear. Until someone answers, here is what the report does. An answer is used from the next report on.</>
            : <>Every question this report asked has an answer. The decisions are listed below.</>}</p>
        </div>
        <Illustration name={open.length ? 'action-required' : 'all-checked'} size={110} />
      </div>
      {open.length > 0 && (
        <ol className="review-list">
          {open.map((r, i) => {
            const a = live(r), pending = a && (r.kind !== 'records' || a.fingerprint === r.fingerprint);
            return (
              <li key={reviewKey(r) + i}>
                <div className="rv-head"><b>{r.title}</b><span className="dept-tag">{r.department}</span>{r.count != null && <span className="mut small tnum">{r.count} {r.count === 1 ? 'record' : 'records'}</span>}</div>
                {r.reopened && <p className="rv-reopened">{r.reopened}</p>}
                {r.count == null && <p className="mut small">{r.detail}</p>}
                <dl className="rv-body">
                  <div><dt>For now</dt><dd>{r.what_we_did}</dd></div>
                  <div><dt>Question</dt><dd>{r.question}</dd></div>
                </dl>
                {pending
                  ? <p className="rv-saved">Answered: {saved(a)}. The next report will use it.</p>
                  : !mayAnswer(r) && r.kind ? <p className="mut small">Waiting for {whoCanAnswer(r.department)} to answer.</p> : null}
                {mayAnswer(r) && <AnswerForm department={r.department} topic={r.topic} kind={r.kind!} fingerprint={r.fingerprint} seen={r.seen}
                  current={pending ? a.answer : undefined} canReopen={!!pending} label={pending ? 'Change the answer' : 'Answer this'} />}
              </li>
            );
          })}
        </ol>
      )}
      {decided.length > 0 && (
        <details className="rv-decided" open={!open.length}>
          <summary>Already decided <span className="count tnum">{decided.length}</span></summary>
          <ul className="review-list">
            {decided.map((r, i) => {
              const a = live(r), changed = !a ? 'reopened' : a.answer !== r.answer!.value || (r.kind === 'records' && a.fingerprint !== r.fingerprint) ? 'changed' : null;
              return (
                <li key={reviewKey(r) + i}>
                  <div className="rv-head"><b>{r.title}</b><span className="dept-tag">{r.department}</span></div>
                  <p className="small"><b>{r.answer!.label}</b>, by {r.answer!.by} on {when(r.answer!.at)}{r.answer!.note ? <>. Note: &ldquo;{r.answer!.note}&rdquo;</> : ''}</p>
                  <p className="mut small">{r.what_we_did}</p>
                  {changed === 'reopened' && <p className="rv-reopened">Since this report, someone asked for this to be decided again. The next report will ask it.</p>}
                  {changed === 'changed' && a && <p className="rv-saved">Changed since this report to {saved(a)}. The next report will use it.</p>}
                  {mayAnswer(r) && changed !== 'reopened' && <AnswerForm department={r.department} topic={r.topic} kind={r.kind!} fingerprint={r.fingerprint} seen={r.seen}
                    current={a?.answer} canReopen label="Change the answer" />}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Duplicates in one department's source: always shown, so "none" is a checked result, not a missing one. */
export function DuplicatesPanel({ label, source, summary, issues, rowsRead }: { label: string; source: string; summary?: DuplicateSummary; issues: DqIssue[]; rowsRead?: number }) {
  const rows = issues.filter(i => i.issue_type === 'duplicate_record' || i.issue_type === 'conflicting_duplicate');
  const exact = summary?.exact ?? rows.filter(i => i.issue_type === 'duplicate_record').length;
  const conflicting = summary?.conflicting ?? rows.filter(i => i.issue_type === 'conflicting_duplicate').length;
  const checked = summary?.rows_checked ?? rowsRead ?? null;
  const rule = summary?.rule ?? (label === 'People Ops' ? 'Only rows that are exactly the same are removed. The same ID can appear twice when someone is re-hired.'
    : 'Rows with the same ID. Identical rows are counted once; rows that differ go to Needs your decision.');
  return (
    <section className="panel" aria-labelledby={`h-dup-${label}`}>
      <div className="panel-head"><h2 id={`h-dup-${label}`}>Duplicates</h2><p className="mut">How we check {source}: {rule.charAt(0).toLowerCase() + rule.slice(1)}</p></div>
      {exact + conflicting === 0 ? (
        <p className="dup-none"><StatusDot tone="good" /><span>No duplicates found{checked != null && <> in the <b className="tnum">{fmt.num(checked)}</b> rows read</>}.</span></p>
      ) : (<>
        <ul className="dup-stats">
          <li><span className="tnum">{fmt.num(exact)}</span><span><b>{exact === 1 ? 'exact copy' : 'exact copies'}</b> of another row. Counted once, so the numbers are not affected.</span></li>
          <li className={conflicting ? 'warn' : ''}><span className="tnum">{fmt.num(conflicting)}</span><span><b>{conflicting === 1 ? 'ID appears' : 'IDs appear'} again with different details.</b> We used the first row. {conflicting > 0 && 'This is in Needs your decision above.'}</span></li>
        </ul>
        {checked != null && <p className="mut small">Out of {fmt.num(checked)} rows read from {source}.</p>}
        {rows.length > 0 ? (
          <DataTable caption="Duplicated records" rows={rows.map(i => ({ record: i.record_id, kind: i.issue_type === 'duplicate_record' ? 'Exact copy' : 'Different details', action: i.action }))}
            cols={[{ h: 'Record', k: 'record' }, { h: 'Kind', k: 'kind' }, { h: 'What we did', k: 'action' }]} />
        ) : <p className="mut small">Record IDs are hidden for your role.</p>}
      </>)}
    </section>
  );
}

/** Data quality view, Summary tab: what affects confidence in the report, in plain language first. */
export function DataQuality({ run, dq, role, answers }: { run: ReportRun; dq: DqIssue[]; role?: Role; answers?: LiveAnswer[] }) {
  const ai = run.insights?.data_quality_warnings ?? [];
  const calc = run.dq_summary?.metric_warnings ?? [];
  const records = run.dq_summary?.records_with_issues ? Object.values(run.dq_summary.records_with_issues).reduce((a, b) => a + b, 0) : null;
  const review = run.dq_summary?.needs_review ?? [];
  return (<>
    <ReviewList items={review} role={role} answers={answers} />
    {(ai.length > 0 || calc.length > 0) && (
      <section className="panel" aria-labelledby="h-conf">
        <div className="panel-head"><h2 id="h-conf">How far to trust these numbers</h2></div>
        <div className="dq-warnings">
          {ai.length > 0 && (<>
            <h3>Raised by the AI analysis</h3>
            <ul className="warn-list">{ai.map((w, i) => <li key={i}><StatusDot tone="warn" />{w}</li>)}</ul>
          </>)}
          {calc.length > 0 && (<>
            <h3>Raised while working out the numbers</h3>
            <ul className="warn-list">{calc.map((w, i) => <li key={i}><StatusDot tone="neutral" />{w}</li>)}</ul>
          </>)}
        </div>
      </section>
    )}
    <IssueSummary issues={dq} health={run.source_health ?? undefined} records={records} />
  </>);
}

/** Run metadata and methodology. Shown in the "Run details" modal from the report header. */
export function RunDetails({ run }: { run: ReportRun }) {
  const loaded = run.dq_summary?.records_loaded;
  return (
    <div className="run-details">
      <h3>This report</h3>
      <dl className="kv">
        <div><dt>AI model</dt><dd>{modelName(run.model)}{run.requested_model && run.model && run.requested_model !== run.model ? <span className="mut"> (requested {modelName(run.requested_model)})</span> : ''}</dd></div>
        <div><dt>Written by</dt><dd>{run.insights_source ? INSIGHT_SRC[run.insights_source] ?? run.insights_source : NA}{run.ai_error && <span className="mut"> · {run.ai_error}</span>}</dd></div>
        <div><dt>AI text read / written (tokens)</dt><dd className="tnum">{fmt.num(run.input_tokens)} / {fmt.num(run.output_tokens)}</dd></div>
        <div><dt>AI cost</dt><dd className="tnum">{Number(run.cost_usd ?? 0).toFixed(4)} US dollars</dd></div>
        <div><dt>Time taken</dt><dd className="tnum">{run.latency_ms != null ? (run.latency_ms / 1000).toFixed(1) + ' s' : NA}</dd></div>
        {loaded && <div><dt>Rows read</dt><dd className="tnum">{Object.entries(loaded).map(([k, v]) => `${SRC[k]?.name ?? k} ${v}`).join(' · ')}</dd></div>}
        <div><dt>Data ends on</dt><dd className="tnum">{run.reference_date}</dd></div>
        <div><dt>Report ID</dt><dd className="mono">{run.id}</dd></div>
      </dl>
      <h3>How the numbers are worked out</h3>
      <dl className="kv">
        <div><dt>Amounts</dt><dd>{run.dq_summary?.currency ? `In ${run.dq_summary.currency}.` : 'Shown as plain numbers: nobody has confirmed the currency yet.'}</dd></div>
      </dl>
      <dl className="kv">
        <div><dt>Marketing spend</dt><dd>{run.metrics?.sales?.marketing_spend_basis ?? NA}</dd></div>

        <div><dt>Compared with</dt><dd>{run.previous_start ? `${dateRange(run.previous_start, run.previous_end)}: ${run.period_key === 'ytd' ? 'the same months last year' : 'the same number of days just before this period'}.` : run.comparison_note ?? 'Nothing.'}</dd></div>
        <div><dt>Changes</dt><dd>A change in a percentage is shown in points (40% to 45% is up 5 points). Other changes show the actual difference (11 to 12 is up 1).</dd></div>
      </dl>
    </div>
  );
}
