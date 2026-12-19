# Week 2 submission: Keel, AI Operations Reporting System

## 1. Workflow artifact

- Main workflow: https://github.com/Chisomchima/keel-ops-reporting/blob/main/week2-ops-reporting-v2.n8n.json
- Error workflow: https://github.com/Chisomchima/keel-ops-reporting/blob/main/week2-error-handler.n8n.json
- Everything else (the Code node scripts, Supabase schema, tests and dashboard) is in the repo: https://github.com/Chisomchima/keel-ops-reporting

## 2. Dashboard

https://keel-ops-reporting.vercel.app

You'll need to sign in. I've sent the logins on Discord rather than putting them here, since the repo is public.

Everyone gets their own login, and what you see depends on your role. I set it up this way because a report like this mixes data that shouldn't all go to everyone. A sales lead doesn't need to see who left the company, and running a report costs money, so not everyone should be able to start one.

| Role | What they see | Can run a report? |
|---|---|---|
| admin | Everything, including every department's records. Can answer any "Needs your decision" question | Yes |
| leadership | The whole report, but not individual People records (who left and when) | No |
| sales | Only the Sales page and its records, and can answer Sales questions | No |
| delivery | Only the Project Delivery page and its records, and can answer Delivery questions | No |
| people | Only the People Ops page and its records, and can answer People questions | No |

The roles aren't just a hidden menu. The server checks your role on every page and every download, so typing another page's address or calling the API directly doesn't get you anything you're not allowed to see. Passwords are stored as hashes, five wrong tries lock that username for 15 minutes, and you're signed out after 8 hours.

## 3. Testing evidence

Every period counts back from 30 June 2026. Besides testing live, I wrote tests I can rerun any time: 100 checks on the real Sales and People data, 32 on the database and 51 on sign-in and roles. The full write-up is here: https://github.com/Chisomchima/keel-ops-reporting/blob/main/docs/testing-evidence.md

| Test case | Expected result | Actual result | Passed? | Notes or fix made |
| --- | --- | --- | --- | --- |
| Source retrieval accuracy | Every record from all three sources comes through and matches the source | Sales 148 of 148 rows, Airtable 74, People API 92 of 92 | Yes | The People API puts its rows inside a `records` field, which my first version didn't expect. I unwrap it now, and flag it if a page comes back incomplete. I also match columns by a few possible names, so a renamed header won't break things |
| Selected-period reporting | The numbers change when the period changes, and no period comes back empty | Leads: 9 in the last 30 days, 25 in the last 90, 49 year to date. A custom range with bad dates gets a clear error | Yes | Everything counts back from 30 June 2026, not today, because the data stops in June 2026. Each period is compared with the one just before it, and year to date is compared with the same months last year |
| Metric calculation validation | A sample I check by hand matches the source data | Everything I checked matched my own recount. Year to date: revenue won 189,450, win rate 60%, marketing spend 14,100, headcount 81, attrition 5.6% | Yes, after a fix | My first version said marketing spend was 117,500 year to date, more than 8 times too high. The sheet repeats the monthly budget on every lead row, and I was adding up every row. Now I count each month once, which gives 14,100. I also found a lead dated 30 February 2026, which doesn't exist. It's flagged and left out |
| Claude insight quality | The insights only use the numbers I calculated, and every required field is filled in | Claude gets a short summary (about 6,000 tokens, mostly instructions), never the raw rows. I check every number it quotes against the data. Across 3 live runs that was 167 numbers, and the only ones not in the data were "30" and "90" from "last 30 days" and "last 90 days" | Yes, after a fix | For a while every report I thought came from Sonnet had actually been written by Haiku. Sonnet 5.5 rejected the way I was asking for the answer, and my fallback hid the error. I fixed the request, and the dashboard now shows which model wrote each report |
| Supabase and dashboard update | The cleaned rows, metrics, insights and data problems are saved, and the dashboard shows the latest run | Each run saves 148 + 74 + 92 cleaned rows, 11 or 12 data problems, the metrics and the insights in one go. The new report shows up in 20 to 25 seconds. Opening the same report again takes about 2 seconds and costs nothing. Running it twice doesn't create duplicate rows | Yes | At first I wasn't saving the cleaned rows at all, just the totals. Now each source has its own table, so you can trace any number back to the rows behind it and download them as a CSV |
| Messy data handling | Bad dates, missing statuses, missing amounts and incomplete records don't break the run | Each problem is flagged along with what was done about it. A missing status stays in the lead count but out of won and lost. A missing amount stays out of revenue. The 30 February date is left out. I also tried duplicates, amounts like `12k` and `1.200,50`, day-first dates, a source going down and both AI models failing. The run finished every time | Yes, after a fix | My first rules flagged over 60 problems, and most weren't real: a 0 amount on a lost deal, a due date in the future, a start date that's scheduled. After cleaning that up there are 17 real ones. If a source is down, that department shows "unavailable", never zeros |

## 4. Video walkthrough

https://www.loom.com/share/1879519e14d14aacb22c07a0679266e1

## 5. Reflection sheet

**1. In a business setting, what clarifying questions would you ask when assigned this project?**

First, who's actually going to read this, and what decision are they making with it? That changes what goes at the top.

Then I'd want each number defined properly. Is revenue the deal value when it's won, or the money that actually came in? Is win rate out of all leads, or only the deals that have closed? It sounds picky, but these change the answer.

I'd also ask what each column means before building anything. I learned this the hard way: `marketing_spend` turned out to be a monthly budget copied onto every row, and I only found out after my totals came out wrong.

A few more I'd ask:
- What currency are the amounts in, and are dates written day first or month first? Nobody told me either, so the report asks instead of guessing.
- Are there targets? Without one, nobody can honestly say a 60% win rate is good or bad.
- Who's allowed to see what? The People data has who left and when, so that matters.
- If one source is down, should the report still go out with that part missing, or wait?
- Who do I talk to about access to each source? Getting into the Airtable view took me far too long.

**2. What was the most significant challenge you faced while building this automation, and what was its root cause?**

The hard part wasn't things crashing. It was things that looked fine but were wrong.

Marketing spend came out more than 8 times too high because I added up a column that repeats the same monthly budget on every row. And for a while every report I thought Sonnet had written was really from Haiku. Sonnet was rejecting my request, my fallback caught the error, and the run still showed as a success, so I didn't notice.

Both had the same root cause. I trusted my assumptions about the data and the API instead of checking them against real output, and my error handling made problems quiet when they should have been loud. Now I test against the real data, every run records which model wrote it, and every flagged row says why it was flagged.

**3. If you were to start this project again with your current knowledge, what is the one thing you would do differently to make the solution more robust or efficient?**

I'd spend the first day just looking at the real data and agreeing what each number means, and I'd get one full run working end to end before building anything clever.

Checking how many different spend values each month has would have caught the spend mistake in minutes. A real run on day one would have shown me the Sonnet error and the Airtable access problem straight away. Instead I found all three late, and I tested the Airtable side on made-up records for most of the week.

**4. What edge cases did you account for, and how did you account for them?**

The main rule I followed was: if I'm not sure, don't guess, ask a person. The report never assumes a currency, so amounts show as plain numbers. A date like 03/04/2026 could be March or April, so it's left out. Anything like that goes in a "Needs your decision" list on the dashboard, with what the report did for now and the question someone needs to answer. An admin can answer it right there and the next report uses the answer. n8n also emails the list, but only when it changes, so it doesn't become spam.

Other things I handled:
- **Messy data.** Blank dates, impossible dates like 30 February, `N/A`, amounts written as `$12,000`, `12k` or `1.200,50`, missing statuses, duplicate IDs, and a status that doesn't match the dates. Each one is either read correctly or flagged, and it's only left out of the numbers it would break.
- **A source going down.** Three tries, then that department shows "unavailable" and the run is marked partial. I never show zeros, because "0 late projects" looks like good news.
- **Bad periods.** Wrong or reversed dates get a clear error. A range that runs past the data is trimmed, with a note saying so.
- **The AI failing.** If Sonnet fails it tries Haiku, and if that fails too there's a simpler summary written by fixed rules. Any number the AI makes up is listed on the dashboard.
- **Cost and double clicks.** Running the same report twice reuses the saved analysis for free. There's a $1 a day AI limit and a cap on runs per hour, and a second click while a report is running doesn't start another one.
- **Business context.** If lots of recent deals are still open, the win rate is marked as early instead of being called a drop. Attrition is shown as a count ("3 of 54 people") because one person leaving a small team swings the percentage a lot. A department with only 1 or 2 leavers shows "Under 3", so nobody can work out who left.
- **Who sees what.** Everyone has their own login. Sales only sees Sales, and the same goes for Delivery and People. Leadership sees everything except individual People records, and only admins can run a report, since that's the part that costs money.

**5. Which Claude model did you use and why?**

I used Claude Sonnet 5.5, with Haiku 5.5 as a backup if Sonnet fails. I also looked at Opus 5.5 and decided against it.

Claude never sees the raw data. n8n has already cleaned it and worked out every number, so Claude only gets a short summary of about 6,000 tokens. Its job is judgement: which numbers matter, when a sample is too small to call a trend, and what someone should actually do next.

- **Haiku** would cost about $0.002 a report and it's the fastest. It's good at repeating numbers back, but I'd expect weaker advice from it on what to prioritise and when not to raise a risk.
- **Opus** costs about twice as much as Sonnet and is slower, and there isn't much for its extra reasoning to do on a short summary like this.
- **Sonnet** costs about $0.03 a report and takes 20 to 25 seconds, based on 3 live runs. Its suggested actions are specific and it sticks to the numbers it's given.

A vague or wrong recommendation costs a business much more than three cents, so Sonnet was worth it. Haiku is the backup because if Sonnet is down, the report still gets an AI summary for much less, and the report says which model wrote it.

## 6. One-page documentation

https://github.com/Chisomchima/keel-ops-reporting/blob/main/docs/keel-one-page-documentation.pdf
