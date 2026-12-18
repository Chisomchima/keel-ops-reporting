# Keel: AI Operations Reporting System (Week 2)

**Keel** is the operations report for Koya Talent. Sales (Google Sheets) + Project Delivery (Airtable) + People Ops (API) → n8n cleans the data and calculates the KPIs → Claude analyses the metrics → Supabase stores the cleaned records, metrics, insights and data-quality log → Next.js dashboard. Periods are anchored to **30 June 2026**.

## What's in the kit
| Path | What it is |
|---|---|
| `week2-ops-reporting-v2.n8n.json` | Main workflow (code embedded, source links preset) |
| `week2-error-handler.n8n.json` | Error workflow: marks the run failed in Supabase and emails a styled alert via Gmail |
| `01_supabase_schema.sql` | Tables (incl. `clean_sales/projects/people`), settings, pricing, RPCs, RLS. Safe to re-run |
| `ops-dashboard/` | Keel, the Next.js dashboard: sidebar views split into tabs, fixed period controls, KPI changes, monthly charts, risks and actions, data quality, cleaned records with CSV export |
| `code/*.js` | The Code nodes (3 in the main workflow + `04_error_alert.js`, the styled alert email). **Edit these, then run `tools/build_workflow.py`** |
| `tools/build_workflow.py` | Embeds the code into the workflow and fills in your Supabase ref (and optional alert email) |
| `tests/` | Offline test suite (real Sales + People data), Postgres schema tests, demo-data generator |
| `docs/` | Testing evidence, model-selection note, one-page documentation, Loom script |

## Setup (about 30 min)
1. **Supabase:** SQL Editor → paste and run the whole of `01_supabase_schema.sql`. It also grants the dashboard read access and ends with `notify pgrst, 'reload schema';` so the API sees the new tables and functions straight away. This is SQL, not a terminal command.
2. **Build your workflow copy:**
   `python3 tools/build_workflow.py --supabase-ref <your-ref> --out mine.n8n.json`
   The failure-alert recipient (and optional dashboard URL / Supabase ref) are read from `tools/build_config.json`; command-line flags override them.
   This writes `mine.n8n.json` and `mine-error-handler.n8n.json`. Import both into n8n.
3. **Credentials in n8n:**
   - Webhook → *Header Auth*: name `x-report-secret`, value from `openssl rand -hex 32`.
   - Claude (primary) and Claude (fallback) → **Anthropic** credential (your API key). If your n8n version doesn't list it under *Predefined credential type*, use *Header Auth* with name `x-api-key` instead.
   - *Send Alert (Gmail)* in the error workflow → **Gmail OAuth2** (sign in with the Google account that should send the alert).
   - Start Run, Lookup Cache, Finish Run, and *Mark Run Failed* → *Supabase API* (project URL + **service_role** key).
   - Sales → Google Sheets OAuth (the sheet URL is preset). Projects → Airtable token (the base is preset; **pick the table**). If your token can't see the base, open the shared view → *Copy base* → point the node at your copy.
4. **Main workflow → Settings → Error workflow → "Week 2: Error Handler".** Activate.
5. **First run check.** The workflow has **one trigger, the Webhook**. To watch a run on the canvas, click *Listen for test event* on the Webhook node, then send a request to the **test** URL:
   ```bash
   curl -X POST https://<your-n8n>/webhook-test/ops-report -H "x-report-secret: <secret>" \
        -H "Content-Type: application/json" -d '{"period":"last_30","model":"claude-sonnet-5-5"}'
   ```
   (Or point the dashboard's `N8N_WEBHOOK_URL` at the test URL and click *Run report*.) In *Build Report* output, check `source_health` (Sales 148, People 92, Airtable = the view's count) and `dq_summary.column_map`. If an Airtable column wasn't detected, set it in `PIN.projects` in `code/02_build_report.js` and rebuild. Then set `EXPECTED_MIN_ROWS.projects` to about 80% of the real count.
6. **Dashboard:** `cd ops-dashboard && cp .env.local.example .env.local`, fill it in (the Supabase **publishable/anon** key, never the service_role key; `N8N_WEBHOOK_SECRET` must match step 3), then `npm install`. Set up sign-in (see *Roles and sign-in* below): `SESSION_SECRET` and one `DASHBOARD_ACCOUNTS` entry per person. Then `npm run dev` and open http://localhost:3000.
   - Stop `npm run dev` before running `npm run build` in the same folder: both use `.next`, and running them together breaks the dev server ("Cannot find module", Internal Server Error). To recover: `rm -rf .next && npm run dev`.
7. **After changing anything in `code/`:** run `tools/build_workflow.py` again and re-import both workflow files into n8n.
8. **Open questions:** the workflow has a second webhook, `/ops-answer`, for answers from the dashboard. Give it the same Header Auth credential as the main Webhook, and the Send Review Email node the same Gmail credential as the error workflow. The dashboard finds `/ops-answer` from `N8N_WEBHOOK_URL`; set `N8N_ANSWER_WEBHOOK_URL` only if yours lives elsewhere.

## Using Keel
- **Top bar (fixed):** pick a period (30 days, 90 days, Year to date) or *Custom* dates and the AI model, then **Run report**. *History* opens any earlier run. The bar stays in place while you move around, so nothing jumps when a report loads.
- **Sidebar views, each split into tabs:** Overview (Summary, Key numbers); Sales, Project Delivery and People Operations, each with the same five tabs: Overview (the question the page answers, a one-line summary and the key numbers), Analysis (Claude's analysis plus that department's things to watch and suggested actions), Month by month (bar charts and breakdown tables), Records (cleaned rows with search, dropdown filters, a flagged-only filter, a CSV download of exactly the rows shown, and a detail modal per row) and Data checks (that source's problems and open decisions); Risks & actions; Data quality (Summary with **Needs your decision**, Every problem found). Every number has an **i** button that explains what it means, how it is worked out (with this report's own sum) and how the change was judged. Changes are written in words ("Up 1 from 11, Better"). "About this report" opens the model, cost and method. The header holds only the period buttons, Run report (admins; the model choice and custom dates live in its pop-up) and an account menu with your role, report history and sign out. Charts are plain bar charts, each with a line saying how to read it. The tab lives in the URL (`?view=sales&tab=records`), so every page can be linked. Badges on the sidebar and on tabs show the number of risks and data issues, and `!` marks a department whose source was down. On phones the sidebar becomes a scrolling strip and modals open as bottom sheets.
- **Feedback:** every click shows a progress bar at the top straight away and dims the old content until the new view arrives, so the page never looks frozen. While a run is in progress the page refreshes itself and shows a toast when the report is ready.
- **Honest numbers:** every figure comes from the stored metrics. Missing values show `n/a` or "No previous figure", never a made-up zero. The "Improved" list is calculated from the metrics, not written by the AI, and the grounding line lists any number Claude quoted that isn't in the data.
- **House style:** short, plain sentences and no em or en dashes, in the UI and in the AI text. Claude is told this in the prompt (v2.2 and later), and the dashboard also cleans any dash that slips through when it loads a run.

## Roles and sign-in
Everyone signs in with their own account at `/login`. A session lasts 8 hours; **Sign out** is in the top bar.

| Role | Sees | Individual records and CSV | Run report |
|---|---|---|---|
| `admin` (super admin) | Every view | Sales, Delivery, People | Yes |
| `leadership` | Every view | Sales and Delivery (People records are restricted) | No |
| `sales` | Sales only | Sales | No |
| `delivery` | Project Delivery only | Projects | No |
| `people` | People Operations only | People | No |

- **Add a person:** `cd ops-dashboard && npm run add-user -- <username> <role>`. It prints an account entry and a generated password. Add the entry to `DASHBOARD_ACCOUNTS` (comma separated) in `.env.local` and in Vercel, then restart or redeploy. Share the password privately.
- **Remove a person or change a role:** edit or delete their entry. It takes effect on their next click, and a new password signs out their old sessions.
- **Where it's enforced:** the middleware turns away anyone signed out and sends a role to its own view. The page, the records query and both API routes check the role again, so a hand-typed URL or API call gets nothing it shouldn't. Data quality issues that name People records follow the People records rule.
- Passwords are stored only as scrypt hashes. Five wrong passwords lock a username for 15 minutes (per server instance). Only admins can start a run, which is the step that costs money.
- The rules live in `ops-dashboard/lib/access.ts`. To let department leads also see the company Overview, add `'overview'` to their `views`.

## Troubleshooting
| Message | Cause | Fix |
|---|---|---|
| `Could not find the table 'public.report_runs' in the schema cache` (PGRST205) | The schema SQL hasn't been run on this project | Run `01_supabase_schema.sql` in the Supabase SQL Editor |
| `permission denied for table report_runs` (42501) | Newer Supabase projects don't grant table access by default | Re-run the schema SQL (it includes the `grant` lines). n8n must use the **service_role** key |
| `Could not find the function public.start_run(p)` (PGRST202) | The API's schema cache is older than the functions | Run `notify pgrst, 'reload schema';` in the SQL Editor, then retry |
| Login page says sign-in isn't set up | `SESSION_SECRET` (32+ characters) or `DASHBOARD_ACCOUNTS` is missing | Add both to `.env.local` (and Vercel), then restart |
| "That username and password don't match" for a new account | The entry wasn't picked up | Check it is comma separated with no spaces inside, and restart `npm run dev` |
| `401` / wrong secret from the webhook | `x-report-secret` differs between n8n and `.env.local` | Use the same value in both; restart the dashboard after editing `.env.local` |
| Webhook `404` | Test URL used without *Listen for test event*, or production URL with the workflow inactive | Click *Listen for test event*, or activate the workflow and use `/webhook/` |
| Dashboard shows Internal Server Error after a build | `next build` and `next dev` shared `.next` | `rm -rf .next && npm run dev` |
| A department says "unavailable" | That source failed after 3 retries (run is `partial`) | Check the credential on that node in n8n; for Airtable, check the table is picked |

## Tests
```bash
node tests/test_harness.js                            # 100 checks on the real Sales + People data
npm i @electric-sql/pglite && node tests/sql_test.mjs     # 32 checks: schema + RPCs on real Postgres
node tests/make_demo.js /tmp/demo.json && (cd ops-dashboard && DEMO_RUNS_FILE=/tmp/demo.json npm run dev)   # preview the dashboard without Supabase
(cd ops-dashboard && npx tsc --noEmit)                # type-check the dashboard
node tests/access_test.mjs                            # 51 role, sign-in and answer checks against a real dashboard server (demo data)
```
The demo file contains placeholder AI text marked `[DEMO]`. Never set `DEMO_RUNS_FILE` in production. Stop any running `npm run dev` before previewing on the same port.

## What changed (and why)

### v3.1: business edge cases (prompt v2.3)
| Change | Why |
|---|---|
| `open_share_of_leads` and `early_results` on Sales | A short, recent period has more deals still open, so a lower win rate there is often timing, not a real drop |
| Attrition shown as "X of Y people", plus a low-confidence warning under 5 exits | With about 18 people per department, one exit moves the rate by 5 points |
| Department exits under 3 hidden (`MIN_GROUP`) | Privacy: a small number plus a department and month can identify a person |
| Optional `TARGETS`; prompt v2.3 forbids judging a figure with nothing to compare it to | Without a goal, "a strong 60% win rate" is opinion, not data |

### v3: Keel dashboard and v2.2 prompt
| Change | Why |
|---|---|
| Dashboard rebuilt and branded **Keel**: one view at a time from a sidebar (Overview, Sales, Delivery, People, Risks & actions, Data quality, Records) instead of one long page | Less on screen at once; leadership reads the Overview, teams go straight to their view |
| Period controls, custom dates and history moved into a fixed top bar | Controls no longer move up and down when content changes |
| Instant loading feedback: top progress bar, dimmed content, spinner on the clicked sidebar item, loading skeleton | Clicks used to look like nothing happened while the server loaded the next view |
| Summary first, then a "needs your decision" callout, then what got better, what to watch and the most important next step. Plain-English labels and explanations on every number | Clear hierarchy: what happened, what needs attention, what to do |
| Charts only when there are 3+ months of data; whole-number axes for counts; part months drawn lighter | No misleading trends from too few points |
| No invented values: `n/a`, "No previous figure", calculated "Improved" list | Data integrity |
| Prompt **v2.2**: plain executive writing, no em or en dashes; dashes also cleaned on load, in alerts and in period labels (`1 Jan to 30 Jun 2026`) | House style; avoids AI-sounding text |
| Schema SQL adds table grants and a schema-cache reload | Fixes `permission denied` and `schema cache` errors on new Supabase projects |
| Alert email and workflow names updated (`Keel: report failed at ...`, `Week 2: Error Handler`) | Consistent naming |

### v2.1
| Change | Why |
|---|---|
| **Cleaned records stored** in `clean_sales/projects/people`, per run, with `in_period` and per-record `dq_flags` | Required by the brief ("store the cleaned records"); every KPI can be traced to its rows |
| **Marketing spend counted once per month**, prorated by day | The sheet repeats the monthly budget on every lead row. Summing rows overstated YTD spend 8.3× (117,500 vs 14,100) |
| **Claude request fixed**: `tool_choice: auto` + `strict` tool, `effort: medium`, `max_tokens` 16,000 | Sonnet 5.5 returns 400 on forced tool use, so every v2 run silently fell back to Haiku |
| **Columns detected automatically** (aliases), with missing-column errors | Real headers are `lead_id`, `deal_amount`, `employee_id`, … (not the v2 guesses) |
| People API envelope (`{records:[…]}`, incl. empty) unwrapped; partial pages flagged | Matches the real API response |
| Fewer false DQ flags: 0 on a Closed Lost deal, future due dates and scheduled starts no longer flagged | 17 real issues instead of 60+ noisy ones |
| New metrics: revenue ÷ spend, win rate and share per source, average deal, overdue active projects, team late/over-budget, net headcount change, upcoming starts, attrition by department, monthly trend | Answers the KPI guide's questions (is spend working, where are exits concentrated, …) |
| People status checks (Exited with no exit date, Active with no start, …) | Status and dates disagree in messy data |
| **One trigger (Webhook)**; Manual and disabled Schedule triggers removed | One path to test and explain; the dashboard follows every run (202 + polling), failures reach the Error Handler, and each run records whether it came from the dashboard or a direct API call |
| Dashboard: period tabs, KPI changes against the comparison period, monthly trends, cleaned records with CSV export, run cost and model | Stakeholder clarity and test evidence |
| `tools/build_workflow.py`, real test suite, Postgres tests | The workflow JSON and the code can no longer drift apart |

## Edge-case coverage
| Area | Edge case | How it's handled |
|---|---|---|
| Input | Bad period/dates, start > end, range > 2 years, outside the data | 400 with a list of errors |
| | Custom range partly outside Jan 2025 to Jun 2026 | Clamped to the data, with a note on the dashboard |
| | Comparison period before the data starts | No comparison; Claude is told not to claim trends |
| Sources | Source down / rate-limited | 3 retries, then the department shows "unavailable" (not zeros) and the run is `partial` |
| | Empty source, fewer rows than normal, partial API page | `source_empty`, `low_row_count`, `partial_page` |
| | Unknown column names | Matched by alias; a missing required column logs one error |
| Data | Blank / `N/A` / `#REF!` / impossible dates (2026-02-30, 31/02) | Flagged; excluded only from the metrics that need them |
| | DD/MM vs MM/DD, Sheets serial dates, ISO timestamps | Parsed. A date like 03/04/2026 that could be either is left out and listed under **Needs your decision** until someone answers on the dashboard (or sets `DATE_ORDER`) |
| | `$12,000`, `(500)`, `12k`, `1.200,50` | Parsed, or flagged as ambiguous; never guessed |
| | Currency never stated in the data | No currency is assumed: amounts show as plain numbers and the question is listed under **Needs your decision** until an admin answers on the dashboard (or sets `CURRENCY`). Two currencies in one source are flagged, never added up silently |
| | Anything the pipeline had to decide (spend layout, status vs date, duplicates with different details) | Listed under **Needs your decision** with what was done for now and the question for a person |
| | Nobody looks at the dashboard | After each complete run, n8n emails the open questions to the alert address, **only when the list changed** since the last email. A failed email is retried on the next run. Partial runs don't email (a missing source would hide its questions) |
| | A person answers | Admins answer any question on the dashboard; a department lead answers their own department's. The answer goes through n8n's `/ops-answer` webhook to `save_review_answer`, which checks it fits the question. The next run uses it and shows who answered, when and their note. Old answers are kept as history. An answer about specific records covers exactly those records: if new ones appear, the question opens again |
| | Duplicates | Every department's Data checks tab has a Duplicates panel, even when there are none. Exact copies are counted once (the Sheets row number is ignored when comparing); the same ID with different details goes to Needs your decision. Over 5% exact copies in one source is asked about as a likely broken export |
| | Missing status / source / owner / team | Kept and grouped as "(missing …)", excluded from status metrics, flagged |
| | Duplicate IDs | First kept, the rest logged (People: exact duplicates only, so rehires stay) |
| | Status vs dates disagree | `status_date_mismatch` with the action taken |
| | Small samples, division by zero | `null` plus a warning; low-confidence notes for Claude |
| Business | Recent deals not closed yet, so win rate and revenue look worse | If more of the period's leads are still open than in the comparison period (10+ points), the run is marked `early_results`, the win rate card says "Early: X of Y leads still open", and Claude is told not to call it a decline |
| | Small teams make attrition jump (1 exit in 18 people is 5.6%) | Attrition is shown with its count ("3 of 54 people"), a warning under 5 exits, and Claude gives counts with small-sample rates |
| | One person's exit could be identified from a department breakdown | Departments with 1 or 2 exits show "Under 3" and no rate, on the dashboard and in Claude's input. Claude is told never to identify leavers or guess why they left |
| | No targets, so "strong" or "weak" means nothing | `TARGETS` in `code/02_build_report.js` (empty by default). Claude judges a metric only against a target, the comparison period or the trend |
| AI | Claude down / overloaded / refusal / truncated / plain-text reply | Fallback model → rule-based; JSON in text accepted; tokens still costed |
| | Claude quotes numbers not in the data | Grounding check lists them on the dashboard |
| | Instructions hidden in data labels | Labels cleaned and capped at 60 chars; the prompt marks them as untrusted |
| Cost | Repeat run, runaway spend, button spam | Insight cache ($0), daily budget, rate limit, run dedupe |
| Security | Public webhook, keys | Header secret used only server-side; service_role only in n8n; anon read-only; RLS on settings |
| | Who sees what | Personal accounts with roles (admin, leadership, sales, delivery, people), checked in middleware and again on every data read; People records only for People Ops and admins |
| Reliability | Crash mid-run, retry after timeout | Error workflow + 10-min expiry; `finish_run` is idempotent and transactional |

## Useful SQL
```sql
-- Model comparison for the model-selection note
select model, insights_source, count(*), round(avg(latency_ms)) ms, round(avg(cost_usd)::numeric,4) usd
from report_runs where status <> 'running' group by 1,2 order by 1;
-- Recount a run's sales metrics from its stored cleaned rows
select status, count(*), sum(deal_amount) from clean_sales where run_id = '<run id>' and in_period group by 1;
-- Records with data-quality flags
select record_id, dq_flags from clean_people where run_id = '<run id>' and cardinality(dq_flags) > 0;
```
