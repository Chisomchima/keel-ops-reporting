import { NextResponse } from 'next/server';
import { ACCESS, canAnswer, whoCanAnswer } from '@/lib/access';
import { getSession } from '@/lib/auth';
import { writeDemoAnswer } from '@/lib/supabase';

// Saves a person's answer to one of the report's open questions. The browser never sees the n8n URL or secret;
// n8n's /ops-answer webhook stores it with save_review_answer, which checks it again.
const DEPARTMENTS = ['Sales', 'Project Delivery', 'People Ops', 'All departments'];
const SETTINGS: Record<string, (a: string) => boolean> = {
  currency: a => /^[A-Z]{3}$/.test(a),
  ambiguous_date: a => a === 'DMY' || a === 'MDY',
  spend_mode: a => a === 'monthly_repeated' || a === 'per_record',
};
const RECORDS = ['conflicting_duplicate', 'status_date_mismatch', 'conflicting_monthly_spend', 'ambiguous_amount', 'other_currency',
  'future_date', 'unrecognised_status', 'mixed_currency', 'many_duplicates'];
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail('Your session has ended. Sign in again, then answer.', 401);
  const body = await req.json().catch(() => null);
  const department = String(body?.department ?? ''), topic = String(body?.topic ?? ''), answer = String(body?.answer ?? '').trim();
  const note = body?.note ? String(body.note).trim().slice(0, 500) : null;
  const fingerprint = body?.fingerprint ? String(body.fingerprint).slice(0, 64) : null;

  if (!DEPARTMENTS.includes(department) || !(topic in SETTINGS || RECORDS.includes(topic))) return fail('That question is not one the report asks.', 400);
  if (!canAnswer(session.role, department)) return fail(`Only ${whoCanAnswer(department)} can answer this one.`, 403);
  if (answer !== 'reopen') {
    if (topic in SETTINGS && !SETTINGS[topic](answer)) return fail(topic === 'currency' ? 'Enter a three-letter currency code, like NGN or USD.' : 'Pick one of the answers.', 400);
    if (RECORDS.includes(topic) && (answer !== 'accept' || !fingerprint)) return fail('Pick one of the answers.', 400);
  }

  const payload = { department, topic, answer, note, fingerprint, answered_by: session.user, answered_role: ACCESS[session.role].label };
  if (process.env.DEMO_RUNS_FILE) { writeDemoAnswer(payload); return NextResponse.json({ ok: true }); }

  const secret = process.env.N8N_WEBHOOK_SECRET;
  const url = process.env.N8N_ANSWER_WEBHOOK_URL || process.env.N8N_WEBHOOK_URL?.replace(/\/ops-report\/?$/, '/ops-answer');
  if (!url || !secret) return fail('Answers can\'t be saved yet: the dashboard is not connected to the report workflow. An admin needs to set N8N_WEBHOOK_URL.', 500);
  try {
    const res = await fetch(url, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', 'x-report-secret': secret, 'x-report-client': 'dashboard' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok === true) return NextResponse.json({ ok: true });
    if (res.status === 400 && data.error) return fail(String(data.error), 400);
    if (res.status === 404) return fail('The report workflow is not accepting answers. In n8n, re-import the workflow and make sure it is active.', 502);
    if (res.status === 401 || res.status === 403) return fail('The report workflow refused the dashboard. The webhook secret in n8n and the dashboard don\'t match.', 502);
    return fail('The answer could not be saved. Try again in a minute.', 502);
  } catch {
    return fail('The report workflow could not be reached. Try again in a minute.', 502);
  }
}
