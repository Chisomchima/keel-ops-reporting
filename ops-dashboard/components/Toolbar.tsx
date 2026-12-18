'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PERIOD_NAMES } from '@/lib/format';
import { customRangeNote, customRangeProblems, DATA_RANGE, niceDate } from '@/lib/runErrors';
import type { LatestPerPeriod } from '@/lib/types';
import { viewHref, type ViewKey } from '@/lib/views';
import { startNav } from './NavProgress';

const PERIODS = ['last_30', 'last_90', 'ytd', 'custom'] as const;
type Period = typeof PERIODS[number];
type Fixed = Exclude<Period, 'custom'>;
export const PENDING_KEY = 'keel:pending-run';
const FIXED_DATES: Record<Fixed, string> = {
  last_30: '31 May to 30 June 2026', last_90: '1 April to 30 June 2026', ytd: '1 January to 30 June 2026',
};
const LABELS: Record<Period, [string, string]> = { last_30: ['30 days', '30 days'], last_90: ['90 days', '90 days'], ytd: ['Year to date', 'YTD'], custom: ['Custom dates', 'Custom'] };
const MODELS = [
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', note: 'Best written analysis. Recommended.' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', note: 'Faster and about a fifth of the cost. Shorter analysis.' },
];
type Msg = { tone: 'info' | 'error'; text: string; details?: string[] };
const known = (p?: string): p is Period => (PERIODS as readonly string[]).includes(p ?? '');

// The header never changes size: running a report happens in a small pop-up under the button,
// and messages float below it, so nothing on the page jumps.
export default function Toolbar({ latest, currentPeriod, currentId, view = 'overview', tab, canRun = false }: { latest: LatestPerPeriod[]; currentPeriod?: string; currentId?: string; view?: ViewKey; tab?: string; canRun?: boolean }) {
  const router = useRouter();
  const [period, setPeriod] = useState<Period>(known(currentPeriod) ? currentPeriod : 'last_30');
  const [model, setModel] = useState(MODELS[0].id);
  const [start, setStart] = useState('2026-04-01');
  const [end, setEnd] = useState(DATA_RANGE.end);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const problems = period === 'custom' ? customRangeProblems(start, end) : [];
  const rangeNote = period === 'custom' && !problems.length ? customRangeNote(start, end) : null;

  // Keep the selected period in step with the report on screen (e.g. after opening one from history)
  useEffect(() => { if (known(currentPeriod)) setPeriod(currentPeriod); }, [currentPeriod, currentId]);
  // Info messages clear themselves; errors stay until closed
  useEffect(() => {
    if (!msg || msg.tone === 'error') return;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);
  // Close the pop-up on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !popRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  function choose(p: Period) {
    setPeriod(p); setMsg(null);
    if (p === 'custom') { setOpen(true); return; }
    const r = latest.find(x => x.period_key === p);
    if (r && r.id !== currentId) { setOpen(false); startNav(); router.push(viewHref(r.id, view, tab), { scroll: false }); }
    else if (!r) setMsg({ tone: 'info', text: `There is no ${PERIOD_NAMES[p].toLowerCase()} report yet. ${canRun ? 'Select Run report to make one.' : 'Ask an admin to run one.'}` });
  }

  async function run() {
    if (busy || problems.length) return;
    setBusy(true); setMsg({ tone: 'info', text: 'Starting the report…' });
    try {
      const res = await fetch('/api/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period, model, start, end, force: false }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ tone: 'error', text: body.error || 'The report could not start. Please try again.', details: body.details }); return; }
      try { sessionStorage.setItem(PENDING_KEY, body.run_id); } catch { /* private mode */ }
      setOpen(false);
      setMsg({ tone: 'info', text: body.note || 'Report started. It takes about a minute, and this page updates by itself.' });
      startNav(); router.push(viewHref(body.run_id, view, tab), { scroll: false });
    } catch {
      setMsg({ tone: 'error', text: 'We could not reach the dashboard server. Check your internet connection and try again.' });
    } finally {
      setTimeout(() => setBusy(false), 3000);     // guard against double clicks
    }
  }

  return (
    <div className="toolbar" ref={popRef}>
      <div className="seg" role="radiogroup" aria-label="Reporting period">
        {PERIODS.filter(p => canRun || p !== 'custom').map(p => {
          const has = p === 'custom' || latest.some(x => x.period_key === p);
          const tip = p === 'custom' ? 'Pick your own dates' : FIXED_DATES[p];
          return (
            <button key={p} type="button" role="radio" aria-checked={period === p} className={`seg-btn${period === p ? ' on' : ''}${has ? '' : ' empty'}`}
              onClick={() => choose(p)} title={has ? tip : `${tip}. No report yet.`}>
              <span className="lg-only">{LABELS[p][0]}</span><span className="sm-only" aria-hidden="true">{LABELS[p][1]}</span>
            </button>
          );
        })}
      </div>

      {canRun && (
        <button type="button" className="btn-primary" onClick={() => { setOpen(o => !o); setMsg(null); }} aria-expanded={open} aria-haspopup="dialog">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7-4.5z" /></svg>
          <span className="btn-label">Run report</span>
        </button>
      )}

      {open && canRun && (
        <div className="run-pop" role="dialog" aria-label="Run a new report">
          <h2>Run a new report</h2>
          <div className="rp-field">
            <span className="rp-label">Period</span>
            {period === 'custom' ? (<>
              <div className="dp-row">
                <label><span>From</span><input type="date" value={start} min={DATA_RANGE.start} max={DATA_RANGE.end} onChange={e => setStart(e.target.value)} aria-invalid={problems.length > 0} /></label>
                <label><span>To</span><input type="date" value={end} min={DATA_RANGE.start} max={DATA_RANGE.end} onChange={e => setEnd(e.target.value)} aria-invalid={problems.length > 0} /></label>
              </div>
              {problems.length > 0
                ? <p className="rp-error" role="alert">{problems[0]}</p>
                : <p className="rp-hint">{rangeNote ?? `The data covers ${niceDate(DATA_RANGE.start)} to ${niceDate(DATA_RANGE.end)}.`}</p>}
            </>) : <p className="rp-value"><b>{PERIOD_NAMES[period]}</b> · {FIXED_DATES[period]}</p>}
          </div>
          <fieldset className="rp-field">
            <legend className="rp-label">AI model for the written analysis</legend>
            {MODELS.map(m => (
              <label key={m.id} className={`rp-choice${model === m.id ? ' on' : ''}`}>
                <input type="radio" name="model" value={m.id} checked={model === m.id} onChange={() => setModel(m.id)} />
                <span><b>{m.name}</b><span className="mut">{m.note}</span></span>
              </label>
            ))}
            <p className="rp-hint">The numbers are the same either way. Only the written analysis changes.</p>
          </fieldset>
          <div className="rp-actions">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={run} disabled={busy || problems.length > 0} aria-busy={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}{busy ? 'Starting…' : 'Start report'}
            </button>
          </div>
        </div>
      )}

      <div className="tb-float" aria-live="polite">
        {msg && (
          <div className={`tb-msg ${msg.tone}`} role={msg.tone === 'error' ? 'alert' : 'status'}>
            <div>
              <p>{msg.text}</p>
              {msg.details?.length ? <ul>{msg.details.map(d => <li key={d}>{d}</li>)}</ul> : null}
            </div>
            {msg.tone === 'error' && <button type="button" className="icon-btn" onClick={() => setMsg(null)} aria-label="Close message"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg></button>}
          </div>
        )}
      </div>
    </div>
  );
}
