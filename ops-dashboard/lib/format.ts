// Amounts are plain numbers: the currency is only shown once someone has confirmed it (see CurrencyNote).
/** Shown when a value cannot be calculated. Plain text, never a dash. */
export const NA = 'n/a';
type V = number | null | undefined;
const whole = (v: number) => Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
export const fmt = {
  num: (v: V) => (v == null ? NA : Number(v).toLocaleString('en-US')),
  money: (v: V) => (v == null ? NA : (v < 0 ? '-' : '') + whole(v)),
  pct: (v: V) => (v == null ? NA : (v * 100).toFixed(1) + '%'),
  days: (v: V) => (v == null ? NA : v.toFixed(1) + ' days'),
  ratio: (v: V) => (v == null ? NA : v.toFixed(1) + '×'),
  signedMoney: (v: V) => (v == null ? NA : (v > 0 ? '+' : v < 0 ? '-' : '') + whole(v)),
  signed: (v: V) => (v == null ? NA : (v > 0 ? '+' : '') + Number(v).toLocaleString('en-US')),
  /** Compact amounts for chart axes: 1.2k, 34k, 1.1M */
  moneyShort: (v: V) => {
    if (v == null) return NA;
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
    if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
    return `${s}${Math.round(a)}`;
  },
  pct0: (v: V) => (v == null ? NA : Math.round(v * 100) + '%'),
};
export type Formatter = (v: V) => string;

/** Which direction is good for a metric. 'none' = no judgement (e.g. spend). */
export type Polarity = 'up' | 'down' | 'none';
export type Change = { text: string; dir: 'up' | 'down' | 'flat' | 'new'; tone: 'good' | 'bad' | 'neutral'; magnitude: number };

// Change vs the comparison period, in plain words. Rates (0 to 1) change in percentage points; everything
// else by the actual difference ("up 1 from 11"), which reads more clearly than a percentage of a small number.
// The tone is only a reading aid: it always comes with words ("better", "worse"), never colour alone.
export function change(cur: V, prev: V, kind: 'rate' | 'count' = 'count', polarity: Polarity = 'none', f: Formatter = fmt.num): Change | null {
  if (cur == null || prev == null) return null;
  const toneOf = (d: 'up' | 'down') => (polarity === 'none' ? 'neutral' : (d === polarity ? 'good' : 'bad'));
  if (kind === 'rate') {
    const pp = (cur - prev) * 100;
    if (Math.abs(pp) < 0.05) return { text: 'No change', dir: 'flat', tone: 'neutral', magnitude: 0 };
    const dir = pp > 0 ? 'up' : 'down';
    return { text: `${dir === 'up' ? 'Up' : 'Down'} ${Math.abs(pp).toFixed(1)} points`, dir, tone: toneOf(dir), magnitude: prev === 0 ? Math.abs(pp) / 100 : Math.abs(cur - prev) / Math.abs(prev) };
  }
  const diff = cur - prev;
  if (Math.abs(diff) < 1e-9) return { text: 'No change', dir: 'flat', tone: 'neutral', magnitude: 0 };
  const dir = diff > 0 ? 'up' : 'down';
  const amount = f(Math.abs(diff)).replace(/^[+-]/, '');
  return { text: `${dir === 'up' ? 'Up' : 'Down'} ${amount}`, dir, tone: toneOf(dir), magnitude: prev === 0 ? 1 : Math.abs(diff / prev) };
}

/** Percentage change, for the explanation modal only. */
export const pctChange = (cur: V, prev: V) => (cur == null || prev == null || prev === 0 ? null : (cur - prev) / Math.abs(prev));

/** Kept for compatibility with older components: plain-text change. */
export function delta(cur: V, prev: V, kind: 'rate' | 'count' = 'count'): string | null {
  const c = change(cur, prev, kind);
  if (!c) return null;
  return c.dir === 'flat' ? 'no change' : c.dir === 'new' ? '▲ new' : `${c.dir === 'up' ? '▲' : '▼'} ${c.text}`;
}

export const PERIOD_NAMES: Record<string, string> = { last_30: 'Last 30 days', last_90: 'Last 90 days', ytd: 'Year to date', custom: 'Custom dates' };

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
