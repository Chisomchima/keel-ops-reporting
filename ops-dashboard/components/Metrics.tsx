import Link from 'next/link';
import { contextLine, DEPT_META, KPIS, valueOf, type Dept, type KpiDef } from '@/lib/kpis';
import { change, dateRange, NA, pctChange, type Change } from '@/lib/format';
import type { Metrics, ReportRun } from '@/lib/types';
import { viewHref } from '@/lib/views';
import { ModalButton } from './Modal';
import { ChangeLine } from './ui';

/** What "before" means for this run, so every explanation can say it in words. */
export type Compare = { now: string; before: string | null; basis: string };
export function compareOf(run: ReportRun): Compare {
  const now = dateRange(run.period_start, run.period_end);
  if (!run.previous_start) return { now, before: null, basis: run.comparison_note ?? 'This report has no earlier period to compare with.' };
  const before = dateRange(run.previous_start, run.previous_end);
  const basis = run.period_key === 'ytd'
    ? `"Before" means the same months last year (${before}), so seasons are compared like for like.`
    : `"Before" means the same number of days just before this period (${before}).`;
  return { now, before, basis };
}

function verdictOf(c: Change | null) {
  if (!c) return null;
  if (c.dir === 'flat') return 'It has not changed.';
  if (c.tone === 'good') return 'So this counts as better.';
  if (c.tone === 'bad') return 'So this counts as worse.';
  return 'It is not judged as better or worse.';
}

/** The explanation behind one number: what it means, the sum, and how the change was judged. */
function Explain({ def, cur, prev, cmp }: { def: KpiDef; cur: object; prev: object | null | undefined; cmp: Compare }) {
  const value = valueOf(cur, def.key), before = prev == null ? undefined : valueOf(prev, def.key);
  const sum = def.sum?.(cur as never) ?? null;
  const c = change(value, before, def.kind === 'rate' ? 'rate' : 'count', def.polarity, def.f);
  const rel = def.kind === 'rate' ? null : pctChange(value, before);
  const verdict = verdictOf(c);
  return (
    <div className="explain">
      <section><h3>What it means</h3><p>{def.what}</p></section>
      <section><h3>How it is worked out</h3><p>{def.how}</p>{sum && <p className="ex-sum"><span>For this period</span>{sum}</p>}</section>
      <section>
        <h3>Compared with before</h3>
        <dl className="ex-compare">
          <div><dt>This period</dt><dd className="tnum">{def.f(value)}</dd><dd className="mut">{cmp.now}</dd></div>
          <div><dt>Before</dt><dd className="tnum">{before == null ? NA : def.f(before)}</dd><dd className="mut">{cmp.before ?? 'No earlier period'}</dd></div>
          {c && <div><dt>Change</dt><dd>{c.dir === 'flat' ? 'No change' : c.text}{rel != null && c.dir !== 'flat' ? <span className="mut"> ({(Math.abs(rel) * 100).toFixed(rel !== 0 && Math.abs(rel) < 0.1 ? 1 : 0)}% {c.dir === 'up' ? 'more' : 'less'})</span> : null}</dd></div>}
        </dl>
        <p className="mut small">{cmp.basis}</p>
        {def.why && <p>{def.why} {verdict}</p>}
      </section>
    </div>
  );
}

/** Info button that opens the explanation for one number. */
export function KpiInfo({ def, cur, prev, cmp, dept }: { def: KpiDef; cur: object; prev: object | null | undefined; cmp: Compare; dept: Dept }) {
  return (
    <ModalButton variant="info" label={`How "${def.label}" is worked out`} title={def.label} meta={`${DEPT_META[dept].title} · ${cmp.now}`}>
      <Explain def={def} cur={cur} prev={prev} cmp={cmp} />
    </ModalButton>
  );
}

/** One headline number: name and info button, the figure, the change in words and one fact. */
function Stat({ dept, def, cur, prev, cmp, big }: { dept: Dept; def: KpiDef; cur: object; prev: object | null | undefined; cmp: Compare; big?: boolean }) {
  const value = valueOf(cur, def.key);
  const ctx = contextLine(dept, def.key, cur);
  return (
    <div className={`stat${big ? ' big' : ''}`}>
      <div className="stat-label"><span>{def.label}</span><KpiInfo def={def} cur={cur} prev={prev} cmp={cmp} dept={dept} /></div>
      <div className="stat-value tnum">{def.f(value)}</div>
      <ChangeLine value={value} prev={prev == null ? undefined : valueOf(prev, def.key)} f={def.f} rate={def.kind === 'rate'} polarity={def.polarity} />
      {ctx && <div className="stat-ctx">{ctx}</div>}
    </div>
  );
}

/** Overview, Key numbers tab: three headline numbers per department, side by side. */
export function HeadlineMetrics({ metrics, prev, run }: { metrics: Metrics; prev: Metrics | null; run: ReportRun }) {
  const cmp = compareOf(run);
  return (
    <section className="panel" aria-labelledby="h-kpis">
      <div className="panel-head"><h2 id="h-kpis">Key numbers by department</h2><p className="mut">Select <b>i</b> next to any number to see how it is worked out.</p></div>
      <div className="dept-cols">
        {(['sales', 'delivery', 'people'] as Dept[]).map(d => {
          const cur = metrics[d];
          return (
            <div key={d} className="dept-col">
              <Link className="dept-col-head" href={viewHref(run.id, d)}>{DEPT_META[d].title}<span aria-hidden="true"> →</span></Link>
              {cur
                ? KPIS[d].filter(k => k.headline).map(k => <Stat key={k.key} dept={d} def={k} cur={cur} prev={prev ? prev[d] : null} cmp={cmp} />)
                : <p className="empty-line">No figures: {DEPT_META[d].source} could not be read for this report.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** A department's numbers: the three that matter most, then every other number in one table. */
export function KpiCards({ dept, cur, prev, run }: { dept: Dept; cur: object; prev: object | null | undefined; run: ReportRun }) {
  const cmp = compareOf(run);
  const rest = KPIS[dept].filter(k => !k.headline);
  return (<>
    <section className="panel" aria-labelledby="h-key">
      <div className="panel-head"><h2 id="h-key">Key numbers</h2><p className="mut">{cmp.before ? `Compared with ${cmp.before}.` : 'No earlier period to compare with.'} Select <b>i</b> to see how a number is worked out.</p></div>
      <div className="stat-row">{KPIS[dept].filter(k => k.headline).map(k => <Stat key={k.key} big dept={dept} def={k} cur={cur} prev={prev} cmp={cmp} />)}</div>
    </section>
    <section className="panel" aria-labelledby="h-more">
      <div className="panel-head"><h2 id="h-more">All the numbers</h2></div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="All the numbers">
        <table className="dt num-table">
          <thead><tr><th scope="col">Measure</th><th scope="col" className="n">This period</th><th scope="col" className="n">Before</th><th scope="col">Change</th><th scope="col"><span className="sr-only">How it is worked out</span></th></tr></thead>
          <tbody>
            {rest.map(def => {
              const value = valueOf(cur, def.key), before = prev == null ? undefined : valueOf(prev, def.key);
              return (
                <tr key={def.key}>
                  <th scope="row">{def.label}</th>
                  <td className="n tnum strong">{def.f(value)}</td>
                  <td className="n tnum mut">{before === undefined ? NA : def.f(before)}</td>
                  <td><ChangeLine value={value} prev={before} f={def.f} rate={def.kind === 'rate'} polarity={def.polarity} /></td>
                  <td className="info-cell"><KpiInfo def={def} cur={cur} prev={prev} cmp={cmp} dept={dept} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  </>);
}

