import type { ReactNode } from 'react';
import { Illustration, type IllustrationName } from './ui';

export function EmptyState({ title, children, tone = 'neutral', illo }: { title: string; children?: ReactNode; tone?: 'neutral' | 'crit'; illo?: IllustrationName }) {
  return (
    <section className={`state panel ${tone}`}>
      <Illustration name={illo ?? (tone === 'crit' ? 'no-signal' : 'empty')} size={180} />
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Shown while n8n is still working on a report. The steps describe what happens; they are not live progress. */
export function RunningState({ label }: { label: string }) {
  return (
    <>
      <section className="state panel running" aria-live="polite">
        <Illustration name="data-flow" size={220} />
        <div className="progress" aria-hidden="true"><span /></div>
        <h2>Making your report</h2>
        <p className="mut">{label}. This usually takes under a minute. The page updates by itself, so you can wait here.</p>
        <ol className="steps">
          <li>Read the Sales, Project Delivery and People data</li>
          <li>Clean it up and work out the numbers</li>
          <li>Write the summary with AI, and check it against the numbers</li>
          <li>Save the report</li>
        </ol>
      </section>
    </>
  );
}

export function Skeleton() {
  return (
    <div className="skel" aria-hidden="true">
      <div className="panel skel-hero"><i style={{ width: '22%' }} /><i className="lg" style={{ width: '78%' }} /><i className="lg" style={{ width: '64%' }} /><i style={{ width: '90%' }} /><i style={{ width: '70%' }} /></div>
      <div className="panel skel-kpis">{Array.from({ length: 3 }, (_, c) => <div key={c}>{Array.from({ length: 3 }, (_, r) => <div key={r} className="sk-kpi"><i style={{ width: '40%' }} /><i className="xl" style={{ width: '60%' }} /><i style={{ width: '50%' }} /></div>)}</div>)}</div>
    </div>
  );
}
