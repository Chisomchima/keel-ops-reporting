const CURRENCY = '$';
/** Shown when a value cannot be calculated. Plain text, never a dash. */
export const NA = 'n/a';
type V = number | null | undefined;
export const fmt = {
  num: (v: V) => (v == null ? NA : Number(v).toLocaleString('en-US')),
  money: (v: V) => (v == null ? NA : (v < 0 ? '-' : '') + CURRENCY + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })),
  pct: (v: V) => (v == null ? NA : (v * 100).toFixed(1) + '%'),
  days: (v: V) => (v == null ? NA : v.toFixed(1) + ' days'),
  ratio: (v: V) => (v == null ? NA : v.toFixed(1) + '×'),
  signedMoney: (v: V) => (v == null ? NA : (v > 0 ? '+' : v < 0 ? '-' : '') + CURRENCY + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })),
  signed: (v: V) => (v == null ? NA : (v > 0 ? '+' : '') + Number(v).toLocaleString('en-US')),
  /** Compact money for chart axes: $1.2k, $34k, $1.1M */
  moneyShort: (v: V) => {
    if (v == null) return NA;
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}${CURRENCY}${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
    if (a >= 1e3) return `${s}${CURRENCY}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
    return `${s}${CURRENCY}${Math.round(a)}`;
  },
  pct0: (v: V) => (v == null ? NA : Math.round(v * 100) + '%'),
};
export type Formatter = (v: V) => string;

/** Which direction is good for a metric. 'none' = no judgement (e.g. spend). */
export type Polarity = 'up' | 'down' | 'none';
export type Change = { text: string; dir: 'up' | 'down' | 'flat' | 'new'; tone: 'good' | 'bad' | 'neutral'; magnitude: number };

// Change vs the comparison period. Rates (0 to 1) change in percentage points; everything else in relative %.
// The tone is only a reading aid: it is always paired with an arrow and words, never colour alone.
export function change(cur: V, prev: V, kind: 'rate' | 'count' = 'count', polarity: Polarity = 'none'): Change | null {
  if (cur == null || prev == null) return null;
  const toneOf = (d: 'up' | 'down') => (polarity === 'none' ? 'neutral' : (d === polarity ? 'good' : 'bad'));
  if (kind === 'rate') {
    const pp = (cur - prev) * 100;
    if (Math.abs(pp) < 0.05) return { text: 'No change', dir: 'flat', tone: 'neutral', magnitude: 0 };
    const dir = pp > 0 ? 'up' : 'down';
    return { text: `${Math.abs(pp).toFixed(1)} pts`, dir, tone: toneOf(dir), magnitude: prev === 0 ? Math.abs(pp) / 100 : Math.abs(cur - prev) / Math.abs(prev) };
  }
  if (prev === 0) return cur === 0 ? { text: 'No change', dir: 'flat', tone: 'neutral', magnitude: 0 }
    : { text: 'New', dir: 'new', tone: toneOf(cur > 0 ? 'up' : 'down'), magnitude: 1 };
  const r = (cur - prev) / Math.abs(prev);
  if (Math.abs(r) < 0.0005) return { text: 'No change', dir: 'flat', tone: 'neutral', magnitude: 0 };
  const dir = r > 0 ? 'up' : 'down';
  return { text: `${Math.abs(r * 100).toFixed(Math.abs(r) < 0.1 ? 1 : 0)}%`, dir, tone: toneOf(dir), magnitude: Math.abs(r) };
}

/** Kept for compatibility with older components: plain-text change. */
export function delta(cur: V, prev: V, kind: 'rate' | 'count' = 'count'): string | null {
  const c = change(cur, prev, kind);
  if (!c) return null;
  return c.dir === 'flat' ? 'no change' : c.dir === 'new' ? '▲ new' : `${c.dir === 'up' ? '▲' : '▼'} ${c.text}`;
}

export const PERIOD_NAMES: Record<string, string> = { last_30: 'Last 30 days', last_90: 'Last 90 days', ytd: 'Year to date', custom: 'Custom' };

export const MODEL_NAMES: Record<string, string> = {
  'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-opus-5-5': 'Claude Opus 5.5',
};
export const modelName = (m: string | null | undefined) => (m ? MODEL_NAMES[m] ?? m : NA);

export const dateLong = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : NA;
export const dateRange = (a: string | null | undefined, b: string | null | undefined) => {
  if (!a || !b) return NA;
  const [ya, yb] = [a.slice(0, 4), b.slice(0, 4)];
  const short = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return ya === yb ? `${short(a)} to ${short(b)} ${yb}` : `${dateLong(a)} to ${dateLong(b)}`;
};
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const monthLabel = (m: string, withYear = false) =>
  new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', ...(withYear ? { year: '2-digit' } : {}), timeZone: 'UTC' });

/** House style for any text we did not write (AI output, older stored labels): no em or en dashes. */
export const tidy = (t: string | null | undefined) =>
  (t ?? '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/(\d)\s*–\s*(\d)/g, '$1 to $2')
    .replace(/\s+–\s+/g, ' to ')
    .replace(/[—–]/g, '-')
    .replace(/,\s*([.,;:])/g, '$1');
