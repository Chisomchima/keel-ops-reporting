import Link from 'next/link';
import type { ReactNode } from 'react';
import { tabsOf, viewHref, type ViewKey } from '@/lib/views';

export type TabBadges = Record<string, { text: string; tone: 'crit' | 'warn' | 'neutral' }>;

/**
 * The tab strip at the top of every view. Tabs are links (the tab lives in the URL), so each one
 * can be shared or opened in a new tab and the server only renders the selected one.
 */
export default function Tabs({ runId, view, tab, badges = {}, aside }: { runId: string; view: ViewKey; tab: string; badges?: TabBadges; aside?: ReactNode }) {
  return (
    <div className="tabs-row">
      <nav className="tabs" aria-label="Sections of this page">
        {tabsOf(view).map(t => {
          const b = badges[t.key], on = t.key === tab;
          return (
            <Link key={t.key} href={viewHref(runId, view, t.key)} scroll={false} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
              {t.label}
              {b && <span className={`sb-badge ${b.tone}`}>{b.text}</span>}
            </Link>
          );
        })}
      </nav>
      {aside && <div className="tabs-aside">{aside}</div>}
    </div>
  );
}
