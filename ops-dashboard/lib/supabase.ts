import 'server-only';
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';
import type { CleanRecords, DqIssue, LatestPerPeriod, LiveAnswer, ReportRun, RunOption } from './types';
import { tidy } from './format';

// House style: AI text and labels stored by older runs may contain em/en dashes. Clean every string once,
// on the way in, so no component has to remember to. Numbers and ids are left untouched.
function tidyDeep<T>(v: T): T {
  if (typeof v === 'string') return tidy(v) as T;
  if (Array.isArray(v)) return v.map(tidyDeep) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'id' || k.endsWith('_id') ? x : tidyDeep(x)])) as T;
  return v;
}
const tidyRun = (r: ReportRun): ReportRun => ({ ...r, period_label: tidy(r.period_label), status_detail: r.status_detail && tidy(r.status_detail),
  comparison_note: r.comparison_note && tidy(r.comparison_note), ai_error: r.ai_error && tidy(r.ai_error),
  insights: tidyDeep(r.insights), dq_summary: tidyDeep(r.dq_summary), source_health: tidyDeep(r.source_health) });

// DEMO MODE (local preview only): set DEMO_RUNS_FILE to a JSON file made by `node tests/make_demo.js`
// and the dashboard reads from it instead of Supabase. Never set it in production.
type Demo = { runs: (ReportRun & { dq: DqIssue[]; clean: CleanRecords })[] };
function demo(): Demo | null {
  const f = process.env.DEMO_RUNS_FILE;
  return f ? JSON.parse(fs.readFileSync(f, 'utf8')) as Demo : null;
}

function client() {
  // Accepts the legacy anon key or the new publishable key (sb_publishable_…), with or without NEXT_PUBLIC_.
  // Never put the service_role / secret key here: the dashboard only reads.
  const env = process.env;
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) in ops-dashboard/.env.local');
  if (/^sb_secret_/.test(key) || /service_role/.test(Buffer.from(key.split('.')[1] ?? '', 'base64').toString()))
    throw new Error('The dashboard must use the publishable/anon key, not the secret/service_role key');
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function listRuns(): Promise<RunOption[]> {
  const d = demo(); if (d) return d.runs.map(({ id, created_at, period_label, period_key, status }) => ({ id, created_at, period_label: tidy(period_label), period_key, status }));
  const { data, error } = await client().from('report_runs')
    .select('id, created_at, period_label, period_key, status').order('created_at', { ascending: false }).limit(30);
  if (error) throw new Error(error.message);
  return (data as RunOption[]).map(r => ({ ...r, period_label: tidy(r.period_label) }));
}

// Newest finished run for each standard period → instant period tabs without re-running
export async function latestPerPeriod(): Promise<LatestPerPeriod[]> {
  const d = demo(); if (d) return d.runs.map(({ id, period_key, period_label, created_at }) => ({ id, period_key, period_label, created_at }));
  const { data, error } = await client().from('latest_run_per_period')
    .select('id, period_key, period_label, created_at').in('period_key', ['last_30', 'last_90', 'ytd']);
  if (error) return [];      // view missing (older schema): tabs just don't show
  const best: Record<string, LatestPerPeriod> = {};
  for (const r of (data ?? []) as LatestPerPeriod[]) if (!best[r.period_key] || r.created_at > best[r.period_key].created_at) best[r.period_key] = r;
  return Object.values(best);
}

export async function getRun(id: string) {
  const d = demo();
  if (d) { const r = d.runs.find(x => x.id === id); if (!r) throw new Error('not found'); const { dq, clean, ...run } = r; return { run: tidyRun(run as ReportRun), dq: tidyDeep(dq) }; }
  const sb = client();
  const [run, dq] = await Promise.all([
    sb.from('report_runs').select('*').eq('id', id).single(),
    sb.from('data_quality_issues')
      .select('severity, department, source, record_id, field, issue_type, detail, action')
      .eq('run_id', id).order('id').limit(1000),
  ]);
  if (run.error) throw new Error(run.error.message);
  return { run: tidyRun(run.data as ReportRun), dq: tidyDeep((dq.data ?? []) as DqIssue[]) };
}

/** Answers people have saved that the next report will use. Read live, so a new answer shows straight away. */
export async function listAnswers(): Promise<LiveAnswer[]> {
  if (process.env.DEMO_RUNS_FILE) return readDemoAnswers();
  const { data, error } = await client().from('review_answers')
    .select('department, topic, answer, note, fingerprint, answered_by, answered_at').is('withdrawn_at', null);
  if (error) return [];      // table missing (schema before v2.2): no answers yet
  return tidyDeep((data ?? []) as LiveAnswer[]);
}

// Demo mode keeps answers in a file next to the demo runs, so the answer forms can be tried without n8n.
const demoAnswersFile = () => `${process.env.DEMO_RUNS_FILE}.answers.json`;
export function readDemoAnswers(): LiveAnswer[] {
  try { return JSON.parse(fs.readFileSync(demoAnswersFile(), 'utf8')) as LiveAnswer[]; } catch { return []; }
}
export function writeDemoAnswer(a: { department: string; topic: string; answer: string; note?: string | null; fingerprint?: string | null; answered_by: string }) {
  const rest = readDemoAnswers().filter(x => !(x.department === a.department && x.topic === a.topic));
  if (a.answer !== 'reopen') rest.push({ department: a.department, topic: a.topic, answer: a.answer, note: a.note ?? null,
    fingerprint: a.fingerprint ?? null, answered_by: a.answered_by, answered_at: new Date().toISOString() });
  fs.writeFileSync(demoAnswersFile(), JSON.stringify(rest, null, 2));
}

const CLEAN_TABLES = { sales: 'clean_sales', projects: 'clean_projects', people: 'clean_people' } as const;
export type CleanSource = keyof typeof CLEAN_TABLES;
export const isCleanSource = (s: unknown): s is CleanSource => typeof s === 'string' && s in CLEAN_TABLES;

export async function getCleanTable(id: string, src: CleanSource) {
  const d = demo(); if (d) return d.runs.find(x => x.id === id)!.clean[src] as unknown as Record<string, unknown>[];
  const { data, error } = await client().from(CLEAN_TABLES[src]).select('*').eq('run_id', id).order('id').limit(10000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}

/** One source's cleaned records inside the reporting period, for a department's Records tab. */
export async function getCleanSource(id: string, src: CleanSource, limit = 2000): Promise<Record<string, unknown>[]> {
  const d = demo(); if (d) return (d.runs.find(x => x.id === id)?.clean[src] ?? []).filter(r => r.in_period) as unknown as Record<string, unknown>[];
  const { data, error } = await client().from(CLEAN_TABLES[src]).select('*').eq('run_id', id).eq('in_period', true).order('id').limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}
