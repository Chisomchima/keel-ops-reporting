'use client';
import { useEffect, useState } from 'react';
import { PENDING_KEY } from './Toolbar';

// A quiet confirmation when the report this browser started has finished.
export default function ReadyToast({ runId, status }: { runId: string; status: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let pending: string | null = null;
    try { pending = sessionStorage.getItem(PENDING_KEY); } catch { return; }
    if (pending !== runId || status === 'running') return;
    sessionStorage.removeItem(PENDING_KEY);
    setText(status === 'failed' ? 'The report failed. Details are below.' : status === 'partial' ? 'Report ready, with some sources missing.' : 'Your report is ready.');
    const t = setTimeout(() => setText(null), 5000);
    return () => clearTimeout(t);
  }, [runId, status]);
  if (!text) return null;
  return (
    <div className={`toast ${status}`} role="status">
      <svg viewBox="0 0 16 16" aria-hidden="true">{status === 'failed' ? <path d="M5 5l6 6M11 5l-6 6" /> : <path d="M3.5 8.5 6.5 11.5 12.5 5" />}</svg>
      {text}
      <button type="button" onClick={() => setText(null)} aria-label="Dismiss">×</button>
    </div>
  );
}
