import type { ReactNode } from 'react';
import { ACCESS, canRun, seesWholeReport } from '@/lib/access';
import { getSession } from '@/lib/auth';
import { dateRange, dateTime, PERIOD_NAMES } from '@/lib/format';
import type { Role } from '@/lib/roles';
import type { LatestPerPeriod, ReportRun, RunOption } from '@/lib/types';
import { VIEWS, type ViewKey } from '@/lib/views';
import AccountMenu from './AccountMenu';
import { Brand } from './Brand';
import { RunDetails } from './Diagnostics';
import { ModalButton } from './Modal';
import Sidebar, { type Badges } from './Sidebar';
import Tabs, { type TabBadges } from './Tabs';
import Toolbar from './Toolbar';
import { RUN_LABEL, RUN_TONE, StatusDot } from './ui';

function whatYouSee(role: Role) {
  if (role === 'admin') return 'You can see every page, every record, and run new reports.';
  if (seesWholeReport(role)) return 'You can see every page. Individual People records are hidden.';
  return `You can see the ${ACCESS[role].views.map(v => VIEWS.find(x => x.key === v)?.label).join(', ')} page only.`;
}

/** Top bar, sidebar, report heading and the view's tabs. Every view sits inside this shell. */
export async function Shell({ runs, latest, run, view = 'overview', tab, badges, tabBadges, tabAside, children }: {
  runs: RunOption[]; latest: LatestPerPeriod[]; run?: ReportRun; view?: ViewKey; tab?: string;
  badges?: Badges; tabBadges?: TabBadges; tabAside?: ReactNode; children: ReactNode;
}) {
  const viewLabel = VIEWS.find(v => v.key === view)?.label ?? 'Overview';
  const ready = !!run && run.status !== 'running' && !!run.metrics;
  const session = await getSession();
  const access = session ? ACCESS[session.role] : null;
  const currency = run?.dq_summary?.currency;
  return (
    <>
      <a className="skip" href="#content">Skip to report</a>
      <header className="topbar">
        <div className="topbar-in">
          <Brand />
          <Toolbar latest={latest} currentPeriod={run?.period_key} currentId={run?.id} view={view} tab={tab} canRun={!!session && canRun(session.role)} />
          {session && access && <AccountMenu user={session.user} role={access.label} sees={whatYouSee(session.role)} runs={runs} currentId={run?.id} view={view} tab={tab} />}
        </div>
      </header>
      <div className="app">
        <Sidebar runId={run?.id} view={view} badges={badges} disabled={!ready} allowed={access?.views ?? []} />
        <div className="app-main">
          <div className="report-head">
            <div className="rh-title">
              <h1>{view === 'overview' || !ready ? 'Operations report' : viewLabel}</h1>
              {run && <StatusDot tone={RUN_TONE[run.status] ?? 'neutral'}>{RUN_LABEL[run.status] ?? run.status}</StatusDot>}
            </div>
            {run && (
              <div className="rh-line">
                <b>{PERIOD_NAMES[run.period_key] ?? 'Custom dates'}</b>, {dateRange(run.period_start, run.period_end)}
                <span className="rh-sep" aria-hidden="true">·</span>
                {run.previous_start ? <>compared with {dateRange(run.previous_start, run.previous_end)}</> : 'no earlier period to compare with'}
                <span className="rh-sep" aria-hidden="true">·</span>
                made {dateTime(run.created_at)}
                {ready && (<>
                  <span className="rh-sep" aria-hidden="true">·</span>
                  <ModalButton variant="link" label="About this report" title="About this report" meta={`${PERIOD_NAMES[run.period_key] ?? 'Custom dates'} · ${dateRange(run.period_start, run.period_end)}`}>
                    <RunDetails run={run} />
                  </ModalButton>
                </>)}
              </div>
            )}
            {ready && <p className="rh-currency">{currency ? `Amounts are in ${currency}.` : 'Amounts are plain numbers: the currency has not been confirmed yet.'}</p>}
          </div>
          {ready && run && tab && <Tabs runId={run.id} view={view} tab={tab} badges={tabBadges} aside={tabAside} />}
          <main id="content" className="content">{children}</main>
          <footer className="foot"><b>Keel</b> · operations reporting for Koya Talent. Numbers are worked out directly from the source systems. Written summaries come from AI and are checked against those numbers.</footer>
        </div>
      </div>
    </>
  );
}

/** A note strip for run-level messages (partial run, comparison caveats). */
export function Notice({ tone, items }: { tone: 'info' | 'warn' | 'crit'; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className={`notice ${tone}`} role={tone === 'info' ? 'note' : 'alert'}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.8v.1" /></svg>
      <ul>{items.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </div>
  );
}
