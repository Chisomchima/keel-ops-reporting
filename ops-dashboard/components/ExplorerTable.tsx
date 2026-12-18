'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { toCsv } from '@/lib/csv';
import { dateLong, fmt, NA } from '@/lib/format';
import { Modal } from './Modal';

// One table for every list the user explores: cleaned records and data quality issues.
// Search, dropdown filters and paging run in the browser on the rows the server already sent.
// Clicking a row opens all of its fields in a modal, so the table itself can stay narrow.

export type ColKind = 'text' | 'money' | 'date' | 'list' | 'severity';
export type ExplorerCol = { key: string; label: string; kind?: ColKind; num?: boolean; muted?: boolean; /** detail modal only */ detailOnly?: boolean };
export type ExplorerFilter = { key: string; label: string };
type Row = Record<string, unknown>;

const PAGE = 25;
const SEV_RANK: Record<string, number> = { error: 0, high: 0, warning: 1, medium: 1, info: 2, low: 2 };
const SEV_WORD: Record<string, string> = { error: 'Serious', warning: 'Check', info: 'Note', high: 'High', medium: 'Medium', low: 'Low' };
const SEV_TONE: Record<string, string> = { error: 'crit', high: 'crit', warning: 'warn', medium: 'warn', info: 'neutral', low: 'neutral' };

function show(v: unknown, kind: ColKind = 'text'): ReactNode {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return <span className="mut">{NA}</span>;
  switch (kind) {
    case 'money': return fmt.money(Number(v));
    case 'date': return dateLong(String(v));
    case 'list': return (v as string[]).map(x => <span key={x} className="chip">{x.replace(/_/g, ' ')}</span>);
    case 'severity': return <span className={`sdot ${SEV_TONE[String(v)] ?? 'neutral'}`}><i aria-hidden="true" />{SEV_WORD[String(v)] ?? String(v)}</span>;
    default: return String(v).replace(/_/g, ' ');
  }
}
function download(name: string, rows: Row[]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
const text = (v: unknown) => (Array.isArray(v) ? v.join(' ') : v == null ? '' : String(v)).toLowerCase();

export default function ExplorerTable({ rows, cols, filters = [], flagKey, idKey, noun, exportName, empty = 'Nothing to show for this period.' }: {
  rows: Row[]; cols: ExplorerCol[]; filters?: ExplorerFilter[];
  /** A list field; when set, a "Flagged only / Clean only" dropdown is added. */
  flagKey?: string;
  idKey: string; noun: [string, string];
  /** File name for the CSV button. The CSV holds exactly the rows shown, after search and filters. */
  exportName?: string; empty?: string;
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Record<string, string>>({});
  const [flag, setFlag] = useState<'all' | 'flagged' | 'clean'>('all');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Row | null>(null);

  // Dropdown options come from the data, most common first, so empty choices are never offered.
  const options = useMemo(() => Object.fromEntries(filters.map(f => {
    const counts = new Map<string, number>();
    for (const r of rows) { const v = r[f.key] == null || r[f.key] === '' ? '(blank)' : String(r[f.key]); counts.set(v, (counts.get(v) ?? 0) + 1); }
    const sorted = [...counts].sort((a, b) => (SEV_RANK[a[0]] ?? 9) - (SEV_RANK[b[0]] ?? 9) || b[1] - a[1]);
    return [f.key, sorted];
  })), [rows, filters]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(r => {
      for (const [k, v] of Object.entries(sel)) {
        if (!v) continue;
        const cell = r[k] == null || r[k] === '' ? '(blank)' : String(r[k]);
        if (cell !== v) return false;
      }
      if (flagKey && flag !== 'all') {
        const has = Array.isArray(r[flagKey]) && (r[flagKey] as unknown[]).length > 0;
        if ((flag === 'flagged') !== has) return false;
      }
      return !needle || cols.some(c => text(r[c.key]).includes(needle));
    });
  }, [rows, sel, flag, flagKey, q, cols]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const p = Math.min(page, pages - 1);
  const slice = shown.slice(p * PAGE, p * PAGE + PAGE);
  const tableCols = cols.filter(c => !c.detailOnly);
  const filtered = !!q || Object.values(sel).some(Boolean) || flag !== 'all';
  const reset = () => { setQ(''); setSel({}); setFlag('all'); setPage(0); };
  const flaggedCount = flagKey ? rows.filter(r => Array.isArray(r[flagKey]) && (r[flagKey] as unknown[]).length).length : 0;

  if (!rows.length) return <p className="empty-line">{empty}</p>;

  return (
    <div className="explorer">
      <div className="ex-bar">
        <label className="search">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
          <span className="sr-only">Search {noun[1]}</span>
          <input type="search" value={q} placeholder={`Search ${noun[1]}`} onChange={e => { setQ(e.target.value); setPage(0); }} />
        </label>
        {filters.map(f => (
          <div key={f.key} className="select">
            <select aria-label={f.label} value={sel[f.key] ?? ''} onChange={e => { setSel(s => ({ ...s, [f.key]: e.target.value })); setPage(0); }}>
              <option value="">{`All ${f.label.toLowerCase()}`}</option>
              {options[f.key].map(([v, n]) => <option key={v} value={v}>{v.replace(/_/g, ' ')} ({n})</option>)}
            </select>
          </div>
        ))}
        {flagKey && (
          <div className="select">
            <select aria-label="Data quality flags" value={flag} onChange={e => { setFlag(e.target.value as typeof flag); setPage(0); }}>
              <option value="all">All records</option>
              <option value="flagged">Flagged only ({flaggedCount})</option>
              <option value="clean">Clean only ({rows.length - flaggedCount})</option>
            </select>
          </div>
        )}
        <div className="ex-right">
          {filtered && <button type="button" className="link-btn" onClick={reset}>Clear</button>}
          <span className="ex-count tnum">{shown.length === rows.length ? `${fmt.num(rows.length)} ${rows.length === 1 ? noun[0] : noun[1]}` : `${fmt.num(shown.length)} of ${fmt.num(rows.length)}`}</span>
          {exportName && <button type="button" className="dl" disabled={!shown.length} onClick={() => download(exportName, shown)}
            title={`Download the ${fmt.num(shown.length)} ${shown.length === 1 ? noun[0] : noun[1]} shown, as a spreadsheet file`}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13h10" /></svg>CSV</button>}
        </div>
      </div>

      {shown.length === 0 ? <p className="empty-line">No {noun[1]} match these filters. <button type="button" className="link-btn" onClick={reset}>Clear filters</button></p> : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={`${noun[1]} table`}>
          <table className="dt ex-table">
            <thead><tr>{tableCols.map(c => <th key={c.key} scope="col" className={c.num ? 'n' : ''}>{c.label}</th>)}<th className="sr-only">Open</th></tr></thead>
            <tbody>
              {slice.map((r, i) => {
                const flagged = flagKey && Array.isArray(r[flagKey]) && (r[flagKey] as unknown[]).length > 0;
                return (
                  <tr key={String(r[idKey] ?? '') + i} className={flagged ? 'flagged' : ''} onClick={() => setOpen(r)}>
                    {tableCols.map((c, j) => (
                      <td key={c.key} className={`${c.num ? 'n' : ''}${c.muted ? ' mut' : ''}`}>
                        {j === 0
                          ? <button type="button" className="row-open" onClick={e => { e.stopPropagation(); setOpen(r); }}>{show(r[c.key], c.kind)}</button>
                          : show(r[c.key], c.kind)}
                      </td>
                    ))}
                    <td className="row-chev" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" /></svg></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="ex-pages" aria-label="Pages">
          <button type="button" className="btn-ghost" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</button>
          <span className="mut tnum">Page {p + 1} of {pages}</span>
          <button type="button" className="btn-ghost" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</button>
        </nav>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? String(open[idKey] ?? noun[0]) : ''}
        meta={flagKey && open && Array.isArray(open[flagKey]) && (open[flagKey] as unknown[]).length ? <span className="sdot warn"><i aria-hidden="true" />Has data quality flags</span> : null}>
        {open && (
          <dl className="kv">
            {cols.filter(c => c.key !== idKey).map(c => <div key={c.key}><dt>{c.label}</dt><dd>{show(open[c.key], c.kind)}</dd></div>)}
          </dl>
        )}
      </Modal>
    </div>
  );
}
