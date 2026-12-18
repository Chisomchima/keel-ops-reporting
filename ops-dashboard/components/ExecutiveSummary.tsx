import { change } from '@/lib/format';
import { DEPT_META, KPIS, valueOf, type Dept } from '@/lib/kpis';
import { isOpen, type DqIssue, type ReportRun } from '@/lib/types';
import { viewHref } from '@/lib/views';
import { Prose, SEVERITY_TONE, SOURCE_TONE, StatusDot } from './ui';

const SOURCE_LABEL: Record<string, string> = {
  claude: 'Written by AI (Claude)', claude_fallback_model: 'Written by the backup AI model', cache: 'Reused from an earlier report with the same numbers', rule_based: 'Written by fixed rules: the AI was not available',
};
const SRC_NAMES: Record<string, string> = { sales: 'Sales', projects: 'Delivery', people: 'People' };
const SRC_STATUS: Record<string, string> = { degraded: 'fewer rows than usual', empty: 'no rows', unavailable: 'could not be read', partial: 'only partly read' };

// Split prose into sentences without breaking on decimals ("60.5%") or abbreviations like "vs."
function sentences(t: string) {
  return t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z“"(])/).filter(Boolean);
}

/** Metrics that moved in the right direction vs the previous period, largest relative move first. Calculated, not AI. */
function improvements(run: ReportRun) {
  const m = run.metrics, p = run.previous_metrics;
  if (!m || !p) return [];
  const out: { dept: Dept; label: string; now: string; text: string; mag: number }[] = [];
  (['sales', 'delivery', 'people'] as Dept[]).forEach(d => {
    const cur = m[d], prev = p[d];
    if (!cur || !prev) return;
    for (const k of KPIS[d]) {
      if (k.polarity === 'none') continue;
      const c = change(valueOf(cur, k.key), valueOf(prev, k.key), k.kind === 'rate' ? 'rate' : 'count', k.polarity, k.f);
      if (c && c.tone === 'good' && c.dir !== 'new') out.push({ dept: d, label: k.label, now: k.f(valueOf(cur, k.key)), text: `${c.text} from ${k.f(valueOf(prev, k.key))}`, mag: c.magnitude });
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
  const g = run.grounding;
  const totalIssues = run.dq_summary?.total_issues ?? dq.length;

  const review = (run.dq_summary?.needs_review ?? []).filter(isOpen);
  const badSources = sources.filter(([, h]) => h.status !== 'ok');

  return (<>
    <section className="panel exec" aria-labelledby="h-exec">
      <div className="exec-top">
        <h2 id="h-exec">In short</h2>
        {run.insights_source && <span className={`ai-src ${run.insights_source}`}>{SOURCE_LABEL[run.insights_source] ?? run.insights_source}</span>}
      </div>
      {lead ? <Prose className="exec-lead" text={lead} /> : <p className="exec-lead mut">No summary was written for this report.</p>}
      {rest.length > 0 && <Prose className="exec-body" text={rest.join(' ')} />}
      {g && g.numbers_checked > 0 && (
        <p className={`grounding ${g.unverified.length ? 'warn' : ''}`}>
          {g.unverified.length
            ? <>Check before quoting: we could not find {g.unverified.join(', ')} in the worked-out numbers.</>
            : <>{g.numbers_checked === 1 ? 'The one number' : `All ${g.numbers_checked} numbers`} in this summary match the worked-out figures.</>}
        </p>
      )}
      <ul className="signals" aria-label="At a glance">
        <li>
          <span className="sig-k">Things to watch</span>
          {risks.length === 0 ? <StatusDot tone="good">None</StatusDot> : (<span className="sig-v">
            {sev('high') > 0 && <StatusDot tone="crit">{sev('high')} high</StatusDot>}
            {sev('medium') > 0 && <StatusDot tone="warn">{sev('medium')} medium</StatusDot>}
            {sev('low') > 0 && <StatusDot tone="neutral">{sev('low')} low</StatusDot>}
          </span>)}
        </li>
        <li>
          <span className="sig-k">Data sources</span>
          {sources.length === 0 ? <span className="mut">Not recorded</span>
            : badSources.length === 0 ? <StatusDot tone="good">All {sources.length} read</StatusDot>
            : <span className="sig-v">{badSources.map(([k, h]) => <StatusDot key={k} tone={SOURCE_TONE[h.status] ?? 'warn'}>{SRC_NAMES[k] ?? k}: {(SRC_STATUS[h.status] ?? h.status)}</StatusDot>)}</span>}
        </li>
        <li>
          <span className="sig-k">Data checks</span>
          {totalIssues === 0 ? <StatusDot tone="good">No problems</StatusDot>
            : <a href={viewHref(run.id, 'quality')}><StatusDot tone={dq.some(i => i.severity === 'error') ? 'crit' : 'warn'}>{totalIssues} {totalIssues === 1 ? 'problem' : 'problems'} found</StatusDot></a>}
        </li>
      </ul>
    </section>

    {review.length > 0 && (
      <a className="callout" href={viewHref(run.id, 'quality')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7" r="3" /><path d="M4 17c.9-3 3.2-4.5 6-4.5s5.1 1.5 6 4.5" /></svg>
        <span><b>{review.length} {review.length === 1 ? 'thing needs' : 'things need'} a decision from someone at Koya.</b> We didn&rsquo;t guess: {review.slice(0, 2).map(r => r.title.charAt(0).toLowerCase() + r.title.slice(1)).join(', ')}{review.length > 2 ? ' and more' : ''}.</span>
        <span className="more">Review →</span>
      </a>
    )}

    <section className="panel" aria-label="What changed">
      <div className="exec-grid">
        <div className="exec-col">
          <h3>What got better</h3>
          {wins.length ? (
            <ul className="mini-list">{wins.map(w => (
              <li key={w.dept + w.label}><span className="ml-main">{w.label}: <b className="tnum">{w.now}</b></span>
                <span className="ml-sub"><span className="chg good"><span>{w.text}</span></span> · {DEPT_META[w.dept].title}</span></li>))}
            </ul>
          ) : <p className="empty-line">{run.previous_metrics ? 'Nothing improved compared with before.' : 'There is no earlier period to compare with.'}</p>}
          <p className="fine">Worked out from the numbers, not written by AI.</p>
        </div>
        <div className="exec-col">
          <h3>Things to watch</h3>
          {topRisks.length ? (
            <ul className="mini-list">{topRisks.map((r, i) => (
              <li key={i}><span className="ml-main"><StatusDot tone={SEVERITY_TONE[r.severity]} />{r.title}</span>
                <span className="ml-sub">{r.department} · {r.severity}</span></li>))}
            </ul>
          ) : <p className="empty-line">Nothing worrying stood out.</p>}
          {risks.length > topRisks.length && <a className="more" href={viewHref(run.id, 'risks')}>All {risks.length} →</a>}
        </div>
        <div className="exec-col priority">
          <h3>Most important next step</h3>
          {priority ? (<>
            <p className="prio-action">{priority.action}</p>
            <p className="ml-sub">{priority.owner} · {priority.priority === 'now' ? 'Do now' : priority.priority === 'next' ? 'Do next' : 'Later'}</p>
            <a className="more" href={viewHref(run.id, 'risks', 'actions')}>All {actions.length} suggested actions →</a>
          </>) : <p className="empty-line">No actions suggested this time.</p>}
        </div>
      </div>
    </section>
  </>);
}
