import { NA, type Formatter } from '@/lib/format';

// Charts are plain HTML/CSS bars, server-rendered, crisp at any width and with no chart library.
// Only bar charts, so every chart reads the same way: taller bar = more.
// Rules: one y-axis per chart, blue first and orange second, a legend whenever there are two series,
// a tooltip on every bar (hover or keyboard focus), a "how to read this" line under every chart,
// and months only partly inside the period drawn lighter and named as such.

export type Series = { name: string; tone: 'accent' | 'ember' };
export type Point = { label: string; tipLabel: string; partial?: boolean; values: (number | null)[] };

function niceMax(v: number) {
  if (v <= 0) return 1;
  if (v <= 10 && Number.isInteger(v)) return Math.max(2, Math.ceil(v / 2) * 2);   // small counts: whole-number ticks
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return <div className="legend">{series.map(s => <span key={s.name}><i className={`sw ${s.tone}`} />{s.name}</span>)}</div>;
}

function Tip({ p, series, f, total }: { p: Point; series: Series[]; f: Formatter; total?: boolean }) {
  const sum = p.values.reduce<number>((a, v) => a + (v ?? 0), 0);
  return (
    <span className="tip" role="tooltip">
      <b>{p.tipLabel}{p.partial ? ' (only partly in this period)' : ''}</b>
      {series.map((s, i) => <span key={s.name} className="tip-row">{series.length > 1 && <i className={`sw ${s.tone}`} />}<span>{s.name}</span><span className="tip-v">{f(p.values[i])}</span></span>)}
      {total && <span className="tip-row tip-total"><span>Total</span><span className="tip-v">{f(sum)}</span></span>}
    </span>
  );
}

/** Bar chart by month. single: one bar per month. stacked: two parts of one total. grouped: two bars side by side. */
export function ColumnChart({ title, points, series, f, axisF, mode = 'single', scaleMax, height = 180, how, note }: {
  title: string; points: Point[]; series: Series[]; f: Formatter; axisF?: Formatter;
  mode?: 'single' | 'stacked' | 'grouped'; scaleMax?: number; height?: number; how: string; note?: string;
}) {
  if (points.length < 2 || points.every(p => p.values.every(v => v == null))) return null;
  const af = axisF ?? f;
  const tot = (p: Point) => p.values.reduce<number>((a, v) => a + (v ?? 0), 0);
  const raw = mode === 'stacked' ? Math.max(...points.map(tot)) : Math.max(...points.flatMap(p => p.values.map(v => v ?? 0)));
  const max = scaleMax ?? niceMax(raw);
  const ticks = [max, max / 2, 0];
  const pct = (v: number | null) => (v == null ? 0 : Math.max(0, Math.min(100, (v / max) * 100)));
  const showEvery = points.length > 8 ? Math.ceil(points.length / 6) : 1;
  const hasPartial = points.some(p => p.partial);

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{title}</span>
        <Legend series={series} />
      </figcaption>
      <div className={`cc ${mode}`} style={{ ['--h' as string]: `${height}px` }}>
        <div className="cc-y" aria-hidden="true">{ticks.map((t, i) => <span key={i}>{af(t)}</span>)}</div>
        <div className="cc-plot">
          <div className="cc-grid" aria-hidden="true">{ticks.map((_, i) => <i key={i} className={i === 2 ? 'base' : ''} />)}</div>
          <div className="cc-cols">
            {points.map((p, i) => (
              <div key={p.label + i} className={`cc-col${p.partial ? ' partial' : ''}`} tabIndex={0}
                aria-label={`${p.tipLabel}${p.partial ? ' (only partly in this period)' : ''}: ${series.map((s, k) => `${s.name} ${f(p.values[k])}`).join(', ')}`}>
                {mode === 'single' && <span className="bar accent" style={{ height: `${pct(p.values[0])}%` }} />}
                {mode === 'stacked' && (
                  <span className="stack">
                    {p.values.map((v, k) => (v ? <span key={k} className={`seg ${series[k].tone}`} style={{ height: `${pct(v)}%` }} /> : null))}
                  </span>
                )}
                {mode === 'grouped' && (
                  <span className="pair">
                    {p.values.map((v, k) => <span key={k} className={`bar ${series[k].tone}`} style={{ height: `${pct(v)}%` }} />)}
                  </span>
                )}
                <Tip p={p} series={series} f={f} total={mode === 'stacked'} />
              </div>
            ))}
          </div>
        </div>
        <div className="cc-x" aria-hidden="true">
          {points.map((p, i) => <span key={p.label + i}>{i % showEvery === 0 || i === points.length - 1 ? p.label : ''}</span>)}
        </div>
      </div>
      <p className="chart-how">{how}{hasPartial ? ' A lighter bar is a month only partly inside this period.' : ''} Hover over or tab to a bar for exact numbers.</p>
      {note && <p className="chart-note">{note}</p>}
    </figure>
  );
}

/** A ranked table with an inline bar on one column: for breakdowns (lead sources, teams, departments). */
export type BarCol<T> = { h: string; k: keyof T; f: Formatter; muted?: boolean; cell?: (row: T) => string | null };
export function BarTable<T extends Record<string, unknown>>({ rows, label, labelH, bar, barF, cols, caption, stackK, stackName, barName, empty }: {
  rows: T[]; label: keyof T; labelH: string; bar: keyof T; barF: Formatter; cols: BarCol<T>[]; caption: string;
  stackK?: keyof T; stackName?: string; barName: string; empty?: string;
}) {
  if (!rows.length) return <p className="empty-line">{empty ?? 'No records in this period.'}</p>;
  const max = Math.max(1e-9, ...rows.map(r => Number(r[bar] ?? 0)));
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}>
      {stackK && <div className="legend legend-table"><span><i className="sw accent" />{barName}</span><span><i className="sw ember" />{stackName}</span></div>}
      <table className="dt bt">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>
          <th scope="col">{labelH}</th>
          <th scope="col" className="bt-barh">{barName}</th>
          {cols.map(c => <th key={String(c.k)} scope="col" className="n">{c.h}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const v = Number(r[bar] ?? 0), sv = stackK ? Number(r[stackK] ?? 0) : 0;
            return (
              <tr key={String(r[label]) + i}>
                <td className="bt-label">{String(r[label] ?? NA)}</td>
                <td className="bt-bar">
                  <span className="track" title={`${barName}: ${barF(v)}${stackK ? ` · ${stackName}: ${barF(sv)}` : ''}`}>
                    {stackK
                      ? (<><span className="fill accent" style={{ width: `${((v - sv) / max) * 100}%` }} /><span className="fill ember" style={{ width: `${(sv / max) * 100}%` }} /></>)
                      : <span className="fill accent" style={{ width: `${(v / max) * 100}%` }} />}
                  </span>
                  <span className="bt-v">{barF(v)}</span>
                </td>
                {cols.map(c => <td key={String(c.k)} className={`n${c.muted ? ' mut' : ''}`}>{c.cell?.(r) ?? c.f(r[c.k] as number)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One whole split into two labelled parts, e.g. projects moving vs blocked. Each part shows its count on the bar. */
export function SplitBar({ parts, total, caption }: { parts: { name: string; value: number; tone: 'accent' | 'ember' }[]; total: number; caption: string }) {
  if (total <= 0) return <p className="empty-line">Nothing to split: the total is 0.</p>;
  return (
    <div className="split-bar">
      <div className="split-track" role="img" aria-label={`${caption}: ${parts.map(p => `${p.value} ${p.name.toLowerCase()}`).join(', ')}, out of ${total}`}>
        {parts.filter(p => p.value > 0).map(p => (
          <span key={p.name} className={`split-part ${p.tone}`} style={{ flexGrow: p.value }}>
            <b className="tnum">{p.value}</b>
          </span>
        ))}
      </div>
      <div className="legend">{parts.map(p => <span key={p.name}><i className={`sw ${p.tone}`} />{p.name}: <b className="tnum">{p.value}</b> ({Math.round((p.value / total) * 100)}%)</span>)}</div>
    </div>
  );
}
