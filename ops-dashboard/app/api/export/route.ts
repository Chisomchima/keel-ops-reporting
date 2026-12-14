import { NextResponse } from 'next/server';
import { getCleanTable, isCleanSource } from '@/lib/supabase';

// CSV download of one run's cleaned records, for checking the report against the source.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const run = u.searchParams.get('run'), source = u.searchParams.get('source');
  if (!run || !/^[0-9a-f-]{36}$/i.test(run) || !isCleanSource(source)) return NextResponse.json({ error: 'Need ?run=<uuid>&source=sales|projects|people' }, { status: 400 });
  try {
    const rows = await getCleanTable(run, source);
    const cols = rows.length ? Object.keys(rows[0]).filter(c => c !== 'id' && c !== 'run_id') : [];
    const cell = (v: unknown) => {
      const s = v == null ? '' : Array.isArray(v) ? v.join('|') : String(v);
      const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;          // no spreadsheet formula injection
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const body = [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n');
    return new NextResponse(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="clean_${source}_${run.slice(0, 8)}.csv"` } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
