import Link from 'next/link';
import { DEPT_META, KPIS, valueOf, type Dept, type KpiDef } from '@/lib/kpis';
import { fmt } from '@/lib/format';
import type { Metrics, TrendPoint } from '@/lib/types';
import { viewHref } from '@/lib/views';
import { Delta, Sparkline } from './ui';

type Props = { metrics: Metrics; prev: Metrics | null; trend: TrendPoint[] | null; runId: string };

function sub(dept: Dept, key: string, cur: object): string | null {
  // Small factual context lines under a few headline numbers (taken from the same run's metrics)
  const v = (k: string) => valueOf(cur, k) as number | null | undefined;
  if (dept === 'delivery' && key === 'active_projects') return `${fmt.num(v('blocked_projects'))} blocked · ${fmt.num(v('overdue_active_projects'))} past due`;
  if (dept === 'delivery' && key === 'budget_variance' && v('budget_variance_pct') != null) return `${fmt.pct(v('budget_variance_pct'))} of budget`;
  if (dept === 'people' && key === 'active_headcount') return `from ${fmt.num(v('headcount_at_start'))} at period start`;
  if (dept === 'people' && key === 'new_hires') return `${fmt.num(v('exits'))} ${v('exits') === 1 ? 'exit' : 'exits'} in the same period`;
  if (dept === 'sales' && key === 'win_rate' && (cur as { early_results?: boolean }).early_results === true) return `Early: ${fmt.num(v('open_deals'))} of ${fmt.num(v('total_leads'))} leads still open`;
  if (dept === 'people' && key === 'attrition_rate' && v('attrition_rate') != null) return `${fmt.num(v('exits'))} of ${fmt.num(v('headcount_at_start'))} people`;
  if (dept === 'sales' && key === 'pipeline_value') return `${fmt.num(v('open_deals'))} open deals`;
  return null;
}

function HeadlineMetric({ dept, def, cur, prev, trend }: { dept: Dept; def: KpiDef; cur: object; prev: object | null | undefined; trend: TrendPoint[] | null }) {
  const value = valueOf(cur, def.key);
  const spark = def.trend && trend && trend.length >= 3 ? trend.map(t => t[def.trend!] as number | null) : null;
  const s = sub(dept, def.key, cur);
  return (
    <div className="hm" title={def.hint}>
      <div className="hm-label">{def.label}</div>
      <div className="hm-row">
        <div className="hm-value tnum">{def.f(value)}</div>
        {spark && <Sparkline values={spark} label={def.label} />}
      </div>
      <Delta value={value} prev={prev === null ? undefined : valueOf(prev, def.key)} f={def.f} rate={def.kind === 'rate'} polarity={def.polarity} />
      {s && <div className="hm-sub">{s}</div>}
    </div>
  );
}

/** The scoreboard: three headline numbers per department, side by side. */
export function HeadlineMetrics({ metrics, prev, trend, runId }: Props) {
  return (
    <section className="headline panel" aria-labelledby="h-kpis">
      <h2 id="h-kpis" className="sr-only">Headline metrics</h2>
      {(['sales', 'delivery', 'people'] as Dept[]).map(d => {
        const cur = metrics[d];
        return (
          <div key={d} className="hl-col">
            <Link className="hl-dept" href={viewHref(runId, d)}>{DEPT_META[d].title}<span aria-hidden="true"> →</span></Link>
            {cur
              ? KPIS[d].filter(k => k.headline).map(k => <HeadlineMetric key={k.key} dept={d} def={k} cur={cur} prev={prev ? prev[d] : null} trend={trend} />)
              : <p className="empty-line">Source unavailable for this run, so no figures are shown.</p>}
          </div>
        );
      })}
    </section>
  );
}

/** A department's scorecard: its headline numbers as large cards, then every other KPI in a compact grid. */
export function KpiCards({ dept, cur, prev, trend }: { dept: Dept; cur: object; prev: object | null | undefined; trend: TrendPoint[] | null }) {
  return (<>
    <section className="kpi-cards" aria-label="Headline metrics">
      {KPIS[dept].filter(k => k.headline).map(k => (
        <div key={k.key} className="panel kpi-card"><HeadlineMetric dept={dept} def={k} cur={cur} prev={prev} trend={trend} /></div>
      ))}
    </section>
    <section className="panel" aria-labelledby="h-more">
      <div className="panel-head"><h2 id="h-more">All metrics</h2><span className="mut">Compared with the previous period of the same length. Hover a metric for its definition.</span></div>
      <MetricGrid dept={dept} cur={cur} prev={prev} />
    </section>
  </>);
}

/** Compact, typography-led grid for a department's secondary metrics. */
export function MetricGrid({ dept, cur, prev }: { dept: Dept; cur: object; prev: object | null | undefined }) {
  return (
    <dl className="mgrid">
      {KPIS[dept].filter(k => !k.headline).map(def => {
        const value = valueOf(cur, def.key);
        return (
          <div key={def.key} className="mg" title={def.hint}>
            <dt>{def.label}</dt>
            <dd>
              <span className="mg-value tnum">{def.f(value)}</span>
            </dd>
            <dd className="mg-delta"><Delta value={value} prev={prev == null ? undefined : valueOf(prev, def.key)} f={def.f} rate={def.kind === 'rate'} polarity={def.polarity} /></dd>
          </div>
        );
      })}
    </dl>
  );
}
