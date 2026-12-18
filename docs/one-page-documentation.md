# Keel, the AI Operations Reporting System: one-page documentation

**What it does.** It brings together Sales (Google Sheets), Project Delivery (Airtable) and People Ops (REST API) for a chosen reporting period. It cleans the records, calculates the Week 2 KPIs, has Claude analyse the *metrics* (never raw rows), stores everything in Supabase, and shows it on a dashboard. Periods are anchored to **30 June 2026**: Last 30 days, Last 90 days, Year to date, or a custom range.

**How a run works**
1. **Trigger.** Clicking *Run report* on the dashboard calls a Next.js server route. It sends the period to an n8n webhook protected by a secret header. This is the workflow's only trigger, so every run follows the same path and is tracked by the dashboard. Direct POSTs with the secret also work, and are recorded as `api`. n8n validates the request and calls `start_run` in Supabase. That call blocks duplicates, enforces the rate limit and daily AI budget, and creates a `running` row. The dashboard gets a 202 straight away and refreshes until the run finishes.
2. **Collect.** The Sheets, Airtable and HTTP nodes each retry 3 times and never stop the run. A failed source makes its department show "unavailable" and marks the run `partial`.
3. **Clean and calculate** (Code node *Build Report*). Columns are found by alias. Dates in any common format and money values are parsed and validated, IDs deduplicated, and statuses normalised. Records are filtered to the period first, then every KPI is calculated for the period, a comparison period and each month. Marketing spend is detected as a monthly budget and prorated by days.
4. **Data quality.** Every problem (blank/invalid/future date, missing status/amount/source, duplicate, status-date mismatch, skipped from a calculation, department with no records) is logged with the record, the field and the action taken. Flags are also attached to each cleaned record.
5. **Analyse.** About 2,900 tokens of KPIs and DQ summary go to Claude Sonnet 5.5, which returns a strict structured tool call. If an identical input was analysed before, the cached result is reused at no cost. Fallbacks: Haiku 5.5, then rule-based insights. A grounding check lists any number Claude quotes that isn't in the metrics.
6. **Store and show.** `finish_run` writes metrics, trend, insights, DQ issues and the cleaned records (`clean_sales/projects/people`) in one transaction that is safe to retry. The **Keel** dashboard shows one view at a time from a sidebar, and each view is split into tabs so a page answers one question: *Overview* (Summary, Key numbers); *Sales*, *Delivery* and *People*, each with Overview (key numbers), Analysis, Month by month (bar charts), Records (filterable cleaned rows with CSV export) and Data checks tabs; *Risks & actions*; and *Data quality* (Needs your decision, every problem found). Every number has an **i** button explaining how it is worked out. Anything the pipeline could not decide for certain (currency, unclear dates, the spend layout) is listed for a person to confirm instead of being guessed. People answer on the dashboard (admins anything, department leads their own department's), the next report uses the answer and says who gave it, and n8n emails the open questions whenever the list changes.

**KPI definitions (from the KPI guide).** Win rate = won ÷ (won + lost). Pipeline = open deals (Qualified + Proposal Sent). Cost per lead = spend ÷ leads. Active projects = In Progress or Blocked and not completed. On-time rate = completed on/before due ÷ completed *with* a due date. Average delay is measured over late projects only. Over budget is counted over completed projects. Headcount = employed at period end. Attrition = exits ÷ headcount at period start. Time to hire = application → start, for hires in the period.

**Reliability and security.** Webhook secret is used only server-side. Supabase writes go only through `security definer` RPCs callable with the service role. The dashboard uses the anon key and can only read. RLS hides settings. Labels sent to Claude are trimmed to 60 characters and marked as untrusted. An error workflow marks failed runs and emails a styled alert (Gmail) naming the failed node, stage, error and where to look first, and runs stuck as `running` for 10 minutes expire. Every run records model, prompt and code version, tokens, cost and latency. The dashboard never fills gaps with invented values: missing figures show `n/a`.

**Tested.** 100 offline checks on the real Sales and People data, 32 database checks on Postgres, and 51 sign-in, role and answer checks against a running dashboard. See `docs/testing-evidence.md`.

**Known limits**
- Project status history isn't kept, so "active in a past period" uses the current status.
- Spend is prorated by day within each month.
- Project Delivery was tested offline on synthetic records (the Airtable view can't be downloaded automatically).
- The grounding check flags numbers to verify; it doesn't prove an error.
- Cleaned records are kept for the latest 50 runs; metrics and insights are kept forever.

**Who sees what.** Everyone signs in with a personal account. Admins see everything and are the only ones who can run a report. Leadership sees the whole report but not individual People records. Sales, Delivery and People leads see only their own department, including its records. The rules are checked on the server for every page and download, not just hidden in the menu.

**Business rules.** Win rate is marked early when more deals than usual are still open. Attrition is shown with its count. Department exits under 3 are hidden for privacy, and Claude never guesses why people left. Claude only calls a figure good or bad against a target, the previous period or the trend.

**Writing style.** Prompt v2.2 and later ask Claude for short, plain sentences with no em or en dashes; the dashboard also removes any that slip through.

**Run it.** Run `01_supabase_schema.sql` in the Supabase SQL Editor (it includes the grants and a schema-cache reload). Then `python3 tools/build_workflow.py --supabase-ref <ref> --out my.n8n.json`, import it and the error workflow, add credentials, pick the Airtable table, and activate. Finally `cd ops-dashboard && npm i && npm run dev`.
