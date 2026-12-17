import type { ReactNode } from 'react';
import { NA, type Formatter } from '@/lib/format';

// Charts are plain HTML/CSS (bars) plus a stretchable SVG path (lines), so they are
// server-rendered, crisp at any width and need no chart library.
// Rules followed: one y-axis per chart, one hue per series (accent first, ember second),
// rounded data-ends anchored to the baseline, a tooltip on every mark (hover or keyboard focus),
// a legend whenever there are two series, partial months drawn lighter and named in the tooltip.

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

function Tip({ p, series, f, extra }: { p: Point; series: Series[]; f: Formatter; extra?: ReactNode }) {
  return (
    <span className="tip" role="tooltip">
      <b>{p.tipLabel}{p.partial ? ' · partial month' : ''}</b>
      {series.map((s, i) => <span key={s.name} className="tip-row">{series.length > 1 && <i className={`sw ${s.tone}`} />}<span>{s.name}</span><span className="tip-v">{f(p.values[i])}</span></span>)}
      {extra}
    </span>
  );
}

/** Columns: single series, stacked (two parts of one total) or diverging (up vs down from a zero line). */
export function ColumnChart({ title, points, series, f, axisF, mode = 'single', scaleMax, height = 168, note }: {
  title: string; points: Point[]; series: Series[]; f: Formatter; axisF?: Formatter;
  mode?: 'single' | 'stacked' | 'diverging' | 'line'; scaleMax?: number; height?: number; note?: string;
}) {
  if (points.length < 2 || points.every(p => p.values.every(v => v == null))) return null;
  const af = axisF ?? f;
  const tot = (p: Point) => p.values.reduce<number>((a, v) => a + (v ?? 0), 0);
  const raw = mode === 'stacked' ? Math.max(...points.map(tot))
    : mode === 'diverging' ? Math.max(...points.flatMap(p => p.values.map(v => v ?? 0)))
    : Math.max(...points.map(p => p.values[0] ?? 0));
  const max = scaleMax ?? niceMax(raw);
  const ticks = mode === 'diverging' ? [max, 0, max] : [max, max / 2, 0];
  const pct = (v: number | null) => (v == null ? 0 : Math.max(0, Math.min(100, (v / max) * 100)));
  const showEvery = points.length > 8 ? Math.ceil(points.length / 6) : 1;

  // line geometry in a 0 to 100 box (stretched by CSS; strokes stay 2px via non-scaling-stroke)
  const linePts = mode === 'line' ? points.map((p, i) => ({ x: ((i + 0.5) / points.length) * 100, y: 100 - pct(p.values[0]), v: p.values[0] })) : [];
  const linePath = linePts.filter(p => p.v != null).map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{title}</span>
        <Legend series={series} />
      </figcaption>
      <div className={`cc ${mode}`} style={{ ['--h' as string]: `${height}px` }}>
        <div className="cc-y" aria-hidden="true">{ticks.map((t, i) => <span key={i}>{af(t)}</span>)}</div>
        <div className="cc-plot">
          <div className="cc-grid" aria-hidden="true">{ticks.map((_, i) => <i key={i} className={(mode === 'diverging' ? i === 1 : i === 2) ? 'base' : ''} />)}</div>
          {mode === 'line' && (
            <svg className="cc-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path d={linePath} vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          <div className="cc-cols">
            {points.map((p, i) => (
              <div key={p.label + i} className={`cc-col${p.partial ? ' partial' : ''}`} tabIndex={0}
                aria-label={`${p.tipLabel}${p.partial ? ' (partial month)' : ''}: ${series.map((s, k) => `${s.name} ${f(p.values[k])}`).join(', ')}`}>
                {mode === 'single' && <span className="bar accent" style={{ height: `${pct(p.values[0])}%` }} />}
                {mode === 'stacked' && (
                  <span className="stack">
                    {p.values.map((v, k) => (v ? <span key={k} className={`seg ${series[k].tone}`} style={{ height: `${pct(v)}%` }} /> : null))}
                  </span>
                )}
                {mode === 'diverging' && (<>
                  <span className="half up"><span className={`bar ${series[0].tone}`} style={{ height: `${pct(p.values[0])}%` }} /></span>
                  <span className="half down"><span className={`bar ${series[1].tone}`} style={{ height: `${pct(p.values[1])}%` }} /></span>
                </>)}
                {mode === 'line' && p.values[0] != null && <span className="dot" style={{ bottom: `${pct(p.values[0])}%` }} />}
                <Tip p={p} series={series} f={f} />
              </div>
            ))}
          </div>
        </div>
        <div className="cc-x" aria-hidden="true">
          {points.map((p, i) => <span key={p.label + i}>{i % showEvery === 0 || i === points.length - 1 ? p.label : ''}</span>)}
        </div>
      </div>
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

/** Part-of-whole meter, e.g. blocked of active. */
export function Meter({ part, whole, partName, wholeName }: { part: number; whole: number; partName: string; wholeName: string }) {
  const share = whole > 0 ? part / whole : 0;
  return (
    <div className="meter">
      <div className="meter-head">
        <span><b className="tnum">{part}</b> of <b className="tnum">{whole}</b> {wholeName.toLowerCase()} are {partName.toLowerCase()}</span>
        <span className="tnum mut">{whole > 0 ? `${Math.round(share * 100)}%` : NA}</span>
      </div>
      <div className="meter-track" role="img" aria-label={`${part} of ${whole} ${wholeName} ${partName}`}>
        <span className="fill accent" style={{ width: `${(1 - share) * 100}%` }} />
        <span className="fill ember" style={{ width: `${share * 100}%` }} />
      </div>
      <div className="legend"><span><i className="sw accent" />Moving</span><span><i className="sw ember" />{partName}</span></div>
    </div>
  );
}
