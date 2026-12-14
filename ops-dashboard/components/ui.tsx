import type { ReactNode } from 'react';
import { change, NA, tidy, type Formatter, type Polarity } from '@/lib/format';

/* ---------- Section heading ---------- */
export function SectionHead({ eyebrow, title, aside, id }: { eyebrow?: string; title: string; aside?: ReactNode; id?: string }) {
  return (
    <div className="sec-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2 id={id}>{title}</h2>
      </div>
      {aside && <div className="sec-aside">{aside}</div>}
    </div>
  );
}

/* ---------- Change vs previous period ---------- */
export function Delta({ value, prev, f, rate, polarity = 'none', showPrev = true }: {
  value: number | null | undefined; prev: number | null | undefined; f: Formatter; rate?: boolean; polarity?: Polarity; showPrev?: boolean;
}) {
  if (prev === undefined) return <span className="delta none">No comparison period</span>;
  if (prev === null) return <span className="delta none">No previous figure</span>;
  if (value == null) return <span className="delta none">vs {f(prev)} previously</span>;
  const c = change(value, prev, rate ? 'rate' : 'count', polarity);
  const arrow = !c ? '' : c.dir === 'up' ? '↑' : c.dir === 'down' ? '↓' : c.dir === 'new' ? '↑' : '→';
  const word = c?.tone === 'good' ? 'better' : c?.tone === 'bad' ? 'worse' : '';
  return (
    <span className="delta-wrap">
      {c && <span className={`delta ${c.tone}`} aria-label={`${c.dir === 'flat' ? 'no change' : `${c.dir} ${c.text}`}${word ? `, ${word}` : ''} vs previous period`}>
        <span aria-hidden="true">{arrow}</span> {c.text}</span>}
      {showPrev && <span className="prev">vs {f(prev)}</span>}
    </span>
  );
}

/* ---------- Sparkline (no text inside, so it can stretch) ---------- */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null) as { v: number; i: number }[];
  if (pts.length < 3) return null;
  const W = 100, H = 28, hi = Math.max(...pts.map(p => p.v)), lo = Math.min(...pts.map(p => p.v));
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1, max = hi + pad, min = lo - pad;
  const x = (i: number) => (i / (values.length - 1)) * W;
  const y = (v: number) => H - 2 - ((v - min) / (max - min || 1)) * (H - 4);
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(2)},${y(p.v).toFixed(2)}`).join(' ');
  const area = `${line} L${x(pts[pts.length - 1].i)},${H} L${x(pts[0].i)},${H} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${label}, monthly trend`}>
      <path d={area} className="spark-area" />
      <path d={line} className="spark-line" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last.i)} cy={y(last.v)} r="1" className="spark-dot" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ---------- Status ---------- */
export type Tone = 'good' | 'warn' | 'crit' | 'neutral' | 'info';
export function StatusDot({ tone, children }: { tone: Tone; children?: ReactNode }) {
  return <span className={`sdot ${tone}`}><i aria-hidden="true" />{children}</span>;
}
export const SEVERITY_TONE: Record<string, Tone> = { high: 'crit', medium: 'warn', low: 'neutral', error: 'crit', warning: 'warn', info: 'neutral' };
export const RUN_TONE: Record<string, Tone> = { completed: 'good', partial: 'warn', failed: 'crit', running: 'info' };
export const RUN_LABEL: Record<string, string> = { completed: 'Complete', partial: 'Partial', failed: 'Failed', running: 'Running' };
export const SOURCE_TONE: Record<string, Tone> = { ok: 'good', partial: 'warn', degraded: 'warn', unavailable: 'crit', failed: 'crit', error: 'crit' };

/* ---------- Data table ---------- */
type Col<T> = { h: string; k: keyof T; f?: Formatter; num?: boolean; muted?: boolean };
export function DataTable<T extends Record<string, unknown>>({ rows, cols, empty = 'No records in this period.', rowClass, caption }:
  { rows: T[] | undefined; cols: Col<T>[]; empty?: string; rowClass?: (r: T) => string; caption?: string }) {
  if (!rows?.length) return <p className="empty-line">{empty}</p>;
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
      <table className="dt">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead><tr>{cols.map(c => <th key={String(c.k)} scope="col" className={c.num ? 'n' : ''}>{c.h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={rowClass?.(r)}>
              {cols.map(c => {
                const v = r[c.k];
                const text = c.f ? c.f(v as number) : Array.isArray(v) ? (v as string[]).join(', ') : String(v ?? '');
                return <td key={String(c.k)} className={`${c.num ? 'n' : ''}${c.muted ? ' mut' : ''}`}>{text || <span className="mut">{NA}</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Disclosure (accordion) ---------- */
export function Disclosure({ title, meta, children, open, actions }: { title: ReactNode; meta?: ReactNode; children: ReactNode; open?: boolean; actions?: ReactNode }) {
  return (
    <details className="disc" open={open}>
      <summary>
        <span className="disc-title">{title}</span>
        {meta && <span className="disc-meta">{meta}</span>}
        {actions && <span className="disc-actions">{actions}</span>}
        <svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </summary>
      <div className="disc-body">{children}</div>
    </details>
  );
}

/* ---------- Inline figures in AI prose ---------- */
// Wraps money, percentages and counts in the AI text so they read as figures. Purely typographic: nothing is changed.
const FIG = /(-?\$[\d,]+(?:\.\d+)?(?:\s?[kKmM]\b)?|\b\d+(?:\.\d+)?\s?(?:%|pts|percentage points|days)|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d+(?:\.\d+)?×)/g;
export function Prose({ text, className }: { text: string; className?: string }) {
  const parts = tidy(text).split(FIG);
  return <p className={className}>{parts.map((p, i) => (i % 2 ? <strong key={i} className="fig">{p}</strong> : p))}</p>;
}

export function Pill({ kind }: { kind: string }) {
  return <span className={`pill ${kind}`}>{kind}</span>;
}
