# Week 2 submission: Keel, AI Operations Reporting System

## 1. Workflow artifact

- Main workflow: https://github.com/Chisomchima/keel-ops-reporting/blob/main/week2-ops-reporting-v2.n8n.json
- Error handler: https://github.com/Chisomchima/keel-ops-reporting/blob/main/week2-error-handler.n8n.json
- Repo (Code node source, Supabase schema, tests, dashboard): https://github.com/Chisomchima/keel-ops-reporting

## 2. Dashboard

[DASHBOARD LINK]

Reviewer sign-in: [USERNAME AND HOW YOU'RE SHARING THE PASSWORD]. Access is role based: admin, leadership, sales, delivery and people each see a different part of the report.

## 3. Testing evidence

All periods are anchored to 30 June 2026. Offline results come from 100 pipeline checks on the real Sales and People data, 32 database checks on Postgres, and 51 sign-in, role and answer checks against a running dashboard. Full evidence: https://github.com/Chisomchima/keel-ops-reporting/blob/main/docs/testing-evidence.md

| Test case | Expected result | Actual result | Passed? | Notes or fix made |
| --- | --- | --- | --- | --- |
| Source retrieval accuracy | All records from the 3 sources are pulled and match the source | Sales 148 of 148 rows, People API 92 of 92. Columns detected automatically (`lead_id`, `deal_amount`, `employee_id`). Airtable: [LIVE ROW COUNT] rows, matching the shared view | Yes | The People API wraps rows in `{records: [...]}` with metadata, which my first version didn't expect. I now unwrap it and flag a partial page. Columns are matched by alias, so renamed headers don't break the run |
| Selected-period reporting | Metrics change with the period, and no period comes back empty | Leads: last 30 days 9, last 90 days 25, year to date 49, custom H2 2025 49. Invalid custom dates are rejected with a 400 | Yes | Periods count back from 30 June 2026, never from today. Each period is compared with the same-length window before it, or with the same months last year for year to date |
| Metric calculation validation | A hand-checked sample matches the source data | Every checked figure matches an independent recount. YTD: revenue won 189,450, win rate 60.0%, marketing spend 14,100, headcount 81, attrition 5.6% | Yes, after a fix | My first version summed `marketing_spend` and got 117,500 for YTD. The sheet repeats the monthly budget on every lead row, so it was 8.3x too high. Spend is now counted once per month and prorated by day: 14,100. Testing also caught a lead dated 30 Feb 2026, which doesn't exist; it is flagged and left out of every period |
| Claude insight quality | Insights use only the calculated metrics and fill every required field | Claude gets about 2,900 tokens of KPIs, trend and data quality summary, never raw rows. A strict tool schema returns the summary, risks, actions, warnings and department answers. A grounding check lists any number Claude quotes that isn't in the data. Live: [GROUNDING RESULT FROM 3 RUNS] | Yes, after a fix | My first version forced `tool_choice`, which Sonnet 5.5 rejects with a 400. The fallback hid the error, so every "Sonnet" run had really been answered by Haiku. I switched to `auto` with a strict tool, and the dashboard now shows which model answered each run |
| Supabase and dashboard update | Cleaned records, metrics, insights and data quality notes are saved, and the dashboard shows the latest run | One transaction stores 148 + 12 + 92 cleaned rows, 17 data quality issues, metrics, trend and insights. A retry doesn't duplicate rows. The stored rows reproduce the metrics. Live: the new run shows on the dashboard in [SECONDS] seconds | Yes | I wasn't storing cleaned records at first. I added a clean table per source with `in_period` and per-record flags, so every KPI can be traced to its rows and exported to CSV |
| Messy data handling | Blank and impossible dates, missing statuses and amounts, and incomplete records are handled without breaking the run | Each planted problem is flagged with what was done: missing status (kept as a lead, left out of won/lost), missing amount (left out of revenue), missing source (grouped as "missing source"), 30 Feb date (left out). Also tested: duplicates, `12k`, `1.200,50`, DD/MM dates, a source going down (run marked partial), both AI models down (rule-based summary) | Yes, after a fix | My first rules flagged over 60 issues, most of them normal: a 0 amount on a Closed Lost deal, a future due date, a scheduled start. I removed those, leaving 17 real issues. A source that is down shows as "unavailable", never as zeros |

## 4. Video walkthrough

[VIDEO LINK]

## 5. Reflection sheet

**1. In a business setting, what clarifying questions would you ask when assigned this project?**

- Who reads this report, and what decision do they make with it? That decides which KPIs lead and how much detail each person gets.
- How is each KPI defined? Is revenue the deal value when won, or cash received? Is win rate won ÷ all leads, or won ÷ closed deals? Is attrition measured against headcount at the start or the average?
- Which columns mean what? I would have asked this before building. `marketing_spend` turned out to be a monthly budget repeated on every row.
- Are there targets? Without them the AI can't honestly call a 60% win rate good or bad.
- Who may see what? People data includes exits, so I'd want to know who can see individual records.
- How fresh does the data need to be, and how often will it run? That decides caching and the AI budget.
- If one source is down, should the report go out with that department marked missing, or not go out at all?
- Who owns each source? I couldn't get automatic access to the Airtable view, and that should have been sorted on day one.

**2. What was the most significant challenge you faced while building this automation, and what was its root cause?**

The hardest part wasn't errors. It was results that looked right but weren't. Two examples. Marketing spend was 8.3x too high because I summed a column that repeats the monthly budget on every row. And every "Sonnet" report had quietly been written by Haiku: Sonnet 5.5 rejects forced tool use with a 400, and my fallback caught the error, so the run still succeeded. The root cause was the same both times. I trusted my assumptions about the data and the API instead of checking them against real output, and my error handling made the failure invisible instead of loud. I fixed it by testing against the real data, recording which model actually answered each run, and showing which columns were matched and why every row was flagged.

**3. If you were to start this project again with your current knowledge, what is the one thing you would do differently to make the solution more robust or efficient?**

I would start by profiling the real data and agreeing on metric definitions before writing any workflow logic, with one live end-to-end run on day one. Counting distinct spend values per month would have caught the 8.3x error in minutes. The first live run would have shown the 400 from Sonnet and the Airtable access problem straight away. Instead I found them late, and the Airtable side was tested on synthetic records for most of the week.

**4. What edge cases did you account for, and how did you account for them?**

- **No guessing:** where the data isn't clear, the report asks instead of assuming. Currency is never assumed (amounts are plain numbers until someone confirms it), a date like 03/04/2026 is left out until someone says whether dates are day first or month first, and every judgement call the pipeline made is listed on the dashboard under **Needs your decision**, with what it did for now and the question to answer. Someone can answer right there (admins anything, department leads their own department's questions); the next report uses the answer and shows who gave it. n8n also emails the open questions, but only when the list changes, so the email doesn't turn into noise.
- **Messy data:** blank, `N/A` and impossible dates, DD/MM vs MM/DD, spreadsheet serial dates, money like `$12,000`, `(500)`, `12k` and `1.200,50`, missing statuses, owners and sources, duplicate IDs, and statuses that contradict dates. Each is parsed or flagged, left out only of the metrics that need it, and logged with the action taken.
- **Sources:** a source down or rate-limited gets 3 retries, then its department shows "unavailable" and the run is marked partial. Empty sources, unusually low row counts and partial API pages are flagged.
- **Periods:** bad or reversed custom dates get a 400, ranges outside the data are clamped with a note, and a comparison period with no data means no trend claims.
- **AI:** if Claude is down, overloaded, truncated or replies in plain text, it falls back to Haiku, then to a rule-based summary. Numbers Claude invents are flagged by the grounding check. Instructions hidden in data labels are cleaned out and marked as untrusted.
- **Cost and reruns:** identical inputs reuse cached insights for $0. There's a daily AI budget, a rate limit and duplicate-run blocking. Saving a run is idempotent, so a retry never duplicates rows.
- **Business:** recent deals that haven't closed yet are labelled "early" instead of being read as a decline. Small-team attrition is shown with its count ("1 of 18"). Department exits under 3 are hidden so no one can be identified. The AI only calls a figure good or bad against a target, the previous period or the trend.
- **Access:** personal accounts with roles. Admins see everything and are the only ones who can run a report. Leadership sees everything except individual People records. Each department lead sees only their own department. This is checked on the server for every page and download.

**5. Which Claude model did you use and why?**

I used Claude Sonnet 5.5 at medium effort, with Claude Haiku 5.5 as the automatic fallback. I considered Claude Opus 5.5 and turned it off.

Claude never sees raw rows: n8n has already cleaned the data and calculated every KPI, so the input is only about 2,900 tokens. The hard part is judgement: what matters, what is too small a sample to call a trend, and which concrete action to recommend. Haiku costs about $0.001 a report and is the fastest, and it's good at restating numbers, but it's weaker at prioritising and at knowing when not to raise a risk. Opus costs about twice as much as Sonnet and is slower, and the extra reasoning has little to work with on 3,000 tokens of pre-computed numbers. Sonnet costs a few cents a report [MEASURED: $___ AND ___ SECONDS], gives strong, concrete actions and reliably sticks to the numbers it's given. A vague or wrong action costs leadership far more than the difference in price. Haiku is the fallback because if Sonnet fails, the report still gets AI insights at about 1/20th of the cost, and the run records which model answered.

## 6. One-page documentation

https://github.com/Chisomchima/keel-ops-reporting/blob/main/docs/one-page-documentation.md
