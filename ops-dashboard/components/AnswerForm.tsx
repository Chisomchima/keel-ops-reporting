'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

// One answer to one of the report's open questions. Saved through /api/review → n8n → Supabase;
// the next report uses it. Settings questions get their choices; questions about specific records get
// "keep what the report did", which covers exactly those records.
type Props = { department: string; topic: string; kind: 'setting' | 'records'; fingerprint?: string; seen?: string[];
  current?: string; canReopen?: boolean; label?: string };

const COMMON = ['NGN', 'USD', 'GBP', 'EUR'];
const CHOICES: Record<string, { value: string; name: string; note: string }[]> = {
  ambiguous_date: [
    { value: 'DMY', name: 'Day first', note: '03/04/2026 is 3 April 2026' },
    { value: 'MDY', name: 'Month first', note: '03/04/2026 is 4 March 2026' },
  ],
  spend_mode: [
    { value: 'monthly_repeated', name: 'One monthly budget', note: 'The same amount is repeated on every lead in a month. Counted once a month.' },
    { value: 'per_record', name: 'A cost for each lead', note: 'Each row has its own cost. All rows are added up.' },
  ],
};

export default function AnswerForm({ department, topic, kind, fingerprint, seen = [], current, canReopen, label = 'Answer this' }: Props) {
  const router = useRouter();
  const codes = [...new Set([...seen.filter(c => /^[A-Z]{3}$/.test(c)), ...COMMON])];
  const [value, setValue] = useState(current ?? '');
  const [other, setOther] = useState(current && topic === 'currency' && !codes.includes(current) ? current : '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

  const answer = kind === 'records' ? (value === 'accept' ? 'accept' : '') : topic === 'currency' && value === 'other' ? other.trim().toUpperCase() : value;
  const ready = !!answer && (topic !== 'currency' || /^[A-Z]{3}$/.test(answer));

  async function send(a: string) {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch('/api/review', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ department, topic, answer: a, note: note || null, fingerprint }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ tone: 'error', text: data.error ?? 'The answer could not be saved. Try again.' }); return; }
      setMsg({ tone: 'ok', text: a === 'reopen' ? 'Done. The next report will ask this again.' : 'Saved. The next report will use your answer.' });
      router.refresh();
    } catch {
      setMsg({ tone: 'error', text: 'The dashboard could not be reached. Check your connection and try again.' });
    } finally { setBusy(false); }
  }

  const radio = (v: string, name: string, note?: string) => (
    <label key={v} className={`rp-choice ${value === v ? 'on' : ''}`}>
      <input type="radio" name={`a-${department}-${topic}`} value={v} checked={value === v} onChange={() => setValue(v)} />
      <span><b>{name}</b>{note && <span className="mut">{note}</span>}</span>
    </label>
  );

  return (
    <details className="answer-wrap">
      <summary>{label}</summary>
      <form className="answer" onSubmit={e => { e.preventDefault(); if (ready && !busy) send(answer); }}>
        <fieldset className="rp-field">
          <legend className="rp-label">Your answer</legend>
          {topic === 'currency' && (<>
            <div className="answer-codes">{codes.map(c => radio(c, c, seen.includes(c) ? 'Seen in the data' : undefined))}{radio('other', 'Another currency')}</div>
            {value === 'other' && (
              <label className="answer-other">Three-letter code
                <input value={other} onChange={e => setOther(e.target.value)} maxLength={3} placeholder="KES" autoCapitalize="characters"
                  aria-invalid={!!other && !/^[A-Za-z]{3}$/.test(other)} />
              </label>
            )}
          </>)}
          {CHOICES[topic]?.map(c => radio(c.value, c.name, c.note))}
          {kind === 'records' && (<>
            {radio('accept', 'Keep what the report did', 'I have checked these records and the report\u2019s choice is right.')}
            <p className="rp-hint">Or fix the records in the source. Once the data is right, the question goes away by itself on the next report.</p>
          </>)}
        </fieldset>
        <label className="answer-note"><span>Note <span className="mut">(optional)</span></span>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} placeholder="What you checked, or who confirmed it" />
        </label>
        {msg && <p className={msg.tone === 'error' ? 'rp-error' : 'answer-ok'} role={msg.tone === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
        <div className="rp-actions">
          {canReopen && <button type="button" className="btn-ghost" disabled={busy} onClick={() => send('reopen')}>Ask this again</button>}
          <button type="submit" className="btn-primary" disabled={!ready || busy}>{busy ? 'Saving…' : 'Save answer'}</button>
        </div>
      </form>
    </details>
  );
}
