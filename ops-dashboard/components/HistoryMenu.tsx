'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PERIOD_NAMES } from '@/lib/format';
import type { RunOption } from '@/lib/types';
import { viewHref, type ViewKey } from '@/lib/views';
import { startNav } from './NavProgress';
import { RUN_LABEL, RUN_TONE, StatusDot } from './ui';

// Report history as a lightweight popover (keyboard: Enter/Space opens, Escape closes, arrows move).
export default function HistoryMenu({ runs, currentId, view = 'overview', tab }: { runs: RunOption[]; currentId?: string; view?: ViewKey; tab?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    ref.current?.querySelector<HTMLButtonElement>('[aria-current="true"], .hi-item')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.hi-item') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return (
    <div className="history" ref={ref}>
      <button type="button" className="btn-ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 4.8V8l2.2 1.4" /></svg>
        History <span className="count tnum">{runs.length}</span>
      </button>
      {open && (
        <div className="popover" role="menu" aria-label="Previous reports" onKeyDown={onKey}>
          {runs.map(r => (
            <button key={r.id} type="button" role="menuitem" className="hi-item" aria-current={r.id === currentId ? 'true' : undefined}
              onClick={() => { setOpen(false); if (r.id !== currentId) { startNav(); router.push(viewHref(r.id, view, tab)); } }}>
              <span className="hi-main">{PERIOD_NAMES[r.period_key] ?? r.period_label}<span className="mut"> · {r.period_label.replace(/^[^(]*\(|\)$/g, '')}</span></span>
              <span className="hi-sub"><StatusDot tone={RUN_TONE[r.status] ?? 'neutral'}>{RUN_LABEL[r.status] ?? r.status}</StatusDot>
                <span className="mut tnum">{new Date(r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
