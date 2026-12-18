'use client';
import { useState } from 'react';
import type { Insights } from '@/lib/types';
import { Illustration, Prose, SEVERITY_TONE, StatusDot } from './ui';

type Risk = Insights['risks_and_anomalies'][number];
type Action = Insights['recommended_actions'][number];

const SEV_RANK = { high: 0, medium: 1, low: 2 } as const;
const SEV_NAME = { high: 'High', medium: 'Medium', low: 'Low' } as const;
const PRIORITY_NAME = { now: 'Do now', next: 'Do next', later: 'Later' } as const;
const distinct = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** A dropdown for filtering a list. Hidden when there is only one choice, since it could not narrow anything. */
function Filter({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  if (options.length < 2) return null;
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">All {label.toLowerCase()}</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

/** Risks, most severe first. High risks open by default; the evidence the AI cited sits inside. */
export function RiskList({ risks, empty = 'Nothing worrying stood out in this period.', showDept }: { risks: Risk[]; empty?: string; showDept?: boolean }) {
  if (!risks.length) return <div className="empty-illo"><Illustration name="all-checked" size={150} /><p className="empty-line">{empty}</p></div>;
  const sorted = [...risks].sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);
  return (
    <ol className="risks">
      {sorted.map((r, i) => (
        <li key={r.title + i} className={`risk ${r.severity}`}>
          <details open={r.severity === 'high'}>
            <summary>
              <span className={`sev-tag ${r.severity}`}><i aria-hidden="true" />{SEV_NAME[r.severity]}</span>
              <span className="risk-title">{r.title}</span>
              {showDept ? <span className="dept-tag">{r.department}</span> : <span />}
              <svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
            </summary>
            <div className="risk-body">
              <span className="rb-label">Why we flagged it</span>
              <Prose text={r.evidence} />
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

/** A compact list of actions, for a department's Insights tab. */
export function ActionList({ actions, empty }: { actions: Action[]; empty: string }) {
  if (!actions.length) return <p className="empty-line">{empty}</p>;
  const order = { now: 0, next: 1, later: 2 } as const;
  return (
    <ol className="acts">
      {[...actions].sort((a, b) => order[a.priority] - order[b.priority]).map((a, i) => (
        <li key={a.action + i} className="act flat">
          <span className={`prio ${a.priority}`}>{PRIORITY_NAME[a.priority]}</span>
          <div>
            <p className="act-title">{a.action}</p>
            <p className="act-owner">{a.owner}</p>
            <p className="act-why">{a.rationale}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Risks tab: every risk, filterable by department and severity. */
export function RiskMonitor({ risks }: { risks: Risk[] }) {
  const [dept, setDept] = useState('');
  const [sev, setSev] = useState('');
  const shown = risks.filter(r => (!dept || r.department === dept) && (!sev || r.severity === sev));
  const count = (s: keyof typeof SEV_RANK) => risks.filter(r => r.severity === s).length;
  return (
    <section className="panel" aria-labelledby="h-risks">
      <div className="panel-head">
        <h2 id="h-risks">Things to watch</h2>
        {risks.length > 0 && <span className="sev-summary">
          {(['high', 'medium', 'low'] as const).map(s => count(s) > 0 && <StatusDot key={s} tone={SEVERITY_TONE[s]}>{count(s)} {s}</StatusDot>)}
        </span>}
      </div>
      {risks.length > 1 && (
        <div className="ex-bar">
          <Filter label="Departments" value={dept} options={distinct(risks.map(r => r.department))} onChange={setDept} />
          <Filter label="Severities" value={sev} options={(['high', 'medium', 'low'] as const).filter(s => count(s) > 0)} onChange={setSev} />
          {(dept || sev) && <div className="ex-right"><button type="button" className="link-btn" onClick={() => { setDept(''); setSev(''); }}>Clear</button>
            <span className="ex-count tnum">{shown.length} of {risks.length}</span></div>}
        </div>
      )}
      <RiskList risks={shown} showDept empty={risks.length ? 'Nothing matches these filters.' : undefined} />
    </section>
  );
}

const LANES = [{ key: 'now', title: 'Do now' }, { key: 'next', title: 'Do next' }, { key: 'later', title: 'Later' }] as const;

/** Actions tab: recommendations in Now / Next / Later lanes, filterable by owner. */
export function ActionCentre({ actions }: { actions: Action[] }) {
  const [owner, setOwner] = useState('');
  const shown = actions.filter(a => !owner || a.owner === owner);
  return (
    <section className="panel" aria-labelledby="h-actions">
      <div className="panel-head">
        <h2 id="h-actions">Suggested actions</h2>
        {actions.length > 0 && <span className="mut">{actions.length} {actions.length === 1 ? 'action' : 'actions'}</span>}
      </div>
      {actions.length > 1 && (
        <div className="ex-bar">
          <Filter label="Owners" value={owner} options={distinct(actions.map(a => a.owner))} onChange={setOwner} />
          {owner && <div className="ex-right"><button type="button" className="link-btn" onClick={() => setOwner('')}>Clear</button></div>}
        </div>
      )}
      {actions.length === 0 ? <p className="empty-line">No actions needed this period.</p> : (
        <div className="lanes">
          {LANES.map(l => {
            const items = shown.filter(a => a.priority === l.key);
            return (
              <div key={l.key} className={`lane ${l.key}`}>
                <div className="lane-head"><span className="lane-title">{l.title}</span><span className="lane-count tnum">{items.length}</span></div>
                {items.length === 0 ? <p className="lane-empty">Nothing here.</p> : (
                  <ol className="acts">
                    {items.map((a, i) => (
                      <li key={a.action + i} className="act">
                        <span className="act-n tnum" aria-hidden="true">{i + 1}</span>
                        <div>
                          <p className="act-title">{a.action}</p>
                          <p className="act-owner"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5" /></svg>{a.owner}</p>
                          <p className="act-why">{a.rationale}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
