-- =====================================================================
-- Week 2: AI Operations Reporting System: Supabase schema v2.1
-- Safe to run on a fresh project OR on top of v1 / v2 (idempotent).
-- v2.1: cleaned records per run (clean_sales / clean_projects / clean_people),
--       monthly trend, retention setting, latest-run-per-period view.
-- v2.2: review answers (people answer the report's open questions from the dashboard)
--       and the open-questions email (sent only when the list changes).
-- Supabase → SQL Editor → paste → Run.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Settings (tune without redeploying anything)
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  note       text,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value, note) values
  ('daily_ai_budget_usd',  '1.00', 'Max estimated Claude spend per UTC day. Over budget → report still runs with rule-based insights.'),
  ('max_runs_per_hour',    '30',   'Hard cap on report runs per hour (all periods).'),
  ('stale_run_minutes',    '10',   'A run still "running" after this long is marked failed.'),
  ('cache_insights',       'true', 'Reuse Claude insights when the exact same metrics/model/prompt were analysed before.'),
  ('keep_clean_records_runs', '50', 'Cleaned records are kept for the most recent N finished runs (metrics and insights are kept forever).')
on conflict (key) do nothing;

-- Prices in USD per 1M tokens. Verify against https://platform.claude.com/docs/en/about-claude/pricing
-- (Haiku 5.5 rate shown is for prompts up to 100K tokens: this workflow's prompts are ~3K to 6K.)
create table if not exists public.model_pricing (
  model           text primary key,
  input_per_mtok  numeric not null,
  output_per_mtok numeric not null,
  allowed         boolean not null default true,     -- allowlist: n8n refuses models not listed + allowed
  updated_at      timestamptz not null default now()
);

insert into public.model_pricing (model, input_per_mtok, output_per_mtok, allowed) values
  ('claude-sonnet-5-5', 2.00, 10.00, true),
  ('claude-haiku-5-5',  0.10,  0.50, true),
  ('claude-opus-5-5',   4.00, 20.00, false)   -- disabled by default: overkill for this task
on conflict (model) do nothing;

-- ---------------------------------------------------------------------
-- 2. Report runs (v1 table + v2 columns)
-- ---------------------------------------------------------------------
create table if not exists public.report_runs (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  period_key       text not null,
  period_label     text not null,
  period_start     date not null,
  period_end       date not null,
  reference_date   date not null,
  previous_start   date,
  previous_end     date,
  metrics          jsonb,
  previous_metrics jsonb,
  dq_summary       jsonb,
  insights         jsonb,
  model            text,
  input_tokens     int,
  output_tokens    int,
  latency_ms       int
);

alter table public.report_runs alter column metrics drop not null;

alter table public.report_runs
  add column if not exists status            text not null default 'completed',  -- running | completed | partial | failed
  add column if not exists status_detail     text,
  add column if not exists finished_at       timestamptz,
  add column if not exists request_source    text,          -- dashboard | api (direct webhook call)
  add column if not exists n8n_execution_id  text,
  add column if not exists requested_model   text,
  add column if not exists insights_source   text,          -- claude | claude_fallback_model | cache | rule_based
  add column if not exists ai_error          text,
  add column if not exists input_hash        text,
  add column if not exists cost_usd          numeric(10,6) default 0,
  add column if not exists prompt_version    text,
  add column if not exists code_version      text,
  add column if not exists source_health     jsonb,
  add column if not exists grounding         jsonb,         -- numbers Claude cited vs numbers we sent
  add column if not exists comparison_note   text,
  add column if not exists trend             jsonb;         -- monthly series inside the period

do $$ begin
  alter table public.report_runs add constraint report_runs_status_chk
    check (status in ('running','completed','partial','failed'));
exception when duplicate_object then null; end $$;

create index if not exists runs_created_idx on public.report_runs (created_at desc);
create index if not exists runs_hash_idx    on public.report_runs (input_hash) where insights is not null;
create index if not exists runs_running_idx on public.report_runs (period_key, period_start, period_end) where status = 'running';
create index if not exists runs_exec_idx    on public.report_runs (n8n_execution_id);

-- ---------------------------------------------------------------------
-- 3. Data quality issues
-- ---------------------------------------------------------------------
create table if not exists public.data_quality_issues (
  id          bigserial primary key,
  run_id      uuid not null references public.report_runs(id) on delete cascade,
  created_at  timestamptz not null default now(),
  department  text,
  source      text,
  record_id   text,
  field       text,
  issue_type  text,
  detail      text,
  action      text
);
alter table public.data_quality_issues add column if not exists severity text default 'warning'; -- info | warning | error
create index if not exists dq_run_idx on public.data_quality_issues (run_id);

-- ---------------------------------------------------------------------
-- 3b. Cleaned records (one copy per run, so every report can be traced
--     back to exactly the rows it was calculated from)
-- ---------------------------------------------------------------------
create table if not exists public.clean_sales (
  id              bigserial primary key,
  run_id          uuid not null references public.report_runs(id) on delete cascade,
  record_id       text not null,
  lead_date       date,
  status          text,
  deal_amount     numeric,
  lead_source     text,
  marketing_spend numeric,          -- as recorded on the row (a monthly budget in the source sheet)
  in_period       boolean not null default false,
  dq_flags        text[] not null default '{}'
);
create table if not exists public.clean_projects (
  id              bigserial primary key,
  run_id          uuid not null references public.report_runs(id) on delete cascade,
  record_id       text not null,
  project_name    text,
  client          text,
  team            text,
  owner           text,
  status          text,
  start_date      date,
  due_date        date,
  completed_date  date,
  budget          numeric,
  actual_cost     numeric,
  in_period       boolean not null default false,   -- active or completed in the period
  dq_flags        text[] not null default '{}'
);
create table if not exists public.clean_people (
  id                  bigserial primary key,
  run_id              uuid not null references public.report_runs(id) on delete cascade,
  record_id           text not null,
  department          text,
  role                text,
  status              text,
  application_date    date,
  offer_accepted_date date,
  start_date          date,
  exit_date           date,
  in_period           boolean not null default false,  -- any event in the period, or employed at its end
  dq_flags            text[] not null default '{}'
);
create index if not exists clean_sales_run_idx    on public.clean_sales (run_id);
create index if not exists clean_projects_run_idx on public.clean_projects (run_id);
create index if not exists clean_people_run_idx   on public.clean_people (run_id);

-- ---------------------------------------------------------------------
-- 3c. Review answers: a person's answer to one of the report's open questions.
--     The pipeline never guesses; it asks. An answer here is read by the next
--     run (start_run returns them) and applied, with who answered and when.
--     Answers are never deleted: reopening a question withdraws the answer.
-- ---------------------------------------------------------------------
create table if not exists public.review_answers (
  id            uuid primary key default gen_random_uuid(),
  department    text not null,                 -- 'Sales' | 'Project Delivery' | 'People Ops' | 'All departments'
  topic         text not null,                 -- e.g. currency, ambiguous_date, spend_mode, conflicting_duplicate
  answer        text not null,                 -- a setting (NGN, DMY, monthly_repeated) or 'accept'
  note          text,
  fingerprint   text,                          -- the exact records an 'accept' covered; new records reopen the question
  answered_by   text not null,
  answered_role text,
  answered_at   timestamptz not null default now(),
  withdrawn_at  timestamptz,
  withdrawn_by  text
);
create unique index if not exists review_answers_live_idx on public.review_answers (department, topic) where withdrawn_at is null;

-- Latest finished run for each period (the dashboard's period tabs)
create or replace view public.latest_run_per_period with (security_invoker = true) as
  select distinct on (period_key, period_start, period_end)
         id, period_key, period_label, period_start, period_end, status, created_at
    from public.report_runs
   where status in ('completed', 'partial')
   order by period_key, period_start, period_end, created_at desc;

-- ---------------------------------------------------------------------
-- 4. RPC: start_run: validates, rate-limits, dedupes, budgets, inserts "running" row
--    Returns { action: start | duplicate | rate_limited | invalid_model, run_id, ai_allowed, ... }
-- ---------------------------------------------------------------------
create or replace function public.start_run(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_budget   numeric := coalesce((select (value#>>'{}')::numeric from app_settings where key = 'daily_ai_budget_usd'), 1);
  v_max_hr   int     := coalesce((select (value#>>'{}')::int     from app_settings where key = 'max_runs_per_hour'), 30);
  v_stale    int     := coalesce((select (value#>>'{}')::int     from app_settings where key = 'stale_run_minutes'), 10);
  v_cache    boolean := coalesce((select (value#>>'{}')::boolean from app_settings where key = 'cache_insights'), true);
  v_model    text    := p->>'model';
  v_spent    numeric;
  v_recent   int;
  v_dupe     uuid;
  v_id       uuid;
  v_pricing  jsonb;
begin
  -- Expire runs that never finished (crashed executions, timeouts)
  update report_runs
     set status = 'failed', status_detail = 'Timed out: run did not finish within ' || v_stale || ' minutes', finished_at = now()
   where status = 'running' and created_at < now() - make_interval(mins => v_stale);

  -- Model allowlist
  if not exists (select 1 from model_pricing where model = v_model and allowed) then
    return jsonb_build_object('action', 'invalid_model', 'message', 'Model not allowed: ' || coalesce(v_model, 'null'));
  end if;

  -- Same period already running → return that run instead of starting another
  if not coalesce((p->>'force')::boolean, false) then
    select id into v_dupe from report_runs
     where status = 'running' and period_key = p->>'period_key'
       and period_start = (p->>'period_start')::date and period_end = (p->>'period_end')::date
     order by created_at desc limit 1;
    if v_dupe is not null then
      return jsonb_build_object('action', 'duplicate', 'run_id', v_dupe, 'message', 'This period is already running');
    end if;
  end if;

  -- Rate limit
  select count(*) into v_recent from report_runs where created_at > now() - interval '1 hour';
  if v_recent >= v_max_hr then
    return jsonb_build_object('action', 'rate_limited', 'message', 'Run limit reached (' || v_max_hr || ' per hour). Try again later.');
  end if;

  -- Budget: over budget does NOT block the report, it disables Claude for this run
  select coalesce(sum(cost_usd), 0) into v_spent from report_runs where created_at >= date_trunc('day', now());

  select jsonb_object_agg(model, jsonb_build_object('in', input_per_mtok, 'out', output_per_mtok, 'allowed', allowed))
    into v_pricing from model_pricing;

  insert into report_runs (status, period_key, period_label, period_start, period_end, reference_date,
                           previous_start, previous_end, request_source, n8n_execution_id,
                           requested_model, prompt_version, code_version)
  values ('running', p->>'period_key', p->>'period_label', (p->>'period_start')::date, (p->>'period_end')::date,
          (p->>'reference_date')::date, nullif(p->>'previous_start','')::date, nullif(p->>'previous_end','')::date,
          p->>'request_source', p->>'n8n_execution_id', v_model, p->>'prompt_version', p->>'code_version')
  returning id into v_id;

  return jsonb_build_object(
    'action', 'start', 'run_id', v_id,
    'ai_allowed', v_spent < v_budget,
    'ai_block_reason', case when v_spent < v_budget then null
                            else format('Daily AI budget reached ($%s of $%s)', round(v_spent, 4), v_budget) end,
    'spent_today_usd', round(v_spent, 6), 'budget_usd', v_budget,
    'cache_enabled', v_cache, 'pricing', v_pricing,
    'answers', coalesce((select jsonb_agg(jsonb_build_object('department', department, 'topic', topic, 'answer', answer,
                           'note', note, 'fingerprint', fingerprint, 'by', answered_by, 'at', answered_at) order by answered_at)
                           from review_answers where withdrawn_at is null), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 5. RPC: find_cached_insights: reuse Claude output for identical input
-- ---------------------------------------------------------------------
create or replace function public.find_cached_insights(p jsonb)
returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('hit', true, 'from_run_id', id, 'insights', insights, 'model', model, 'grounding', grounding)
       from report_runs
      where input_hash = p->>'input_hash'
        and insights is not null
        and insights_source in ('claude', 'claude_fallback_model')
        and status in ('completed', 'partial')
      order by created_at desc limit 1),
    jsonb_build_object('hit', false));
$$;

-- ---------------------------------------------------------------------
-- 6. RPC: finish_run: writes results, DQ issues and cleaned records
--    atomically (one transaction; safe to retry)
-- ---------------------------------------------------------------------
create or replace function public.finish_run(p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id   uuid := (p->>'run_id')::uuid;
  v_keep int  := coalesce((select (value#>>'{}')::int from app_settings where key = 'keep_clean_records_runs'), 50);
begin
  update report_runs set
    status           = coalesce(p->>'status', 'completed'),
    status_detail    = p->>'status_detail',
    finished_at      = now(),
    metrics          = p->'metrics',
    previous_metrics = p->'previous_metrics',
    comparison_note  = p->>'comparison_note',
    dq_summary       = p->'dq_summary',
    source_health    = p->'source_health',
    insights         = p->'insights',
    insights_source  = p->>'insights_source',
    ai_error         = p->>'ai_error',
    grounding        = p->'grounding',
    model            = p->>'model',
    input_hash       = p->>'input_hash',
    input_tokens     = nullif(p->>'input_tokens','')::int,
    output_tokens    = nullif(p->>'output_tokens','')::int,
    latency_ms       = nullif(p->>'latency_ms','')::int,
    cost_usd         = coalesce(nullif(p->>'cost_usd','')::numeric, 0),
    trend            = p->'trend'
  where id = v_id;

  if not found then raise exception 'finish_run: run % not found', v_id; end if;

  delete from data_quality_issues where run_id = v_id;     -- makes retries idempotent
  insert into data_quality_issues (run_id, department, source, record_id, field, issue_type, detail, action, severity)
  select v_id, x->>'department', x->>'source', left(x->>'record_id', 200), left(x->>'field', 200),
         x->>'issue_type', left(x->>'detail', 500), x->>'action', coalesce(x->>'severity', 'warning')
  from jsonb_array_elements(coalesce(p->'dq_issues', '[]'::jsonb)) x;

  -- Cleaned records (replace, so retries never duplicate)
  delete from clean_sales    where run_id = v_id;
  delete from clean_projects where run_id = v_id;
  delete from clean_people   where run_id = v_id;

  insert into clean_sales (run_id, record_id, lead_date, status, deal_amount, lead_source, marketing_spend, in_period, dq_flags)
  select v_id, left(x.record_id, 200), x.lead_date, x.status, x.deal_amount, x.lead_source, x.marketing_spend,
         coalesce(x.in_period, false), coalesce(x.dq_flags, '{}')
  from jsonb_to_recordset(coalesce(p#>'{clean_records,sales}', '[]'::jsonb))
       as x(record_id text, lead_date date, status text, deal_amount numeric, lead_source text,
            marketing_spend numeric, in_period boolean, dq_flags text[]);

  insert into clean_projects (run_id, record_id, project_name, client, team, owner, status, start_date, due_date,
                              completed_date, budget, actual_cost, in_period, dq_flags)
  select v_id, left(x.record_id, 200), x.project_name, x.client, x.team, x.owner, x.status, x.start_date, x.due_date,
         x.completed_date, x.budget, x.actual_cost, coalesce(x.in_period, false), coalesce(x.dq_flags, '{}')
  from jsonb_to_recordset(coalesce(p#>'{clean_records,projects}', '[]'::jsonb))
       as x(record_id text, project_name text, client text, team text, owner text, status text, start_date date,
            due_date date, completed_date date, budget numeric, actual_cost numeric, in_period boolean, dq_flags text[]);

  insert into clean_people (run_id, record_id, department, role, status, application_date, offer_accepted_date,
                            start_date, exit_date, in_period, dq_flags)
  select v_id, left(x.record_id, 200), x.department, x.role, x.status, x.application_date, x.offer_accepted_date,
         x.start_date, x.exit_date, coalesce(x.in_period, false), coalesce(x.dq_flags, '{}')
  from jsonb_to_recordset(coalesce(p#>'{clean_records,people}', '[]'::jsonb))
       as x(record_id text, department text, role text, status text, application_date date, offer_accepted_date date,
            start_date date, exit_date date, in_period boolean, dq_flags text[]);

  -- Retention: keep cleaned records only for the most recent N finished runs
  with old as (
    select id from report_runs where status <> 'running' order by created_at desc offset v_keep
  )
  delete from clean_sales where run_id in (select id from old);
  with old as (select id from report_runs where status <> 'running' order by created_at desc offset v_keep)
  delete from clean_projects where run_id in (select id from old);
  with old as (select id from report_runs where status <> 'running' order by created_at desc offset v_keep)
  delete from clean_people where run_id in (select id from old);

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 7. RPC: fail_run: used by the error workflow (by run id or n8n execution id)
-- ---------------------------------------------------------------------
create or replace function public.fail_run(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  update report_runs
     set status = 'failed', finished_at = now(),
         status_detail = left(coalesce(p->>'message', 'Workflow error'), 1000)
   where status = 'running'
     and ( (p->>'run_id' is not null and id = (p->>'run_id')::uuid)
        or (p->>'n8n_execution_id' is not null and n8n_execution_id = p->>'n8n_execution_id') );
  get diagnostics v_count = row_count;
  return jsonb_build_object('updated', v_count);
end $$;

-- ---------------------------------------------------------------------
-- 7b. RPC: save_review_answer: called by n8n's /ops-answer webhook, which the
--     dashboard calls after checking the person's role. Checks the answer fits
--     the question, replaces any earlier answer, or withdraws it ('reopen').
--     Returns { ok, error?, answer? } and never raises, so n8n can reply with a reason.
-- ---------------------------------------------------------------------
create or replace function public.save_review_answer(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_dept   text := p->>'department';
  v_topic  text := p->>'topic';
  v_answer text := p->>'answer';
  v_by     text := left(nullif(trim(p->>'answered_by'), ''), 80);
  v_note   text := left(nullif(trim(p->>'note'), ''), 500);
  v_fp     text := left(nullif(p->>'fingerprint', ''), 64);
  v_row    review_answers;
  v_records constant text[] := array['conflicting_duplicate','status_date_mismatch','conflicting_monthly_spend',
                                     'ambiguous_amount','other_currency','future_date','unrecognised_status',
                                     'mixed_currency','many_duplicates'];
begin
  if v_by is null then return jsonb_build_object('ok', false, 'error', 'Who answered is missing.'); end if;
  if v_dept not in ('Sales', 'Project Delivery', 'People Ops', 'All departments') then
    return jsonb_build_object('ok', false, 'error', 'Unknown department.');
  end if;

  if v_answer = 'reopen' then
    update review_answers set withdrawn_at = now(), withdrawn_by = v_by
     where department = v_dept and topic = v_topic and withdrawn_at is null;
    return jsonb_build_object('ok', true, 'reopened', found);
  end if;

  if v_topic = 'currency' then
    if v_dept <> 'All departments' or v_answer !~ '^[A-Z]{3}$' then
      return jsonb_build_object('ok', false, 'error', 'The currency must be a three-letter code, like NGN or USD.');
    end if;
  elsif v_topic = 'ambiguous_date' then
    if v_answer not in ('DMY', 'MDY') then
      return jsonb_build_object('ok', false, 'error', 'Choose day first or month first.');
    end if;
  elsif v_topic = 'spend_mode' then
    if v_dept <> 'Sales' or v_answer not in ('monthly_repeated', 'per_record') then
      return jsonb_build_object('ok', false, 'error', 'Choose monthly budget or cost per lead.');
    end if;
  elsif v_topic = any (v_records) then
    if v_answer <> 'accept' then return jsonb_build_object('ok', false, 'error', 'Unknown answer.'); end if;
    if v_fp is null then return jsonb_build_object('ok', false, 'error', 'Which records the answer covers is missing.'); end if;
  else
    return jsonb_build_object('ok', false, 'error', 'This question can''t be answered here.');
  end if;

  update review_answers set withdrawn_at = now(), withdrawn_by = v_by
   where department = v_dept and topic = v_topic and withdrawn_at is null;
  insert into review_answers (department, topic, answer, note, fingerprint, answered_by, answered_role)
  values (v_dept, v_topic, v_answer, v_note, case when v_topic = any (v_records) then v_fp end, v_by,
          left(p->>'answered_role', 40))
  returning * into v_row;
  return jsonb_build_object('ok', true, 'answer', to_jsonb(v_row));
end $$;

-- ---------------------------------------------------------------------
-- 7c. RPC: claim_review_alert: should this run email the open questions?
--     Only when the list of open questions differs from the last one emailed,
--     so the email means "something new needs you", not "the report ran".
--     Partial or failed runs are skipped: a missing source would hide its questions.
--     { reset: true } puts the last digest back to empty when the email could not be sent.
-- ---------------------------------------------------------------------
create or replace function public.claim_review_alert(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_new text := coalesce(p->>'digest', '');
  v_old text;
begin
  if coalesce((p->>'reset')::boolean, false) then
    update app_settings set value = to_jsonb(''::text), updated_at = now()
     where key = 'review_alert_digest' and value #>> '{}' = v_new;
    return jsonb_build_object('send', false, 'reason', 'reset');
  end if;
  if coalesce((p->>'skip')::boolean, false) then
    return jsonb_build_object('send', false, 'reason', 'skipped: not every source was read');
  end if;

  insert into app_settings (key, value, note)
  values ('review_alert_digest', to_jsonb(''::text), 'Open questions last emailed (set by the workflow).')
  on conflict (key) do nothing;
  select value #>> '{}' into v_old from app_settings where key = 'review_alert_digest' for update;
  if v_old = v_new then
    return jsonb_build_object('send', false, 'reason', 'unchanged since the last email');
  end if;
  update app_settings set value = to_jsonb(v_new), updated_at = now() where key = 'review_alert_digest';
  return jsonb_build_object('send', v_new <> '', 'reason', case when v_new = '' then 'nothing open' else 'changed' end);
end $$;

-- Retire v1 writer
drop function if exists public.save_report(jsonb);

-- ---------------------------------------------------------------------
-- 8. Permissions
--    RPCs: service_role only (n8n). Dashboard (anon): read-only, no settings/pricing.
-- ---------------------------------------------------------------------
revoke execute on function public.start_run(jsonb), public.find_cached_insights(jsonb),
                           public.finish_run(jsonb), public.fail_run(jsonb),
                           public.save_review_answer(jsonb), public.claim_review_alert(jsonb)
  from public, anon, authenticated;
grant execute on function public.start_run(jsonb), public.find_cached_insights(jsonb),
                          public.finish_run(jsonb), public.fail_run(jsonb),
                          public.save_review_answer(jsonb), public.claim_review_alert(jsonb)
  to service_role;

alter table public.report_runs         enable row level security;
alter table public.data_quality_issues enable row level security;
alter table public.app_settings        enable row level security;   -- no policies → anon can't read
alter table public.model_pricing       enable row level security;   -- no policies → anon can't read
alter table public.clean_sales         enable row level security;
alter table public.clean_projects      enable row level security;
alter table public.clean_people        enable row level security;
alter table public.review_answers      enable row level security;

drop policy if exists "dashboard read runs" on public.report_runs;
create policy "dashboard read runs" on public.report_runs for select to anon using (true);
drop policy if exists "dashboard read dq" on public.data_quality_issues;
create policy "dashboard read dq" on public.data_quality_issues for select to anon using (true);
drop policy if exists "dashboard read clean sales" on public.clean_sales;
create policy "dashboard read clean sales" on public.clean_sales for select to anon using (true);
drop policy if exists "dashboard read clean projects" on public.clean_projects;
create policy "dashboard read clean projects" on public.clean_projects for select to anon using (true);
drop policy if exists "dashboard read clean people" on public.clean_people;
create policy "dashboard read clean people" on public.clean_people for select to anon using (true);
drop policy if exists "dashboard read answers" on public.review_answers;
create policy "dashboard read answers" on public.review_answers for select to anon using (true);
grant select on public.latest_run_per_period to anon;

-- Table-level grants. Newer Supabase projects no longer grant these automatically on new
-- tables, and without them the policies above never get a chance ("permission denied for table").
-- anon: read-only on the report tables only (settings/pricing stay hidden). service_role: full access.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.report_runs, public.data_quality_issues,
                public.clean_sales, public.clean_projects, public.clean_people, public.review_answers to anon;
revoke all on public.app_settings, public.model_pricing from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Handy queries
-- Spend today:      select sum(cost_usd) from report_runs where created_at >= date_trunc('day', now());
-- Change budget:    update app_settings set value = '2.50' where key = 'daily_ai_budget_usd';
-- Model comparison: select model, insights_source, avg(latency_ms), avg(cost_usd), count(*) from report_runs group by 1,2;
-- Check cleaned rows against the source:  select status, count(*), sum(deal_amount) from clean_sales
--   where run_id = '<run id>' and in_period group by 1 order by 1;
-- Records with issues: select record_id, dq_flags from clean_people where run_id = '<run id>' and cardinality(dq_flags) > 0;

-- Tell the Supabase API (PostgREST) to pick up the new tables and functions immediately
notify pgrst, 'reload schema';
