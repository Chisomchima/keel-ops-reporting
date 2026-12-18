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

/* ---------- Change vs previous period, in words ---------- */
// Reads as a sentence: "Up 1 from 11" plus "Better" or "Worse" when the direction has a meaning.
// Colour only repeats what the words say.
export function ChangeLine({ value, prev, f, rate, polarity = 'none' }: {
  value: number | null | undefined; prev: number | null | undefined; f: Formatter; rate?: boolean; polarity?: Polarity;
}) {
  if (prev === undefined) return <span className="chg none">No earlier period to compare with</span>;
  if (prev === null) return <span className="chg none">No figure for the earlier period</span>;
  if (value == null) return <span className="chg none">Was {f(prev)} before</span>;
  const c = change(value, prev, rate ? 'rate' : 'count', polarity, f);
  if (!c || c.dir === 'flat') return <span className="chg flat">Same as before ({f(prev)})</span>;
  const verdict = c.tone === 'good' ? 'Better' : c.tone === 'bad' ? 'Worse' : null;
  return (
    <span className={`chg ${c.tone}`}>
      <svg viewBox="0 0 12 12" aria-hidden="true">{c.dir === 'up' ? <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" /> : <path d="M6 2v8M2.5 6.5 6 10l3.5-3.5" />}</svg>
      <span>{c.text} from {f(prev)}</span>
      {verdict && <span className={`verdict ${c.tone}`}>{verdict}</span>}
    </span>
  );
}

/* ---------- Illustrations (unDraw, recoloured to the brand blue) ---------- */
export type IllustrationName = 'empty' | 'no-signal' | 'success' | 'not-found' | 'search' | 'pick-time'
  | 'dashboard' | 'action-required' | 'all-checked' | 'data-flow' | 'charts' | 'access';
export function Illustration({ name, size = 180 }: { name: IllustrationName; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="illo" src={`/illustrations/${name}.svg`} alt="" width={size} height={size} style={{ height: 'auto' }} />;
}

/* ---------- Status ---------- */
export type Tone = 'good' | 'warn' | 'crit' | 'neutral' | 'info';
export function StatusDot({ tone, children }: { tone: Tone; children?: ReactNode }) {
  return <span className={`sdot ${tone}`}><i aria-hidden="true" />{children}</span>;
}
export const SEVERITY_TONE: Record<string, Tone> = { high: 'crit', medium: 'warn', low: 'neutral', error: 'crit', warning: 'warn', info: 'neutral' };
export const RUN_TONE: Record<string, Tone> = { completed: 'good', partial: 'warn', failed: 'crit', running: 'info' };
export const RUN_LABEL: Record<string, string> = { completed: 'Complete', partial: 'Some data missing', failed: 'Failed', running: 'Running' };
export const SEVERITY_LABEL: Record<string, string> = { error: 'Serious', warning: 'Check', info: 'Note', high: 'High', medium: 'Medium', low: 'Low' };
export const SOURCE_LABEL: Record<string, string> = { ok: 'Working', degraded: 'Fewer rows than usual', empty: 'No rows', unavailable: 'Could not be read', partial: 'Only partly read' };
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
