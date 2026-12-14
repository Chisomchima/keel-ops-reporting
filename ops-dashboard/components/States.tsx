import type { ReactNode } from 'react';

export function EmptyState({ title, children, tone = 'neutral' }: { title: string; children?: ReactNode; tone?: 'neutral' | 'crit' }) {
  return (
    <section className={`state panel ${tone}`}>
      <svg viewBox="0 0 48 48" aria-hidden="true" className="state-icon">
        {tone === 'crit'
          ? <><circle cx="24" cy="24" r="17" /><path d="M24 15v11M24 32v.5" /></>
          : <><rect x="9" y="11" width="30" height="26" rx="6" /><path d="M16 29v-5M22 29v-9M28 29v-7M34 29v-3" /></>}
      </svg>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Shown while n8n is still working on a run. The steps describe the pipeline; they are not live progress. */
export function RunningState({ label }: { label: string }) {
  return (
    <>
      <section className="state panel running" aria-live="polite">
        <div className="progress" aria-hidden="true"><span /></div>
        <h2>Generating your report</h2>
        <p className="mut">{label}. This usually takes under a minute; the page updates by itself.</p>
        <ol className="steps">
          <li>Pull Sales, Project Delivery and People data</li>
          <li>Clean records and calculate KPIs</li>
          <li>AI analysis, checked against the figures</li>
          <li>Save the report</li>
        </ol>
      </section>
      <Skeleton />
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
