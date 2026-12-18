import { NextResponse } from 'next/server';
import { canSeeRecords, deptOfSource } from '@/lib/access';
import { getSession } from '@/lib/auth';
import { toCsv } from '@/lib/csv';
import { getCleanSource, isCleanSource } from '@/lib/supabase';

// CSV of one run's cleaned records inside the report's period (the same rows as the Records tab).
export async function GET(req: Request) {
  const u = new URL(req.url);
  const run = u.searchParams.get('run'), source = u.searchParams.get('source');
  if (!run || !/^[0-9a-f-]{36}$/i.test(run) || !isCleanSource(source)) return NextResponse.json({ error: 'Need ?run=<uuid>&source=sales|projects|people' }, { status: 400 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (!canSeeRecords(session.role, deptOfSource(source))) return NextResponse.json({ error: 'Your role can\'t export these records' }, { status: 403 });
  try {
    const body = toCsv(await getCleanSource(run, source, 10000));
    return new NextResponse(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="clean_${source}_${run.slice(0, 8)}.csv"` } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
