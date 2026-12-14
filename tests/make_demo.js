// Builds a local preview file for the dashboard's DEMO MODE from the real Sales + People data
// (synthetic Projects). The AI text is a FAKE placeholder: it is not Claude output.
//   node tests/make_demo.js /path/demo.json  →  DEMO_RUNS_FILE=/path/demo.json npm run dev
const fs = require('fs');
const { runPipeline, realSources } = require('./pipeline');
const out = process.argv[2] || 'demo-runs.json';
const runs = ['ytd', 'last_90', 'last_30'].map((period, i) => {
  const { vr, p } = runPipeline({ request: { headers: {}, body: { period, model: 'claude-sonnet-5-5' } }, ...realSources() });
  p.insights.executive_summary = '[DEMO — placeholder text, not real Claude output] ' + p.insights.executive_summary;
  return { id: `00000000-0000-4000-8000-00000000000${i + 1}`, created_at: new Date(Date.now() - i * 60000).toISOString(),
    period_key: vr.period_key, period_label: vr.period_label, period_start: vr.period_start, period_end: vr.period_end,
    reference_date: vr.reference_date, previous_start: vr.previous_start, previous_end: vr.previous_end, requested_model: vr.model,
    ...p, dq: p.dq_issues, clean: p.clean_records };
});
fs.writeFileSync(out, JSON.stringify({ runs }));
console.log('wrote', out, runs.map(r => r.period_label).join(' | '));
