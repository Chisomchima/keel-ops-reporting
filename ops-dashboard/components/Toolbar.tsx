'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PERIOD_NAMES } from '@/lib/format';
import type { LatestPerPeriod } from '@/lib/types';
import { viewHref, type ViewKey } from '@/lib/views';
import { startNav } from './NavProgress';

const DATA_START = '2025-01-01', REF_DATE = '2026-06-30';
const PERIODS = ['last_30', 'last_90', 'ytd', 'custom'] as const;
type Period = typeof PERIODS[number];
export const PENDING_KEY = 'keel:pending-run';
const SHORT: Record<Period, string> = { last_30: '30 days', last_90: '90 days', ytd: 'Year to date', custom: 'Custom' };

// The control bar lives in the sticky top bar and never changes size: custom dates open in a
// popover and status messages float below, so nothing on the page jumps when you use it.
export default function Toolbar({ latest, currentPeriod, currentId, view = 'overview', tab, canRun = false }: { latest: LatestPerPeriod[]; currentPeriod?: string; currentId?: string; view?: ViewKey; tab?: string; canRun?: boolean }) {
  const router = useRouter();
  const [period, setPeriod] = useState<Period>((PERIODS as readonly string[]).includes(currentPeriod ?? '') ? currentPeriod as Period : 'last_30');
  const [model, setModel] = useState('claude-sonnet-5-5');
  const [start, setStart] = useState('2026-04-01');
  const [end, setEnd] = useState(REF_DATE);
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const datesRef = useRef<HTMLDivElement>(null);
  const customInvalid = period === 'custom' && (!start || !end || start > end);

  // Keep the selected tab in step with the report on screen (e.g. after opening one from History)
  useEffect(() => { if (currentPeriod && (PERIODS as readonly string[]).includes(currentPeriod)) setPeriod(currentPeriod as Period); }, [currentPeriod, currentId]);
  // Messages clear themselves; errors stay a little longer
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.tone === 'error' ? 8000 : 4000); return () => clearTimeout(t); }, [msg]);
  // Close the date popover on outside click or Escape
  useEffect(() => {
    if (!datesOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !datesRef.current?.contains(e.target as Node)) setDatesOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [datesOpen]);

  function choose(p: Period) {
    setPeriod(p); setMsg(null);
    if (p === 'custom') { setDatesOpen(true); return; }
    setDatesOpen(false);
    const r = latest.find(x => x.period_key === p);
    if (r && r.id !== currentId) { startNav(); router.push(viewHref(r.id, view, tab), { scroll: false }); }
    else if (!r) setMsg({ tone: 'info', text: `No ${PERIOD_NAMES[p].toLowerCase()} report yet. ${canRun ? 'Select Run report to create one.' : 'Ask an admin to run one.'}` });
  }

  async function run() {
    if (busy) return;
    if (customInvalid) { setDatesOpen(true); return; }
    setBusy(true); setDatesOpen(false); setMsg({ tone: 'info', text: 'Starting report…' });
    try {
      const res = await fetch('/api/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period, model, start, end, force: false }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || res.statusText);
      try { sessionStorage.setItem(PENDING_KEY, body.run_id); } catch { /* private mode */ }
      setMsg({ tone: 'info', text: body.note || 'Report started. This page updates by itself.' });
      startNav(); router.push(viewHref(body.run_id, view, tab), { scroll: false });
    } catch (e) {
      setMsg({ tone: 'error', text: 'Could not start the report: ' + (e as Error).message });
    } finally {
      setTimeout(() => setBusy(false), 3000);     // guard against double clicks
    }
  }

  const fmtDay = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="toolbar">
      <div className="seg-wrap" ref={datesRef}>
        <div className="seg" role="radiogroup" aria-label="Reporting period">
          {PERIODS.filter(p => canRun || p !== 'custom').map(p => {
            const has = p === 'custom' || latest.some(x => x.period_key === p);
            return (
              <button key={p} type="button" role="radio" aria-checked={period === p} className={`seg-btn${period === p ? ' on' : ''}${has ? '' : ' empty'}`}
                onClick={() => (p === 'custom' && period === 'custom' ? setDatesOpen(o => !o) : choose(p))}
                title={has ? undefined : 'No stored report yet for this period'} aria-haspopup={p === 'custom' ? 'dialog' : undefined}>
                {p === 'ytd' ? <><span className="lg-only">Year to date</span><span className="sm-only" aria-hidden="true">YTD</span></> : SHORT[p]}
              </button>
            );
          })}
        </div>
        {datesOpen && period === 'custom' && (
          <div className="dates-pop" role="dialog" aria-label="Custom date range">
            <div className="dp-row">
              <label><span>From</span><input type="date" value={start} min={DATA_START} max={REF_DATE} onChange={e => setStart(e.target.value)} /></label>
              <label><span>To</span><input type="date" value={end} min={DATA_START} max={REF_DATE} onChange={e => setEnd(e.target.value)} /></label>
            </div>
            <p className={`dp-note${customInvalid ? ' error' : ''}`}>
              {customInvalid ? 'The start date must be on or before the end date.' : `Data covers ${fmtDay(DATA_START)} to ${fmtDay(REF_DATE)}.`}
            </p>
            <button type="button" className="btn-primary sm" onClick={run} disabled={busy || customInvalid}>Run custom report</button>
          </div>
        )}
      </div>

      {canRun && (<>
      <label className="select">
        <span className="sr-only">AI model</span>
        <select value={model} onChange={e => setModel(e.target.value)} disabled={busy}>
          <option value="claude-sonnet-5-5">Sonnet 5.5</option>
          <option value="claude-haiku-5-5">Haiku 5.5</option>
        </select>
      </label>
      <button type="button" className="btn-primary" onClick={run} disabled={busy} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7-4.5z" /></svg>}
        <span className="btn-label">{busy ? 'Starting…' : 'Run report'}</span>
      </button>
      </>)}

      <div className="tb-float" aria-live="polite">
        {msg && <p className={`tb-msg ${msg.tone}`} role="status">{msg.text}</p>}
      </div>
    </div>
  );
}
