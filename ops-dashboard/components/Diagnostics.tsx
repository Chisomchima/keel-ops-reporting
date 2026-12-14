import { fmt, modelName, NA } from '@/lib/format';
import type { DqIssue, ReportRun, SourceHealth } from '@/lib/types';
import type { ExplorerCol } from './ExplorerTable';
import { DataTable, SEVERITY_TONE, SOURCE_TONE, StatusDot } from './ui';

const SRC: Record<string, { name: string; system: string }> = {
  sales: { name: 'Sales', system: 'Google Sheets' }, projects: { name: 'Project Delivery', system: 'Airtable' }, people: { name: 'People Ops', system: 'People API' },
};
const SEV_RANK: Record<string, number> = { error: 0, warning: 1, info: 2 };
const INSIGHT_SRC: Record<string, string> = {
  claude: 'Claude', claude_fallback_model: 'Fallback model', cache: 'Cached analysis (no new cost)', rule_based: 'Rule-based (AI unavailable)',
};

/** Columns for any issue log (the Data quality view and each department's Data quality tab). */
export const ISSUE_COLS: ExplorerCol[] = [
  { key: 'severity', label: 'Severity', kind: 'severity' }, { key: 'department', label: 'Department' }, { key: 'record_id', label: 'Record' },
  { key: 'field', label: 'Field', muted: true }, { key: 'issue_type', label: 'Issue' }, { key: 'detail', label: 'Value' },
  { key: 'action', label: 'Action taken', muted: true }, { key: 'source', label: 'Source', detailOnly: true },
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
        <div className="dq-stat"><span className="tnum">{fmt.num(issues.length)}</span><span>{issues.length === 1 ? 'issue' : 'issues'} logged{records != null && <> on <b className="tnum">{fmt.num(records)}</b> records</>}</span></div>
        <div className="dq-sev">
          {(['error', 'warning', 'info'] as const).map(s => <StatusDot key={s} tone={SEVERITY_TONE[s]}><span className="tnum">{bySev[s] ?? 0}</span> {s}</StatusDot>)}
        </div>
        {groups.length > 0 && (
          <div className="dq-groups">
            <DataTable caption="Issues by type" rows={groups} cols={[{ h: 'Severity', k: 'severity' }, { h: 'Department', k: 'department' }, { h: 'Issue', k: 'issue' }, { h: 'Count', k: 'count', f: fmt.num, num: true }]} />
          </div>
        )}
      </section>
      <section className="panel" aria-label="Source health">
        <div className="panel-head"><h2>Source health</h2></div>
        <ul className="sources">
          {sources.length === 0 ? <li className="mut">Source health not recorded.</li> : sources.map(([k, h]) => (
            <li key={k} title={h.detail}>
              <StatusDot tone={SOURCE_TONE[h.status] ?? 'warn'}><b>{SRC[k]?.system ?? k}</b></StatusDot>
              <span className="mut tnum">{fmt.num(h.rows)} rows · {h.status}</span>
              {h.detail && <span className="src-detail">{h.detail}</span>}
            </li>))}
        </ul>
      </section>
    </div>
  );
}

/** Data quality view, Summary tab: what affects confidence in the report, in plain language first. */
export function DataQuality({ run, dq }: { run: ReportRun; dq: DqIssue[] }) {
  const ai = run.insights?.data_quality_warnings ?? [];
  const calc = run.dq_summary?.metric_warnings ?? [];
  const records = run.dq_summary?.records_with_issues ? Object.values(run.dq_summary.records_with_issues).reduce((a, b) => a + b, 0) : null;
  return (<>
    {(ai.length > 0 || calc.length > 0) && (
      <section className="panel" aria-labelledby="h-conf">
        <div className="panel-head"><h2 id="h-conf">What affects confidence</h2></div>
        <div className="dq-warnings">
          {ai.length > 0 && (<>
            <h3>Warnings raised in the analysis</h3>
            <ul className="warn-list">{ai.map((w, i) => <li key={i}><StatusDot tone="warn" />{w}</li>)}</ul>
          </>)}
          {calc.length > 0 && (<>
            <h3>Calculation notes</h3>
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
      <h3>This run</h3>
      <dl className="kv">
        <div><dt>Model</dt><dd>{modelName(run.model)}{run.requested_model && run.model && run.requested_model !== run.model ? <span className="mut"> (requested {modelName(run.requested_model)})</span> : ''}</dd></div>
        <div><dt>Insights from</dt><dd>{run.insights_source ? INSIGHT_SRC[run.insights_source] ?? run.insights_source : NA}{run.ai_error && <span className="mut"> · {run.ai_error}</span>}</dd></div>
        <div><dt>Tokens in / out</dt><dd className="tnum">{fmt.num(run.input_tokens)} / {fmt.num(run.output_tokens)}</dd></div>
        <div><dt>AI cost</dt><dd className="tnum">${Number(run.cost_usd ?? 0).toFixed(4)}</dd></div>
        <div><dt>Run time</dt><dd className="tnum">{run.latency_ms != null ? (run.latency_ms / 1000).toFixed(1) + ' s' : NA}</dd></div>
        {loaded && <div><dt>Rows loaded</dt><dd className="tnum">{Object.entries(loaded).map(([k, v]) => `${SRC[k]?.name ?? k} ${v}`).join(' · ')}</dd></div>}
        <div><dt>Reference date</dt><dd className="tnum">{run.reference_date}</dd></div>
        <div><dt>Run ID</dt><dd className="mono">{run.id}</dd></div>
      </dl>
      <h3>Methodology</h3>
      <dl className="kv">
        <div><dt>Marketing spend</dt><dd>{run.metrics?.sales?.marketing_spend_basis ?? NA}</dd></div>
        {run.dq_summary?.spend_mode && <div><dt>Spend mode</dt><dd>{run.dq_summary.spend_mode.replace(/_/g, ' ')}</dd></div>}
        <div><dt>Comparison</dt><dd>{run.previous_start ? `${run.previous_start} to ${run.previous_end}: the equal-length window immediately before.` : run.comparison_note ?? 'None.'}</dd></div>
        <div><dt>Rates</dt><dd>Changes in rates are shown in percentage points; other changes are relative to the previous value.</dd></div>
      </dl>
    </div>
  );
}
