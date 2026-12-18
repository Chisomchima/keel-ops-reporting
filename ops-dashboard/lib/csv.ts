// One CSV format for the export API and the Records table's download button.
const cell = (v: unknown) => {
  const s = v == null ? '' : Array.isArray(v) ? v.join('|') : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;          // no spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function toCsv(rows: Record<string, unknown>[]) {
  const cols = rows.length ? Object.keys(rows[0]).filter(c => c !== 'id' && c !== 'run_id') : [];
  return [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n');
}
