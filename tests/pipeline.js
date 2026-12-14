// Runs the three n8n Code nodes outside n8n, exactly as embedded in the workflow.
// Simulates $(), $input and $execution the way n8n provides them.
const fs = require('fs');
const path = require('path');

const CODE = path.join(__dirname, '..', 'code');
const load = f => fs.readFileSync(path.join(CODE, f), 'utf8');

function runNode(code, nodes, input, execId = 'test-exec') {
  const $ = name => {
    if (!(name in nodes)) throw new Error('Referenced node is unexecuted: ' + name);
    return { all: () => nodes[name], first: () => nodes[name][0] };
  };
  const $input = { first: () => ({ json: input }), all: () => [{ json: input }] };
  return new Function('$', '$input', '$execution', code)($, $input, { id: execId })[0].json;
}

// ---------- fixtures ----------
const FIX = path.join(__dirname, 'fixtures');
function parseCsv(text) {            // the sheet has no quoted fields; values stay strings like the Sheets node returns
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const cols = head.split(',');
  return lines.map((l, i) => Object.fromEntries([['row_number', i + 2], ...cols.map((c, j) => [c, l.split(',')[j] ?? ''])]));
}
const realSales = () => parseCsv(fs.readFileSync(path.join(FIX, 'sales_sheet.csv'), 'utf8'));
const realPeopleEnvelope = () => JSON.parse(fs.readFileSync(path.join(FIX, 'people_api.json'), 'utf8'));
const syntheticProjects = () => JSON.parse(fs.readFileSync(path.join(FIX, 'projects_airtable.SYNTHETIC.json'), 'utf8')).records;

const PRICING = { 'claude-sonnet-5-5': { in: 2, out: 10 }, 'claude-haiku-5-5': { in: 0.1, out: 0.5 } };

// ---------- one full pipeline run ----------
// opts: { request, sales, projects, people, start, cache, claude }
//   sales/projects/people: arrays of n8n items ({json}) or an error item
//   claude: (buildReport) => Claude response json (primary) | { primaryError, fallback }
function runPipeline(opts) {
  const vr = runNode(load('01_validate_request.js'), {}, opts.request);
  if (!vr.valid) return { vr };
  const start = { action: 'start', run_id: '00000000-0000-4000-8000-000000000001', ai_allowed: true, ai_block_reason: null,
                  cache_enabled: true, pricing: PRICING, ...(opts.start || {}) };
  const nodes = { 'Validate Request': [{ json: vr }], 'Start Run': [{ json: start }],
    'Sales (Google Sheets)': opts.sales, 'Projects (Airtable)': opts.projects, 'People (API)': opts.people };
  const br = runNode(load('02_build_report.js'), nodes, {});
  nodes['Build Report'] = [{ json: br }];
  nodes['Lookup Cache'] = [{ json: opts.cache || { hit: false } }];

  let input;
  const routeToAi = br.ai_allowed && !(br.cache_enabled && (opts.cache || {}).hit === true);
  if (!routeToAi) input = nodes['Lookup Cache'][0].json;
  else {
    const c = opts.claude ? opts.claude(br) : fakeClaude(br);
    if (c.primaryError) { nodes['Claude (fallback)'] = [{ json: c.fallback }]; input = c.fallback; }
    else input = c;
  }
  const fin = runNode(load('03_finalize_insights.js'), nodes, input);
  return { vr, br, p: fin.p };
}

// A well-behaved fake Claude that only quotes numbers it was given
function fakeClaude(br, model) {
  const s = br.metrics.sales, d = br.metrics.delivery, pe = br.metrics.people;
  const pct = v => v == null ? 'n/a' : (v * 100).toFixed(1) + '%';
  return {
    type: 'message', model: model || br.model, stop_reason: 'tool_use', usage: { input_tokens: br.est_input_tokens, output_tokens: 900 },
    content: [{ type: 'thinking', thinking: '' }, { type: 'tool_use', name: 'submit_report_insights', input: {
      executive_summary: s ? `Win rate was ${pct(s.win_rate)} on ${s.total_leads} leads.` : 'Sales unavailable.',
      risks_and_anomalies: d && d.blocked_projects ? [{ title: 'Blocked projects', department: 'Project Delivery', severity: 'high', evidence: `${d.blocked_projects} of ${d.active_projects} active projects blocked` }] : [],
      recommended_actions: [], data_quality_warnings: [`${br.dq_summary.total_issues} issues logged`],
      department_insights: { sales: 's', delivery: 'd', people: pe ? `${pe.new_hires} hires` : 'n/a' } } }],
  };
}

const items = arr => arr.map(json => ({ json }));
const realSources = () => ({
  sales: items(realSales()),
  projects: syntheticProjects().map(r => ({ json: r })),
  people: [{ json: realPeopleEnvelope() }],
});

module.exports = { runNode, runPipeline, fakeClaude, items, realSources, realSales, realPeopleEnvelope, syntheticProjects, load };
