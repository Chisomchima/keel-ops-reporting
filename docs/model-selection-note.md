# Model-selection note

**Choice: Claude Sonnet 5.5 (`claude-sonnet-5-5`) as the primary model, at `effort: medium`. Claude Haiku 5.5 (`claude-haiku-5-5`) as the automatic fallback.** Claude Opus 5.5 was considered and is turned off in the database allowlist.

## The task decides the model

Claude does not read raw rows here. n8n has already cleaned three sources and calculated every KPI. Claude receives about **2,900 input tokens** of metrics, comparison metrics, a monthly trend and a data-quality summary. It returns one structured tool call: a summary, risks, actions, DQ warnings and per-department answers. The hard part is judgement: deciding what matters, calling small samples low-confidence, and not overclaiming trends. There's no long-horizon reasoning, coding or large-document work.

## How I weighed it

| | Haiku 5.5 | **Sonnet 5.5 (chosen)** | Opus 5.5 |
|---|---|---|---|
| Price (input / output per 1M tokens) | $0.10 / $0.50 | $2.00 / $10.00 | $4.00 / $20.00 |
| Estimated cost per report* | ≈ $0.001 | ≈ $0.02 to $0.04 | ≈ $0.05 to $0.08 |
| Quality on this task | Good at restating numbers; weaker at prioritising and at spotting what *doesn't* need a risk | Strong judgement and well-written concrete actions; follows "use only these numbers" reliably | Highest, but the extra reasoning has little to work on with ~3K tokens of pre-computed KPIs |
| Latency | Fastest | Fast enough. The dashboard gets a 202 straight away, and the report appears in under a minute | Slowest |
| Role | Fallback, and the budget mode | Primary | Rejected: cost and latency without a matching gain |

\*Estimate: ~2,900 input tokens plus 1,000 to 3,000 output tokens (tool call plus adaptive thinking at medium effort). **Replace these with measured figures.** Every run stores `model`, `input_tokens`, `output_tokens`, `cost_usd` and `latency_ms`:

```sql
select model, count(*) runs, round(avg(input_tokens)) in_tok, round(avg(output_tokens)) out_tok,
       round(avg(cost_usd)::numeric, 4) avg_usd, round(avg(latency_ms)/1000.0, 1) avg_s
from report_runs where insights_source like 'claude%' group by 1;
```

| Measured (fill in after 3 runs each) | Haiku 5.5 | Sonnet 5.5 |
|---|---|---|
| Avg input / output tokens | ___ / ___ | ___ / ___ |
| Avg cost per report | $___ | $___ |
| Avg run time | ___ s | ___ s |
| Grounding score (share of quoted numbers that match) | ___ | ___ |
| My quality verdict (same period, side by side) | ___ | ___ |

## Why Sonnet and not the cheapest model

Even at the high estimate, a report costs a few cents. Leadership acts on the recommended actions, so a vague or wrong action costs far more than the price difference. Quality is worth paying for here; Opus-level capability is not. Running **Sonnet at medium effort** rather than Opus, or Sonnet at high effort, gets most of the quality for less money and time. The design also keeps cost under control without lowering the model: identical inputs reuse cached insights for $0, a daily budget switches to rule-based insights when reached, and a pre-flight check blocks oversized prompts.

## Why Haiku as the fallback

If Sonnet errors or is overloaded, the report still gets AI insights from a different model at about 1/20th of the cost, and the run records which model answered. If both fail, a rule-based summary is shown, so the dashboard never comes back empty.

## Prompt version

Runs record `prompt_version`. **v2.3** (current) adds four business rules: describe win rate as early when `early_results` is set, give counts with small-sample rates, never guess hidden exit counts or why people left, and judge a figure only against a target, the comparison period or the trend. The input gains `targets` (null unless set) and two Sales fields, a few dozen tokens. **v2.2** added one writing rule: short, plain sentences for busy executives, and no em or en dashes. It doesn't change the input, the tool schema or the model settings, so cost and token figures from v2.1 runs still compare. Note that the insight cache keys on the prompt version, so the first v2.2 run for each period calls Claude again.

## One thing I learned

Sonnet 5.5 rejects forced tool use (`tool_choice: {type: "tool"}`) with a 400. My first version forced the tool, so every "Sonnet" run had actually been answered by the Haiku fallback. The cost and model figures would have been wrong in this note. The workflow now uses `tool_choice: auto` with a strict tool schema, and the dashboard shows which model actually answered each run.
