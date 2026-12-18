'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PERIOD_NAMES } from '@/lib/format';
import type { RunOption } from '@/lib/types';
import { viewHref, type ViewKey } from '@/lib/views';
import { startNav } from './NavProgress';
import { RUN_LABEL, RUN_TONE, StatusDot } from './ui';

/** One menu for everything about you and past reports: who you are, what your role can see, report history and sign out. */
export default function AccountMenu({ user, role, sees, runs, currentId, view = 'overview', tab }: {
  user: string; role: string; sees: string; runs: RunOption[]; currentId?: string; view?: ViewKey; tab?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    ref.current?.querySelector<HTMLElement>('.am-panel button, .am-panel a')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const initials = user.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';
  const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="account-menu" ref={ref}>
      <button type="button" className="am-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="avatar" aria-hidden="true">{initials}</span>
        <span className="am-name">{user}</span>
        <svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {open && (
        <div className="am-panel">
          <div className="am-who">
            <span className="avatar lg" aria-hidden="true">{initials}</span>
            <div><b>{user}</b><span className="mut">{role}</span></div>
          </div>
          <p className="am-sees">{sees}</p>

          <div className="am-section">
            <div className="am-label">Report history <span className="count tnum">{runs.length}</span></div>
            {runs.length === 0 ? <p className="mut small">No reports yet.</p> : (
              <ul className="am-history">
                {runs.map(r => (
                  <li key={r.id}>
                    <button type="button" className="hi-item" aria-current={r.id === currentId ? 'true' : undefined}
                      onClick={() => { setOpen(false); if (r.id !== currentId) { startNav(); router.push(viewHref(r.id, view, tab)); } }}>
                      <span className="hi-main">{PERIOD_NAMES[r.period_key] ?? r.period_label}<span className="mut"> · {r.period_label.replace(/^[^(]*\(|\)$/g, '')}</span></span>
                      <span className="hi-sub"><StatusDot tone={RUN_TONE[r.status] ?? 'neutral'}>{RUN_LABEL[r.status] ?? r.status}</StatusDot><span className="mut tnum">Made {when(r.created_at)}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form method="post" action="/api/logout" className="am-foot">
            <button type="submit" className="btn-ghost full">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3.5v10H6M10 5l3 3-3 3M13 8H6.5" /></svg>Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
