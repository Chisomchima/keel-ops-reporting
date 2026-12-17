import { NextResponse } from 'next/server';
import { canRun } from '@/lib/access';
import { getSession } from '@/lib/auth';

// Server-side proxy for the Run button. The browser never sees the n8n URL or secret.
const PERIODS = ['last_30', 'last_90', 'ytd', 'custom'];
const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  if (!canRun(session.role)) return NextResponse.json({ error: 'Only admins can run reports' }, { status: 403 });
  const url = process.env.N8N_WEBHOOK_URL, secret = process.env.N8N_WEBHOOK_SECRET;
  if (!url || !secret) return NextResponse.json({ error: 'Server is missing N8N_WEBHOOK_URL or N8N_WEBHOOK_SECRET' }, { status: 500 });

  const body = await req.json().catch(() => ({}));
  const { period, start, end, model = 'claude-sonnet-5-5', force = false } = body ?? {};
  if (!PERIODS.includes(period)) return NextResponse.json({ error: 'Invalid period' }, { status: 400 });
  if (!MODELS.includes(model)) return NextResponse.json({ error: 'Invalid model' }, { status: 400 });
  if (period === 'custom' && (!isDate(start) || !isDate(end) || start > end))
    return NextResponse.json({ error: 'Custom range needs valid start and end dates (start ≤ end)' }, { status: 400 });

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
    if (res.status === 409 && data.run_id) return NextResponse.json({ run_id: data.run_id, note: 'This period is already running. Showing that run.' }, { status: 200 });
    if (res.status === 403 || res.status === 401) return NextResponse.json({ error: 'n8n rejected the webhook secret' }, { status: 502 });
    return NextResponse.json({ error: data.message || data.error || `n8n returned ${res.status}`, details: data.errors }, { status: res.status >= 400 && res.status < 500 ? res.status : 502 });
  } catch (e) {
    return NextResponse.json({ error: 'Could not reach n8n: ' + (e as Error).message }, { status: 502 });
  }
}
