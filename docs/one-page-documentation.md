# Keel: one-page documentation

Keel is the operations report I built for Koya Talent. It pulls Sales (Google Sheets), Project Delivery (Airtable) and People Ops (the API) into one report for any period you pick. n8n cleans the data and works out the numbers, Claude explains what they mean, Supabase stores everything, and the dashboard shows it. Every period counts back from 30 June 2026, because that's where the data ends.

## How to review it

| What | Where |
|---|---|
| Dashboard | https://keel-ops-reporting.vercel.app |
| Logins | I've sent you one login per role on Discord (admin, leadership, sales, delivery, people). Passwords aren't in the repo on purpose |
| Supabase | I've invited you to the project. The tables to look at are `report_runs`, `clean_sales`, `clean_projects`, `clean_people`, `data_quality_issues` and `review_answers` |
| n8n workflows | `week2-ops-reporting-v2.n8n.json` and `week2-error-handler.n8n.json` in the repo |
| Code | https://github.com/Chisomchima/keel-ops-reporting |
| Testing evidence | `docs/testing-evidence.md` |
| Video | https://www.loom.com/share/1879519e14d14aacb22c07a0679266e1 |

A quick tour: sign in as admin, pick Last 30 days and click Run report. It takes about 20 seconds. Then switch to Year to date and watch the numbers change. Open Sales, then Records to see the cleaned rows, and Data quality to see what the report wasn't sure about. Sign in as sales to see how much less that role can see.

## How a run works

1. **Start.** Run report on the dashboard calls n8n through a webhook protected by a secret. Before doing anything, n8n checks the period is valid, that the same report isn't already running, that we're under 30 runs an hour, and how much of the $1 daily AI budget is left.
2. **Collect.** It reads all three sources. Each gets three tries. If one still fails, that department shows "unavailable" and the report is marked partial. It never shows zeros, because "0 late projects" looks like good news.
3. **Clean and calculate.** It reads dates in any common format, reads money values, removes duplicates and tidies up statuses, then works out every number for the period, the period before it and each month. The sheet repeats the monthly marketing budget on every row, so spend is counted once a month.
4. **Don't guess.** Every problem is logged with the record, the field and what was done about it. Anything the report can't be sure of, like the currency, a date such as 03/04/2026, or what the spend column really means, goes under **Needs your decision**. An admin answers on the dashboard, the next report uses that answer, and n8n emails the open questions whenever the list changes.
5. **Explain.** Claude Sonnet gets a short summary of the numbers (about 6,000 tokens), never the raw rows. If the same report was explained before, the saved answer is reused for free. If Sonnet fails it tries Haiku, and if that fails too, a simpler summary is written by fixed rules. Any number Claude quotes that isn't in the data is listed on the dashboard.
6. **Save and show.** Everything is saved in one go: numbers, insights, data problems and the cleaned rows. Running it again doesn't duplicate anything. The dashboard has a page per department, each with an overview, the analysis, month by month bar charts, the records (with CSV download) and the data checks. Every number has an **i** button that explains how it was worked out.

A live run reads 148 Sales, 74 Airtable and 92 People rows, takes 20 to 25 seconds and costs about $0.03.

## How the numbers are worked out

- Win rate: won deals out of won and lost deals.
- Pipeline: open deals (Qualified or Proposal Sent).
- Cost per lead: marketing spend divided by leads.
- Active projects: In Progress or Blocked.
- On time: projects finished by their due date, out of finished projects that had a due date.
- Average delay: only counted over late projects.
- Headcount: people employed at the end of the period.
- Attrition: people who left, out of headcount at the start of the period.
- Time to hire: application to start date, for people who started in the period.

## Safety

- Everyone has their own login. Sales only sees Sales, and the same goes for Delivery and People. Leadership sees everything except individual People records. Only admins can run a report, because that's the part that costs money.
- The webhook secret and the Supabase service key only live in n8n and the server, never in the browser. The dashboard can only read.
- If a run crashes, a separate error workflow marks it failed and emails me which step broke and where to look. A run stuck for 10 minutes is marked failed too.
- A department with only 1 or 2 leavers shows "Under 3", so nobody can work out who left.

## Known limits

- Roles are enforced in the app. The database itself would let the dashboard's read-only key read every table, so locking that down is next.
- Projects don't keep a status history, so a past period uses each project's current status.
- The check on Claude's numbers flags things to look at. It doesn't prove a mistake.
- Cleaned rows are kept for the last 50 runs. Numbers and insights are kept for good.
