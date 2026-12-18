# Keel: operations reporting for Koya Talent

This is my Week 2 project for the Koya AI Automation program. Keel pulls the Sales sheet (Google Sheets), the Project Delivery base (Airtable) and the People Ops API into one report. n8n cleans the data and works out the numbers, Claude writes a short analysis of those numbers, Supabase stores everything, and a Next.js dashboard shows it.

- Live dashboard: https://keel-ops-reporting.vercel.app
- Video walkthrough: https://www.loom.com/share/1620cb4553234c3f847690ade1d59cdd

All periods are measured back from 30 June 2026, because that's where the source data ends.

## How it works

1. Someone picks a period on the dashboard and clicks Run report.
2. n8n checks the request, makes sure the same report isn't already running, and checks the daily AI budget.
3. It reads all three sources. Each one gets three tries. If one still fails, that department shows as unavailable and the report is marked partial. I never show zeros for a missing source, because "0 late projects" looks like good news.
4. A Code node cleans the rows and works out every number. Anything it can't be sure about (a date like 03/04/2026, a currency nobody told me, a duplicate ID with different details) is left out and listed under **Needs your decision** instead of being guessed.
5. Claude gets a short summary of the numbers, not the raw rows, and writes the analysis. I check every number it quotes against the data. If Claude fails or the daily budget is used up, the report still comes out with a simpler summary written by fixed rules.
6. The cleaned rows, numbers, analysis and data problems are saved in Supabase and the dashboard picks them up.

A live run reads 148 Sales rows, 74 Airtable rows and 92 People rows, takes 20 to 25 seconds and costs about $0.03. Running the same report again reuses the saved analysis, so it takes about 2 seconds and costs nothing.

## What's in the repo

| Path | What it is |
|---|---|
| `week2-ops-reporting-v2.n8n.json` | The main n8n workflow |
| `week2-error-handler.n8n.json` | The error workflow. If a run crashes it marks it failed and emails me |
| `01_supabase_schema.sql` | Every table, setting and database function. Safe to run more than once |
| `ops-dashboard/` | The Keel dashboard (Next.js) |
| `code/` | The JavaScript inside the n8n Code nodes. I edit it here, not in n8n |
| `tools/build_workflow.py` | Puts the code from `code/` into the workflow files |
| `tests/` | Offline tests on the real data, database tests and a demo data file |
| `docs/` | Testing evidence, model selection note, one page documentation and my submission answers |

## Setting it up

This takes about 30 minutes.

**1. Database.** Open the Supabase SQL Editor, paste in all of `01_supabase_schema.sql` and run it.

**2. Build the workflows.** Put your Supabase project ref, alert email and dashboard link in `tools/build_config.json`, then run:

```bash
python3 tools/build_workflow.py --out mine.n8n.json
```

That writes `mine.n8n.json` and `mine-error-handler.n8n.json`. Import each one into n8n as its own workflow.

**3. Credentials in n8n.**
- Webhook: Header Auth called `x-report-secret`. I made the value with `openssl rand -hex 32`.
- Both Claude nodes: your Anthropic credential.
- Sales: Google Sheets. The sheet link is already set.
- Projects: Airtable. The base is already set, but you need to pick the table.
- Start Run, Lookup Cache, Finish Run and Mark Run Failed: Supabase, with the service_role key. That key only ever goes in n8n.
- Send Alert and Send Review Email: Gmail.
- The answer webhook (`/ops-answer`): the same Header Auth as the main webhook.

**4. Error workflow.** In the main workflow go to Settings, set Error workflow to "Week 2: Error Handler", save, and activate the main workflow.

**5. Dashboard.**

```bash
cd ops-dashboard
cp .env.local.example .env.local
npm install
npm run add-user -- admin admin
npm run dev
```

Fill in `.env.local` first. It needs the Supabase URL and the publishable (anon) key, never the service_role key. It also needs the n8n webhook URL and the same secret as step 3, plus a `SESSION_SECRET` (another `openssl rand -hex 32`). `add-user` prints an account line and a password. Put the line in `DASHBOARD_ACCOUNTS`. The dashboard runs on http://localhost:3000.

**6. First run.** Sign in, pick Last 30 days and click Run report. In n8n, open the Build Report step and check that it read 148 Sales rows and 92 People rows, plus however many your Airtable view has. If an Airtable column wasn't picked up, set it in `PIN.projects` in `code/02_build_report.js` and build again.

Whenever I change anything in `code/`, I run the build script again and re-import both workflows.

## Using the dashboard

The header has the period buttons, Run report and an account menu (role, report history, sign out). The sidebar has Overview, one page per department, Risks and actions, and Data quality.

Each department page has the same five tabs: Overview, Analysis, Month by month, Records and Data checks. Records lists the cleaned rows for the period, and the CSV button downloads exactly the rows you can see. Data checks shows that source's problems, duplicates and open questions.

Every number has an **i** button that explains what it means and how it was worked out, using that report's own figures. Changes are written in words, like "Up 1 from 11, better". If there's no figure to compare with, it says so instead of showing zero.

When the report hits something it can't decide, the question goes under **Needs your decision** and n8n emails it to the alert address. It only emails when the list of questions changes, so it doesn't turn into noise. An admin answers on the dashboard, and the next report uses the answer and shows who gave it and when.

## Who sees what

Everyone signs in with their own account. A session lasts 8 hours.

| Role | Pages | Records and CSV | Can run a report |
|---|---|---|---|
| admin | Everything | All three departments | Yes |
| leadership | Everything | Sales and Delivery. People records stay private | No |
| sales | Sales | Sales | No |
| delivery | Project Delivery | Projects | No |
| people | People Operations | People | No |

Only admins can run a report, because that's the step that costs money. Roles are checked when a page loads and again on every data request, so typing a URL by hand doesn't get around them. Passwords are stored as scrypt hashes, and five wrong tries lock the username for 15 minutes. The rules live in `ops-dashboard/lib/access.ts`.

To add someone, run `npm run add-user` with their username and role, add the line to `DASHBOARD_ACCOUNTS` locally and in Vercel, then redeploy. To remove them, delete their line.

## Problems I hit and how to fix them

| What you see | Why | Fix |
|---|---|---|
| `Could not find the table 'public.report_runs'` | The schema hasn't been run | Run `01_supabase_schema.sql` |
| `permission denied for table report_runs` | New Supabase projects don't grant table access by default | Run the schema again. It has the grant lines |
| `Could not find the function public.start_run` | Supabase's API hasn't picked up the new functions yet | Run `notify pgrst, 'reload schema';` in the SQL Editor |
| The login page says sign-in isn't set up | `SESSION_SECRET` or `DASHBOARD_ACCOUNTS` is missing | Add both and restart |
| 401 from the webhook | The secret in n8n and in `.env.local` don't match | Use the same value in both and restart the dashboard |
| 404 from the webhook | The workflow isn't active | Activate it |
| A report comes back empty | The workflow was pasted into another workflow, so n8n renamed the nodes | Import it as a new workflow |
| "Cannot find module" after a build | `next build` and `next dev` both write to `.next` | Stop the dev server, run `rm -rf .next`, then `npm run dev` again |
| A department says unavailable | That source failed three times | Check the credential on that node. For Airtable, check the table is picked |

## Tests

```bash
node tests/test_harness.js                              # 100 checks on the real Sales and People data
npm i @electric-sql/pglite && node tests/sql_test.mjs   # 32 checks on the database functions
node tests/access_test.mjs                              # 51 checks on roles, sign-in and answers
(cd ops-dashboard && npx tsc --noEmit)                  # type check
```

To look at the dashboard without Supabase, run `node tests/make_demo.js /tmp/demo.json`, then start the dashboard with `DEMO_RUNS_FILE=/tmp/demo.json`. The demo analysis text is clearly marked as demo text. Never set that variable in production.

## Decisions worth knowing about

- **Marketing spend is counted once a month.** The sheet repeats the monthly budget on every lead row. Adding up the rows made year to date spend 117,500 when it's really 14,100.
- **No currency is shown.** Nobody told me the currency, so amounts are plain numbers until someone answers that question on the dashboard.
- **Unclear dates are left out, not guessed.** 30 February is flagged. 03/04/2026 could be March or April, so it waits for a person.
- **Win rate in a short period can be early.** If many of the period's leads are still open, the dashboard says the result is early and Claude is told not to call it a drop.
- **Small groups are hidden.** A department with 1 or 2 exits shows "Under 3" with no rate, so nobody can work out who left.
- **Claude only explains, it doesn't count.** Every number comes from the workflow. Any number Claude quotes that isn't in the data is listed on the dashboard.
- **One trigger.** Reports run when someone clicks Run report. The brief allowed manual, scheduled or webhook, and on demand fits how leadership asks for reports.

## What I'd do next

- Lock access down in the database too. Right now the dashboard's read-only key can read every table, and the roles are enforced in the app.
- Measure periods from today's date once the data is live, not from 30 June 2026.
- Agree targets with each department head, so the report can say whether a number is good, not just whether it moved.

## Handy SQL

```sql
-- cost and speed per model
select model, insights_source, count(*), round(avg(latency_ms)) as ms, round(avg(cost_usd)::numeric, 4) as usd
from report_runs where status <> 'running' group by 1, 2 order by 1;

-- recount the latest run's sales numbers from its saved rows
select status, count(*), sum(deal_amount) from clean_sales
where in_period and run_id = (select id from report_runs where status = 'completed' order by created_at desc limit 1)
group by 1;
```
