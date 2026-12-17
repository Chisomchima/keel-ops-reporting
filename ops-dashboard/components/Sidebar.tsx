import Link from 'next/link';
import type { ReactNode } from 'react';
import { VIEWS, viewHref, type ViewKey } from '@/lib/views';

export type Badges = Partial<Record<ViewKey, { text: string; tone: 'crit' | 'warn' | 'neutral' }>>;

const ICONS: Record<ViewKey, ReactNode> = {
  overview: <><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1.2" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1.2" /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1.2" /><rect x="9" y="9" width="4.5" height="4.5" rx="1.2" /></>,
  sales: <path d="M2.5 11.5 6 8l2.5 2.5L13.5 5M10 5h3.5v3.5" />,
  delivery: <><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3M5.5 9.5l1.5 1.5 3-3" /></>,
  people: <><circle cx="6" cy="5.5" r="2.2" /><path d="M2 13c.6-2.2 2.1-3.3 4-3.3s3.4 1.1 4 3.3M10.5 3.5a2.2 2.2 0 0 1 0 4.2M12 9.9c1 .5 1.7 1.5 2 3.1" /></>,
  risks: <><path d="M8 2.2 14 13H2z" /><path d="M8 6.5v3M8 11.3v.1" /></>,
  quality: <><path d="M8 2 13 4v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" /><path d="m5.8 8.2 1.6 1.6 2.9-3" /></>,
};

/** Report navigation. Desktop: a sticky left rail. Phones: a scrollable bar under the top bar.
 *  Each item opens a view; the view's own tabs (components/Tabs.tsx) split it into focused pages. */
export default function Sidebar({ runId, view, badges = {}, disabled, allowed }: { runId?: string; view: ViewKey; badges?: Badges; disabled?: boolean; allowed: readonly ViewKey[] }) {
  const views = VIEWS.filter(v => allowed.includes(v.key));
  const groups = [...new Set(views.map(v => v.group))];
  return (
    <nav className="sidebar" aria-label="Report sections">
      {groups.map(g => (
        <div key={g} className="sb-group">
          <div className="sb-label">{g}</div>
          <ul>
            {views.filter(v => v.group === g).map(v => {
              const b = badges[v.key];
              const inner = (<>
                <svg viewBox="0 0 16 16" aria-hidden="true">{ICONS[v.key]}</svg>
                <span className="sb-text">{v.label}</span>
                {b && <span className={`sb-badge ${b.tone}`}>{b.text}</span>}
              </>);
              return (
                <li key={v.key}>
                  {disabled
                    ? <span className="sb-item off" aria-disabled="true">{inner}</span>
                    : <Link href={viewHref(runId, v.key)} className={`sb-item${view === v.key ? ' on' : ''}`} aria-current={view === v.key ? 'page' : undefined} scroll={false}>{inner}</Link>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
