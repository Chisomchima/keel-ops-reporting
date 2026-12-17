import type { ReactNode } from 'react';
import { ACCESS, canRun } from '@/lib/access';
import { getSession } from '@/lib/auth';
import { dateRange, dateTime, modelName, PERIOD_NAMES } from '@/lib/format';
import type { LatestPerPeriod, ReportRun, RunOption } from '@/lib/types';
import { VIEWS, type ViewKey } from '@/lib/views';
import { Brand } from './Brand';
import { RunDetails } from './Diagnostics';
import HistoryMenu from './HistoryMenu';
import { ModalButton } from './Modal';
import Sidebar, { type Badges } from './Sidebar';
import Tabs, { type TabBadges } from './Tabs';
import Toolbar from './Toolbar';
import { RUN_LABEL, RUN_TONE, StatusDot } from './ui';

/** Top bar, sidebar, report header and the view's tabs. Every view sits inside this shell. */
export async function Shell({ runs, latest, run, view = 'overview', tab, badges, tabBadges, tabAside, children }: {
  runs: RunOption[]; latest: LatestPerPeriod[]; run?: ReportRun; view?: ViewKey; tab?: string;
  badges?: Badges; tabBadges?: TabBadges; tabAside?: ReactNode; children: ReactNode;
}) {
  const viewLabel = VIEWS.find(v => v.key === view)?.label ?? 'Overview';
  const ready = !!run && run.status !== 'running' && !!run.metrics;
  const session = await getSession();
  const access = session ? ACCESS[session.role] : null;
  return (
    <>
      <a className="skip" href="#content">Skip to report</a>
      <div className="topbar">
        <div className="topbar-in">
          <Brand />
          <div className="topbar-controls">
            <Toolbar latest={latest} currentPeriod={run?.period_key} currentId={run?.id} view={view} tab={tab} canRun={!!session && canRun(session.role)} />
            {runs.length > 0 && <HistoryMenu runs={runs} currentId={run?.id} view={view} tab={tab} />}
            {session && access && (
              <form className="account" method="post" action="/api/logout">
                <span className="account-who"><b>{session.user}</b> · {access.label}</span>
                <button type="submit">Sign out</button>
              </form>
            )}
          </div>
        </div>
      </div>
      <div className="app">
        <Sidebar runId={run?.id} view={view} badges={badges} disabled={!ready} allowed={access?.views ?? []} />
        <div className="app-main">
          <header className="report-head">
            <div className="rh-row">
              <div className="rh-text">
                {run && <div className="rh-period">{PERIOD_NAMES[run.period_key] ?? 'Custom'} · {dateRange(run.period_start, run.period_end)}</div>}
                <div className="rh-title">
                  <h1>{view === 'overview' || !ready ? 'Operations report' : viewLabel}</h1>
                  {run && <StatusDot tone={RUN_TONE[run.status] ?? 'neutral'}>{RUN_LABEL[run.status] ?? run.status}</StatusDot>}
                </div>
              </div>
              {ready && run && (
                <ModalButton label="Run details" title="Run details" meta={`${PERIOD_NAMES[run.period_key] ?? 'Custom'} · ${dateRange(run.period_start, run.period_end)}`}
                  icon={<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 7.2v4M8 4.8v.1" /></svg>}>
                  <RunDetails run={run} />
                </ModalButton>
              )}
            </div>
            {run && view === 'overview' && (
              <dl className="rh-meta">
                <div><dt>Compared with</dt><dd>{run.previous_start ? dateRange(run.previous_start, run.previous_end) : 'No comparison'}</dd></div>
                <div><dt>Generated</dt><dd>{dateTime(run.created_at)}</dd></div>
                <div><dt>Analysis</dt><dd>{modelName(run.model ?? run.requested_model)}</dd></div>
              </dl>
            )}
          </header>
          {ready && run && tab && <Tabs runId={run.id} view={view} tab={tab} badges={tabBadges} aside={tabAside} />}
          <main id="content" className="content">{children}</main>
          <footer className="foot"><b>Keel</b> · operations reporting for Koya Talent. Figures are calculated from the source systems; narrative sections are AI-generated and checked against those figures.</footer>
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
