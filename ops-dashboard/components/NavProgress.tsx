'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// Instant feedback for every navigation. Changing only the query string (?view=, ?run=) does not
// show Next's loading screen, so without this a click looks like nothing happened.
// Starts on any internal link click or on a `keel:navstart` event (sent before router.push),
// and finishes as soon as the URL the server rendered has changed.
export const startNav = () => window.dispatchEvent(new Event('keel:navstart'));

export default function NavProgress() {
  const pathname = usePathname();
  const params = useSearchParams();
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setPending = (on: boolean) => {
    if (on) document.documentElement.dataset.nav = 'pending';
    else delete document.documentElement.dataset.nav;
  };

  useEffect(() => {
    const start = () => {
      setState('loading'); setPending(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { setState('idle'); setPending(false); }, 15000);   // never get stuck
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
      if (url.pathname + url.search === location.pathname + location.search) return;   // same page (or hash only)
      a.setAttribute('data-pending', '');
      start();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('keel:navstart', start);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('keel:navstart', start); };
  }, []);

  // The new page has rendered: finish the bar and clear pending marks
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    setPending(false);
    document.querySelectorAll('[data-pending]').forEach(el => el.removeAttribute('data-pending'));
    setState(s => (s === 'loading' ? 'done' : s));
    const t = setTimeout(() => setState('idle'), 350);
    return () => clearTimeout(t);
  }, [pathname, params]);

  return <div className={`nav-bar ${state}`} role="progressbar" aria-hidden={state === 'idle'} aria-label="Loading" />;
}
