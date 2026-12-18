# Testing evidence: Week 2 AI Operations Reporting System

All periods are anchored to the reference date **30 June 2026**. Offline results come from `node tests/test_harness.js` (100 checks) and `node tests/sql_test.mjs` (32 checks on a real Postgres engine). Both run the exact code embedded in the n8n workflow against the **real** Sales sheet and People Ops API data. Rows marked **LIVE** must be confirmed on the deployed n8n + Supabase + dashboard. Tick them after your live run and add a screenshot.

## Evidence table

| Test case | Expected result | Actual result | Passed? | Notes or fix made |
|---|---|---|---|---|
| **Source retrieval accuracy** | All records from the 3 sources are pulled and match the source | Sales: 148/148 rows. People API: 92/92 (`record_count` = `total_available_records` = 92). Columns auto-detected (`lead_id`, `deal_amount`, `employee_id`, …). Airtable shape (`{id, fields}`) parsed. **LIVE:** every live run read Sales 148, People 92 and Airtable 74 rows | ✅ offline · ✅ live | **Fix:** the People API wraps rows in `{records:[…]}` with metadata. It is now unwrapped, and a partial page (`record_count < total_available_records`) is flagged. **Fix:** columns are matched by alias, so no manual mapping is needed. `dq_summary.column_map` shows what was matched |
| **Selected-period reporting** | Metrics change when the period changes; no empty periods | Leads: Last 30 days = **9**, Last 90 = **25**, YTD = **49**, custom H2 2025 = **49**. Last 30 = 31 May to 30 Jun, last 90 = 1 Apr to 30 Jun, YTD = 1 Jan to 30 Jun 2026. Invalid custom dates rejected with HTTP 400. **LIVE:** dashboard tabs show different figures for Last 30 vs YTD ☐ | ✅ offline · ☐ live | Periods never use today's date. Comparison periods: the equal-length window just before (Last 30/90/custom), or the same months last year (YTD) |
| **Metric calculation validation** | A manual sample matches the source data | All checked figures match an independent recount (see the hand-checked sample below). YTD: revenue won 189,450, win rate 60.0%, spend 14,100, headcount 81, attrition 5.6% | ✅ | **Fix (major):** `marketing_spend` is a *monthly budget repeated on every lead row*. Summing rows gave YTD spend of **117,500**; the correct figure is **14,100** (8.3× lower). Detected automatically and prorated by days for partial months. **Found by testing:** a naive count gave 50 YTD leads, but one row is dated `2026-02-30`, which doesn't exist. The workflow correctly flags it and leaves it out of every period (49) |
| **Claude insight quality** | Insights use only the calculated metrics and include all required fields | Claude receives about 6,000 tokens of KPIs, trend, DQ summary and instructions, with no raw rows (checked: no lead IDs in the request). Output is a strict tool schema with executive summary, risks, actions, DQ warnings and per-department answers. The grounding check passes a faithful answer and flags invented numbers (`987,654`, `91.3%`). **LIVE:** 3 Sonnet runs, grounding score 0.98 (167 numbers checked; only "30" and "90", the period names, unmatched) | ✅ offline · ✅ live | **Fix (critical):** v2 forced `tool_choice: {type:"tool"}`, which **Sonnet 5.5 rejects with a 400**, so every run silently fell back to Haiku. Now uses `auto` + `strict: true` + an explicit instruction, `effort: medium`, and `max_tokens` 16,000 (room for adaptive thinking). A plain-text JSON reply is also accepted |
| **Supabase and dashboard update** | Cleaned data, metrics, insights and DQ notes are saved; the dashboard shows the latest run | `finish_run` stores 148 + 12 + 92 cleaned rows, 17 DQ issues, metrics, trend and insights in one transaction. A retry does not duplicate rows. The stored rows reproduce the metrics (49 leads / 18 won / 189,450). The anon key can read, but cannot write or see settings. **LIVE:** run → dashboard shows the new run within ~30 s ☐ | ✅ offline · ☐ live | **Fix:** v2 did not store cleaned records. Added `clean_sales`, `clean_projects`, `clean_people` (per run, with `in_period` and `dq_flags`), a `latest_run_per_period` view, CSV export, and retention of the last 50 runs |
| **Messy data handling** | Blank dates, missing statuses/amounts, invalid dates and incomplete records are handled without breaking the run | Flagged and handled: `LEAD-MISS-STATUS` (kept as a lead, excluded from won/lost), `LEAD-MISS-AMOUNT` (excluded from revenue and logged as skipped), `LEAD-MISS-SOURCE` (grouped as "(missing source)"), `LEAD-BAD-DATE` 2026-02-30 (out of all periods), `EMP-BAD-STATUS` (blank status; dates used), `EMP-MISS-OFFER` (candidate, no false flag). Synthetic: duplicates, `12k`, `1.200,50`, `31/02/2026`, DD/MM dates, empty rows, prompt injection in labels, a source down (run = partial), both AI models down (rule-based summary) | ✅ | **Fix:** removed noisy flags. a 0 amount on a Closed Lost deal is normal (every one was flagged before), as are future due dates and scheduled starts (11 before). Run status is `partial` when a source is down, and that department shows "unavailable", never misleading zeros |
| **No guessing: unclear values go to a person** | When the data doesn't say something for certain, the report doesn't assume it | Currency unset → amounts shown as plain numbers, AI told never to write a currency, listed for review. `03/04/2026` → left out, both readings (3 Apr or 4 Mar) shown, listed for review; `05/05/2026` read normally; `30/02/2026` rejected, not rolled into March. `₦4,500` and `$3,000` in one column → flagged as mixed currency. Spend layout detected automatically → listed for a person to confirm. 7 automated checks | ✅ | **Fix:** dates like 03/04 used to be read day first by default, and every amount was shown with `$` although no currency was ever given. Both were assumptions; both are now questions on the **Needs your decision** list |
| **Business edge cases** | Numbers that are correct but misleading are labelled, and personal data is protected | Real data: open share is about 38% in every period, so no run is marked early. With June's closed deals set back to open, Last 30 days is marked early ("9 of 9 leads still open, 100% vs 37.5%"). YTD exits are 1 in each of 3 departments, so those show "Under 3" and no rate, on the dashboard and in Claude's input; with 3 exits in Engineering the count and rate show. Attrition card shows "3 of 54 people". Prompt v2.3 checked for the early, privacy and no-target rules | ✅ offline · ☐ live | **Added (v3.1):** `early_results`, `MIN_GROUP` = 3, `TARGETS`, prompt v2.3 |
| **A person answers, and is told** | Open questions reach a person, and their answer is used without anyone editing code | Answers: currency, date order (per source) and spend layout are used by the next run and marked answered with who and when; a bad answer is ignored; accepting records covers exactly those records and reopens if they change. Email: the same open list gives the same digest for every period, answering changes it, nothing open sends nothing, partial runs skip it, a failed email resets so the next run retries; the email escapes text from the data. Database: answers checked against the question, old answers kept, the dashboard's key can read answers but not write them. Dashboard: leadership can't answer, a sales lead can answer Sales questions but not the currency, an admin can answer anything. 16 + 12 + 11 automated checks. **LIVE:** answer one question, run again, see it marked answered ☐ · receive the open-questions email ☐ | ✅ offline · ☐ live | **Fix found while building:** Google Sheets adds a `row_number` to each row, so two identical sheet rows never matched and an exact copy was reported as a conflict needing a decision. Connector fields are now ignored when comparing |
| **Role based access** | Each role sees only what it should, in the page and through the API | `node tests/access_test.mjs`: 51 checks on a running dashboard. Signed out: pages go to `/login`, APIs return 401. Admin sees all 6 views, People records and every export. Leadership sees every view but no Run button (run API 403), People records and export restricted (403), and no People record ids in the issue log. Sales, Delivery and People leads land on their own view, links to other views redirect (307), and exports outside their department return 403. Off-site `next` redirect ignored, tampered or edited cookies rejected, sign out clears the cookie. **LIVE:** sign in as each role on the deployed dashboard ☐ | ✅ offline · ☐ live | **Added (v3.2):** personal accounts with scrypt password hashes, signed 8-hour session cookie, rules in `lib/access.ts` |

## Dashboard checks (Keel, v3)

Run on a production build with demo data (`DEMO_RUNS_FILE`), plus headless Chrome.

| Check | Result |
|---|---|
| All 6 sidebar views and all 21 tabs load (Overview, Sales, Delivery, People, Risks & actions, Data quality, each with its tabs) | ✅ HTTP 200 each, checked 14 Dec 2026 against the live Supabase run |
| Loading feedback with 900 ms simulated latency | ✅ Sidebar click: progress bar and spinner appear at once, old content dims, then the new view replaces it. Period click: the tab switches at once and the period line updates when data arrives |
| Top bar stays fixed while views and periods change, and the custom-dates popover opens | ✅ Bar position unchanged; no console errors |
| No em or en dashes in the rendered text, AI text included | ✅ 0 found |
| CSV export (`/api/export`) | ✅ Returns CSV |
| Missing values | ✅ Shown as `n/a` or "No previous figure", never as 0 |
| Type check (`npx tsc --noEmit`) and production build | ✅ Pass |
| Phone width, running state, empty state | ✅ Reviewed by screenshot |
| **LIVE:** the same clicks on the deployed dashboard after a real run ☐ | |

## Hand-checked sample (Last 30 days: 31 May to 30 Jun 2026)

Find these rows in the Google Sheet and the People API, then compare them with the dashboard.

| Lead | Date | Status | Amount | Source |
|---|---|---|---|---|
| LEAD-1137 | 2026-06-03 | Closed Won | 9,450 | Outbound |
| LEAD-1138 | 2026-06-06 | Closed Lost | 0 | Partner |
| LEAD-1139 | 2026-06-09 | Qualified | 8,900 | Event |
| LEAD-1140 | 2026-06-12 | Closed Won | 11,400 | Inbound |
| LEAD-1141 | 2026-06-15 | Proposal Sent | 11,840 | Referral |
| LEAD-1142 | 2026-06-18 | Closed Lost | 0 | Outbound |
| LEAD-1143 | 2026-06-21 | Closed Won | 13,350 | Partner |
| LEAD-1144 | 2026-06-24 | Qualified | 11,400 | Event |
| LEAD-MISS-SOURCE | 2026-06-29 | Qualified | 7,900 | *(blank)* |

| Metric | Hand calculation | Workflow |
|---|---|---|
| Total leads | 9 rows | 9 |
| Revenue won | 9,450 + 11,400 + 13,350 | 34,200 |
| Win rate | 3 won ÷ (3 won + 2 lost) | 60.0% |
| Pipeline value | 8,900 + 11,840 + 11,400 + 7,900 | 40,040 |
| Marketing spend | May budget 2,100 × 1/31 days + June budget 2,800 | 2,867.74 |
| Cost per lead | 2,867.74 ÷ 9 | $318.64 |
| New hires | EMP-3082, 3083, 3084, 3085, EMP-BAD-STATUS | 5 |
| Time to hire | (27 + 29 + 31 + 33 + 27) ÷ 5 days | 29.4 days |
| Exits | EMP-3056 (exit 10 Jun) | 1 |
| Attrition | 1 exit ÷ 77 employed on 31 May | 1.3% |

## Re-running the evidence

```bash
node tests/test_harness.js                          # 100 checks, real Sales + People data
npm i @electric-sql/pglite && node tests/sql_test.mjs   # 32 checks: schema + RPCs on Postgres
```

Project Delivery figures in the offline tests use a **synthetic** Airtable fixture (`tests/fixtures/projects_airtable.SYNTHETIC.json`), because the shared view can't be downloaded automatically. After the first live run, export the Airtable node's output into that file to repeat the checks on real records.
