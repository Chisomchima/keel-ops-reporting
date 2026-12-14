import { change } from '@/lib/format';
import { DEPT_META, KPIS, valueOf, type Dept } from '@/lib/kpis';
import type { DqIssue, ReportRun } from '@/lib/types';
import { viewHref } from '@/lib/views';
import { Prose, SEVERITY_TONE, SOURCE_TONE, StatusDot } from './ui';

const SOURCE_LABEL: Record<string, string> = {
  claude: 'Written by Claude', claude_fallback_model: 'Written by the fallback model', cache: 'Reused analysis (identical data, no new cost)', rule_based: 'Rule-based summary (AI unavailable)',
};
const SRC_NAMES: Record<string, string> = { sales: 'Sales', projects: 'Delivery', people: 'People' };

// Split prose into sentences without breaking on decimals ("60.5%") or abbreviations like "vs."
function sentences(t: string) {
  return t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z“"(])/).filter(Boolean);
}

/** Metrics that moved in the right direction vs the previous period, largest relative move first. Calculated, not AI. */
function improvements(run: ReportRun) {
  const m = run.metrics, p = run.previous_metrics;
  if (!m || !p) return [];
  const out: { dept: Dept; label: string; now: string; text: string; dir: string; mag: number }[] = [];
  (['sales', 'delivery', 'people'] as Dept[]).forEach(d => {
    const cur = m[d], prev = p[d];
    if (!cur || !prev) return;
    for (const k of KPIS[d]) {
      if (k.polarity === 'none') continue;
      const c = change(valueOf(cur, k.key), valueOf(prev, k.key), k.kind === 'rate' ? 'rate' : 'count', k.polarity);
      if (c && c.tone === 'good' && c.dir !== 'new') out.push({ dept: d, label: k.label, now: k.f(valueOf(cur, k.key)), text: c.text, dir: c.dir, mag: c.magnitude });
    }
  });
  return out.sort((a, b) => b.mag - a.mag).slice(0, 3);
}

export default function ExecutiveSummary({ run, dq }: { run: ReportRun; dq: DqIssue[] }) {
  const ai = run.insights;
  const parts = sentences(ai?.executive_summary ?? '');
  const [lead, ...rest] = parts;
  const risks = ai?.risks_and_anomalies ?? [];
  const order = { high: 0, medium: 1, low: 2 } as const;
  const topRisks = [...risks].sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 3);
  const actions = ai?.recommended_actions ?? [];
  const priority = actions.find(a => a.priority === 'now') ?? actions[0];
  const wins = improvements(run);
  const sev = (s: string) => risks.filter(r => r.severity === s).length;
  const sources = Object.entries(run.source_health ?? {});
  const okSources = sources.filter(([, h]) => h.status === 'ok').length;
  const g = run.grounding;
  const totalIssues = run.dq_summary?.total_issues ?? dq.length;

  return (
    <section className="exec panel" aria-labelledby="h-exec">
      <div className="exec-main">
        <div className="eyebrow">Executive summary
          {run.insights_source && <span className={`ai-src ${run.insights_source}`}>{SOURCE_LABEL[run.insights_source] ?? run.insights_source}</span>}
        </div>
        <h2 id="h-exec" className="sr-only">Executive summary</h2>
        {lead ? <Prose className="exec-lead" text={lead} /> : <p className="exec-lead mut">No summary was produced for this run.</p>}
        {rest.length > 0 && <Prose className="exec-body" text={rest.join(' ')} />}
        {g && g.numbers_checked > 0 && (
          <p className={`grounding ${g.unverified.length ? 'warn' : ''}`}>
            {g.unverified.length
              ? <>Check before quoting: {g.unverified.join(', ')} could not be matched to the calculated metrics.</>
              : <>{g.numbers_checked === 1 ? 'The one figure' : `All ${g.numbers_checked} figures`} quoted above match the calculated metrics.</>}
          </p>
        )}
      </div>

      <aside className="exec-signals" aria-label="Operational signals">
        <div className="eyebrow">Operational signals</div>
        <ul>
          <li>
            <span className="sig-k">Risks flagged</span>
            <span className="sig-v">
              {risks.length === 0 ? <StatusDot tone="good">None</StatusDot> : (<>
                {sev('high') > 0 && <StatusDot tone="crit">{sev('high')} high</StatusDot>}
                {sev('medium') > 0 && <StatusDot tone="warn">{sev('medium')} medium</StatusDot>}
                {sev('low') > 0 && <StatusDot tone="neutral">{sev('low')} low</StatusDot>}
              </>)}
            </span>
          </li>
          <li>
            <span className="sig-k">Data sources</span>
            <span className="sig-v">
              {sources.length === 0 ? <span className="mut">Not recorded</span>
                : okSources === sources.length ? <StatusDot tone="good">All {sources.length} healthy</StatusDot>
                : sources.filter(([, h]) => h.status !== 'ok').map(([k, h]) => <StatusDot key={k} tone={SOURCE_TONE[h.status] ?? 'warn'}>{SRC_NAMES[k] ?? k} {h.status}</StatusDot>)}
            </span>
          </li>
          <li>
            <span className="sig-k">Data quality</span>
            <span className="sig-v">{totalIssues === 0 ? <StatusDot tone="good">No issues</StatusDot>
              : <a href={viewHref(run.id, 'quality')}><StatusDot tone={dq.some(i => i.severity === 'error') ? 'crit' : 'warn'}>{totalIssues} {totalIssues === 1 ? 'issue' : 'issues'} logged</StatusDot></a>}</span>
          </li>
        </ul>
      </aside>

      <div className="exec-grid">
        <div className="exec-col">
          <h3>Improved vs previous period</h3>
          {wins.length ? (
            <ul className="mini-list">{wins.map(w => (
              <li key={w.dept + w.label}><span className="ml-main">{w.label} <b className="tnum">{w.now}</b></span>
                <span className="ml-sub"><span className="delta good"><span aria-hidden="true">{w.dir === 'up' ? '↑' : '↓'}</span> {w.text}</span> · {DEPT_META[w.dept].title}</span></li>))}
            </ul>
          ) : <p className="empty-line">{run.previous_metrics ? 'No metric improved against the previous period.' : 'No comparison period for this report.'}</p>}
          <p className="fine">Calculated from the metrics, not written by the AI.</p>
        </div>
        <div className="exec-col">
          <h3>Needs attention</h3>
          {topRisks.length ? (
            <ul className="mini-list">{topRisks.map((r, i) => (
              <li key={i}><span className="ml-main"><StatusDot tone={SEVERITY_TONE[r.severity]} />{r.title}</span>
                <span className="ml-sub">{r.department} · {r.severity}</span></li>))}
            </ul>
          ) : <p className="empty-line">No meaningful risks identified.</p>}
          {risks.length > topRisks.length && <a className="more" href={viewHref(run.id, 'risks')}>All {risks.length} risks →</a>}
        </div>
        <div className="exec-col priority">
          <h3>Top management priority</h3>
          {priority ? (<>
            <p className="prio-action">{priority.action}</p>
            <p className="ml-sub">{priority.owner} · {priority.priority === 'now' ? 'Act now' : priority.priority === 'next' ? 'Next' : 'Later'}</p>
            <a className="more" href={viewHref(run.id, 'risks', 'actions')}>All {actions.length} actions →</a>
          </>) : <p className="empty-line">No actions recommended this period.</p>}
        </div>
      </div>
    </section>
  );
}
