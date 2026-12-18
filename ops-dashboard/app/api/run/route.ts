import { NextResponse } from 'next/server';
import { canRun } from '@/lib/access';
import { getSession } from '@/lib/auth';
import { customRangeProblems, RUN_ERRORS } from '@/lib/runErrors';

// Server-side proxy for the Run button. The browser never sees the n8n URL or secret.
// Every failure comes back as a plain sentence (error) and, where there is more to say, a list (details).
const PERIODS = ['last_30', 'last_90', 'ytd', 'custom'];
const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];
const fail = (error: string, status: number, details?: string[]) => NextResponse.json({ error, ...(details?.length ? { details } : {}) }, { status });

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(RUN_ERRORS.signedOut, 401);
  if (!canRun(session.role)) return fail(RUN_ERRORS.notAdmin, 403);
  const url = process.env.N8N_WEBHOOK_URL, secret = process.env.N8N_WEBHOOK_SECRET;
  if (!url || !secret) return fail(RUN_ERRORS.notConnected, 500);

  const body = await req.json().catch(() => ({}));
  const { period, start, end, model = 'claude-sonnet-5-5', force = false } = body ?? {};
  if (!PERIODS.includes(period)) return fail(RUN_ERRORS.badRequest, 400, ['Choose a period: last 30 days, last 90 days, year to date or custom dates.']);
  if (!MODELS.includes(model)) return fail(RUN_ERRORS.badRequest, 400, ['That analysis model is not available. Choose Sonnet or Haiku.']);
  if (period === 'custom') {
    const problems = customRangeProblems(start, end);
    if (problems.length) return fail(RUN_ERRORS.badRequest, 400, problems);
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-report-secret': secret, 'x-report-client': 'dashboard' },
      body: JSON.stringify({ period, model, force: force === true, ...(period === 'custom' ? { start, end } : {}) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),      // n8n replies 202 within seconds; work continues in the background
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202) return NextResponse.json({ run_id: data.run_id, note: data.note ?? null }, { status: 202 });
    if (res.status === 409 && data.run_id) return NextResponse.json({ run_id: data.run_id, note: 'A report for this period is already being made. Showing that one.' }, { status: 200 });
    if (res.status === 401 || res.status === 403) return fail(RUN_ERRORS.badSecret, 502);
    if (res.status === 404) return fail(RUN_ERRORS.notActive, 502);
    if (res.status === 429) return fail(RUN_ERRORS.tooMany, 429);
    if (res.status === 400) {
      const reasons: string[] = Array.isArray(data.errors) ? data.errors.map(String) : data.message ? [String(data.message)] : [];
      return fail(RUN_ERRORS.badRequest, 400, reasons.length ? reasons : ['The report service said the request was not valid.']);
    }
    return fail(RUN_ERRORS.serviceError, 502);
  } catch {
    return fail(RUN_ERRORS.unreachable, 502);
  }
}
