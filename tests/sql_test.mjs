// Runs 01_supabase_schema.sql on a real (in-memory) Postgres and exercises every RPC
// with a payload produced from the real source data.
//   npm i @electric-sql/pglite   (anywhere)   then:   PGLITE=<path to pglite package> node tests/sql_test.mjs
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { PGlite } = await import(process.env.PGLITE || '@electric-sql/pglite');
const { runPipeline, realSources } = require('./pipeline.js');

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  [sql] ${name}${detail ? '  — ' + detail : ''}`); };

const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;`);
let schema = fs.readFileSync(path.join(here, '..', '01_supabase_schema.sql'), 'utf8');
schema = schema.replace(/create extension if not exists pgcrypto;/, '-- pgcrypto: gen_random_uuid() is built into Postgres 13+');
await db.exec(schema);
check('Schema runs on a fresh database', true);
await db.exec(schema);
check('Schema is idempotent (second run succeeds)', true);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const rpc = async (fn, p) => (await q(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(p)]))[0].r;

// Build a realistic run
const req = { headers: {}, body: { period: 'ytd', model: 'claude-sonnet-5-5' } };
const first = runPipeline({ request: req, ...realSources() });
const start = await rpc('start_run', first.vr);
check('start_run inserts a running row and returns pricing', start.action === 'start' && start.pricing['claude-sonnet-5-5'].in == 2, start.action);
const dup = await rpc('start_run', first.vr);
check('start_run refuses a duplicate run for the same period', dup.action === 'duplicate' && dup.run_id === start.run_id);
const bad = await rpc('start_run', { ...first.vr, model: 'claude-opus-5-5' });
check('start_run rejects a disabled model', bad.action === 'invalid_model');

const { p } = runPipeline({ request: req, ...realSources(), start: { ...start } });
p.run_id = start.run_id;
await rpc('finish_run', p);
const [run] = await q(`select status, insights_source, metrics->'sales'->>'total_leads' leads, jsonb_array_length(trend) months, cost_usd from report_runs where id = $1`, [start.run_id]);
check('finish_run stores status, metrics, trend, insights', run.status === 'completed' && run.leads === '49' && run.months === 6, JSON.stringify(run));
const counts = async () => (await q(`select (select count(*) from clean_sales where run_id=$1)::int s, (select count(*) from clean_projects where run_id=$1)::int pr,
  (select count(*) from clean_people where run_id=$1)::int pe, (select count(*) from data_quality_issues where run_id=$1)::int dq`, [start.run_id]))[0];
const c1 = await counts();
check('Cleaned records stored for all 3 sources', c1.s === 148 && c1.pr === 12 && c1.pe === 92, JSON.stringify(c1));
check('Data quality issues stored', c1.dq === p.dq_issues.length, `${c1.dq}`);
await rpc('finish_run', p);
const c2 = await counts();
check('finish_run is idempotent (retry does not duplicate rows)', JSON.stringify(c1) === JSON.stringify(c2));

// Stored cleaned rows reproduce the metrics
const [agg] = await q(`select count(*)::int leads, count(*) filter (where status='Closed Won')::int won,
  sum(deal_amount) filter (where status='Closed Won')::float revenue from clean_sales where run_id=$1 and in_period`, [start.run_id]);
check('Stored cleaned rows reproduce the YTD sales metrics', agg.leads === p.metrics.sales.total_leads && agg.won === p.metrics.sales.closed_won_deals && agg.revenue === p.metrics.sales.revenue_won, JSON.stringify(agg));
const [flagged] = await q(`select dq_flags from clean_sales where run_id=$1 and record_id='LEAD-BAD-DATE'`, [start.run_id]);
check('dq_flags stored as a text[] per record', Array.isArray(flagged.dq_flags) && flagged.dq_flags.includes('invalid_date'), JSON.stringify(flagged.dq_flags));
const [dt] = await q(`select lead_date::text d from clean_sales where run_id=$1 and record_id='LEAD-1001'`, [start.run_id]);
check('Dates stored as real date columns', dt.d === '2025-01-03', dt.d);

const cache = await rpc('find_cached_insights', { input_hash: p.input_hash });
check('find_cached_insights finds the run for an identical input', cache.hit === true && cache.from_run_id === start.run_id);
const miss = await rpc('find_cached_insights', { input_hash: 'nope' });
check('find_cached_insights misses for a different input', miss.hit === false);

const [latest] = await q(`select id, period_key from latest_run_per_period`);
check('latest_run_per_period view returns the finished run', latest.id === start.run_id);

const s2 = await rpc('start_run', { ...first.vr, period_key: 'last_30', period_start: '2026-05-31' });
const failed = await rpc('fail_run', { run_id: s2.run_id, message: 'test failure' });
const [f] = await q(`select status, status_detail from report_runs where id=$1`, [s2.run_id]);
check('fail_run marks a running run failed', failed.updated === 1 && f.status === 'failed');

// Review answers (dashboard → n8n /ops-answer → save_review_answer) and the open-questions email
const save = p => rpc('save_review_answer', { answered_by: 'ada', answered_role: 'admin', ...p });
const okCur = await save({ department: 'All departments', topic: 'currency', answer: 'NGN', note: 'confirmed by finance' });
check('save_review_answer stores an answer with who gave it', okCur.ok === true && okCur.answer.answered_by === 'ada' && okCur.answer.note === 'confirmed by finance');
const badCur = await save({ department: 'All departments', topic: 'currency', answer: 'naira' });
check('save_review_answer refuses an answer that does not fit the question', badCur.ok === false && /three-letter/.test(badCur.error), badCur.error);
check('save_review_answer refuses an unknown question and a missing name', (await save({ department: 'Sales', topic: 'drop_table', answer: 'x' })).ok === false
  && (await rpc('save_review_answer', { department: 'Sales', topic: 'spend_mode', answer: 'per_record' })).ok === false);
check('save_review_answer needs the records an "accept" covers', (await save({ department: 'Sales', topic: 'future_date', answer: 'accept' })).ok === false);
await save({ department: 'All departments', topic: 'currency', answer: 'USD' });
const live = await q(`select answer from review_answers where topic = 'currency' and withdrawn_at is null`);
const kept = (await q(`select count(*)::int n from review_answers where topic = 'currency'`))[0].n;
check('A new answer replaces the old one, the old one is kept as history', live.length === 1 && live[0].answer === 'USD' && kept === 2);
await save({ department: 'Sales', topic: 'spend_mode', answer: 'monthly_repeated' });
const withAnswers = await rpc('start_run', { ...first.vr, period_key: 'custom', period_start: '2025-07-01', period_end: '2025-12-31' });
check('start_run hands the live answers to the workflow', withAnswers.answers.length === 2 && withAnswers.answers.some(a => a.topic === 'currency' && a.answer === 'USD'));
const reopened = await save({ department: 'Sales', topic: 'spend_mode', answer: 'reopen' });
check('Reopening withdraws the answer (kept, marked withdrawn)', reopened.ok && (await q(`select count(*)::int n from review_answers where topic='spend_mode' and withdrawn_at is not null and withdrawn_by='ada'`))[0].n === 1);

const alert1 = await rpc('claim_review_alert', { digest: 'abc' });
const alert2 = await rpc('claim_review_alert', { digest: 'abc' });
const alert3 = await rpc('claim_review_alert', { digest: 'def' });
check('Email only when the open questions change', alert1.send === true && alert2.send === false && alert3.send === true);
check('Partial run: email check skipped, nothing recorded', (await rpc('claim_review_alert', { digest: 'xyz', skip: true })).send === false
  && (await rpc('claim_review_alert', { digest: 'def' })).send === false);
await rpc('claim_review_alert', { digest: 'def', reset: true });
check('Failed email resets, so the next run sends it again', (await rpc('claim_review_alert', { digest: 'def' })).send === true);
check('Nothing open → no email', (await rpc('claim_review_alert', { digest: '' })).send === false);

// Anon role: can read reports and cleaned rows, cannot call RPCs or read settings
await db.exec(`grant usage on schema public to anon; grant select on all tables in schema public to anon;`);   // Supabase's default grants
await db.exec(`set role anon`);
const canRead = (await q(`select count(*)::int n from clean_people`))[0].n === 92;
let rpcBlocked = false; try { await q(`select public.finish_run('{}'::jsonb)`); } catch { rpcBlocked = true; }
let answerBlocked = false; try { await q(`select public.save_review_answer('{}'::jsonb)`); } catch { answerBlocked = true; }
let answerInsertBlocked = false; try { await q(`insert into review_answers (department, topic, answer, answered_by) values ('Sales','x','y','z')`); } catch { answerInsertBlocked = true; }
const answersReadable = (await q(`select count(*)::int n from review_answers`))[0].n >= 2;
const settingsHidden = (await q(`select count(*)::int n from app_settings`))[0].n === 0;
await db.exec(`reset role`);
check('anon can read cleaned records (dashboard)', canRead);
check('anon cannot call write RPCs', rpcBlocked);
check('anon cannot see settings (RLS)', settingsHidden);
check('anon can read answers but cannot save one (only n8n can)', answersReadable && answerBlocked && answerInsertBlocked);

// Retention
await db.exec(`update app_settings set value = '1' where key = 'keep_clean_records_runs'`);
const s3 = await rpc('start_run', { ...first.vr, period_key: 'last_90', period_start: '2026-04-01' });
await rpc('finish_run', { ...p, run_id: s3.run_id });
const [ret] = await q(`select count(distinct run_id)::int runs from clean_sales`);
check('Retention keeps cleaned rows only for the newest N runs', ret.runs === 1, `${ret.runs} run(s) with rows`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
