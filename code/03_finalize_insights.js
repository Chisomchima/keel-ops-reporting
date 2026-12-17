// =====================================================================
// n8n Code node: "Finalize Insights"   (Run Once for All Items)
// Reached from 3 paths: Claude (primary) success, Claude (fallback) success/
// error, or "Route AI" false (cache hit / AI not allowed).
// Decides where insights come from (claude | claude_fallback_model | cache |
// rule_based), validates them, checks numbers against the metrics,
// computes cost, and builds the finish_run payload.
// =====================================================================

const b   = $('Build Report').first().json;
const ctx = $('Validate Request').first().json;
const run = $('Start Run').first().json;
const input = $input.first().json || {};
const ran = name => { try { $(name).first(); return true; } catch { return false; } };

const pricing = run.pricing || {};
const LIMIT = 1500;
const txt = (v, max = LIMIT) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
const pct = v => v == null ? 'n/a' : (v * 100).toFixed(1) + '%';
const num = v => v == null ? 'n/a' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

// ---------- 1. Validate / normalise Claude tool output ----------
function validateInsights(raw) {
  const errs = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errs: ['no tool input'] };
  const pick = (v, allowed, dflt) => (allowed.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : dflt);
  const DEPTS = ['Sales', 'Project Delivery', 'People Ops', 'Cross-functional', 'Data Quality'];
  const out = {
    executive_summary: txt(raw.executive_summary, 2500),
    risks_and_anomalies: (Array.isArray(raw.risks_and_anomalies) ? raw.risks_and_anomalies : []).slice(0, 8).map(r => ({
      title: txt(r?.title, 200), department: DEPTS.includes(r?.department) ? r.department : 'Cross-functional',
      severity: pick(r?.severity, ['high', 'medium', 'low'], 'medium'), evidence: txt(r?.evidence, 600) })).filter(r => r.title),
    recommended_actions: (Array.isArray(raw.recommended_actions) ? raw.recommended_actions : []).slice(0, 8).map(a => ({
      action: txt(a?.action, 300), owner: txt(a?.owner, 100) || 'Operations lead',
      priority: pick(a?.priority, ['now', 'next', 'later'], 'next'), rationale: txt(a?.rationale, 600) })).filter(a => a.action),
    data_quality_warnings: (Array.isArray(raw.data_quality_warnings) ? raw.data_quality_warnings : []).slice(0, 8).map(w => txt(w, 400)).filter(Boolean),
    department_insights: {
      sales: txt(raw.department_insights?.sales), delivery: txt(raw.department_insights?.delivery), people: txt(raw.department_insights?.people) },
  };
  if (!out.executive_summary) errs.push('missing executive_summary');
  if (!Array.isArray(raw.risks_and_anomalies)) errs.push('risks_and_anomalies not a list');
  if (!Array.isArray(raw.recommended_actions)) errs.push('recommended_actions not a list');
  return { ok: errs.length === 0, errs, insights: out };
}

// ---------- 2. Grounding check: are Claude's numbers in our data? ----------
function groundingCheck(ins) {
  const known = [];
  const walk = v => { if (typeof v === 'number' && isFinite(v)) known.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(b.metrics); walk(b.previous_metrics); walk(b.dq_summary); walk(b.trend);
  // derived values Claude may legitimately state: percentages, changes, % changes
  const cur = b.metrics, prev = b.previous_metrics;
  const flat = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => typeof v === 'number' ? [[p + k, v]] : (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, p + k + '.') : []));
  const prevMap = Object.fromEntries(flat(prev));
  for (const [k, v] of flat(cur)) {
    const pv = prevMap[k];
    if (pv != null) { known.push(v - pv, pv - v); if (pv) known.push((v - pv) / pv * 100, (pv - v) / pv * 100); }
  }
  const knownAll = known.flatMap(v => [v, v * 100]);
  const text = [ins.executive_summary, ...ins.risks_and_anomalies.map(r => r.evidence + ' ' + r.title),
    ins.department_insights.sales, ins.department_insights.delivery, ins.department_insights.people].join(' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi, ' ')
    .replace(/\b(19|20)\d{2}\b/g, ' ');
  const found = [...text.matchAll(/-?\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g)].map(m => m[0]);
  const checked = [], unverified = [];
  for (const s of found) {
    const n = Number(s.replace(/[$,%]/g, ''));
    if (!isFinite(n) || (Math.abs(n) <= 10 && Number.isInteger(n) && !s.includes('%') && !s.includes('$'))) continue; // skip small counts like "3 projects" unless matched
    const tol = Math.max(0.15, Math.abs(n) * 0.006);   // allow rounding ("23.5%" vs 0.2347)
    const ok = knownAll.some(k => Math.abs(Math.abs(k) - Math.abs(n)) <= tol);
    checked.push(s); if (!ok) unverified.push(s);
  }
  return { numbers_checked: checked.length, unverified: [...new Set(unverified)].slice(0, 15),
           score: checked.length ? Math.round((1 - unverified.length / checked.length) * 100) / 100 : null };
}

// ---------- 3. Rule-based fallback (no AI) ----------
function ruleBased(reason) {
  const m = b.metrics, p = b.previous_metrics || {}, s = m.sales, d = m.delivery, pe = m.people;
  const risks = [], actions = [];
  const health = b.source_health || {};
  for (const [k, h] of Object.entries(health)) if (h.status !== 'ok')
    risks.push({ title: `${k} data ${h.status}`, department: 'Data Quality', severity: 'high', evidence: h.detail || h.status });

  if (s) {
    if (s.win_rate != null && p.sales?.win_rate != null && s.win_rate < p.sales.win_rate * 0.95)
      risks.push({ title: 'Win rate declined', department: 'Sales', severity: 'medium', evidence: `${pct(s.win_rate)} vs ${pct(p.sales.win_rate)} in the comparison period` });
    if (s.marketing_spend && s.revenue_won != null && s.revenue_won < s.marketing_spend)
      risks.push({ title: 'Revenue won is below marketing spend', department: 'Sales', severity: 'high', evidence: `Revenue won ${num(s.revenue_won)} vs spend ${num(s.marketing_spend)}` });
  }
  if (d) {
    if (d.blocked_projects > 0)
      risks.push({ title: 'Blocked projects', department: 'Project Delivery', severity: d.active_projects && d.blocked_projects / d.active_projects >= 0.25 ? 'high' : 'medium',
        evidence: `${d.blocked_projects} of ${d.active_projects} active projects are blocked` });
    if (d.on_time_completion_rate != null && d.on_time_completion_rate < 0.8)
      risks.push({ title: 'Projects finishing late', department: 'Project Delivery', severity: 'medium', evidence: `On-time rate ${pct(d.on_time_completion_rate)}, average delay ${num(d.average_delay_days)} days` });
    if (d.over_budget_projects > 0)
      risks.push({ title: 'Projects over budget', department: 'Project Delivery', severity: 'medium', evidence: `${d.over_budget_projects} completed project(s) over budget; total variance ${num(d.budget_variance)}` });
    const owners = d.active_load_by_owner || [];
    const avgLoad = owners.length ? owners.reduce((a, o) => a + o.active, 0) / owners.length : 0;
    if (owners[0] && owners[0].active >= 3 && owners[0].active >= 2 * avgLoad)
      risks.push({ title: `Possible overload: ${owners[0].owner}`, department: 'Project Delivery', severity: 'medium', evidence: `${owners[0].active} active projects vs average ${avgLoad.toFixed(1)}` });
  }
  if (pe) {
    if (pe.attrition_rate != null && pe.attrition_rate > 0.1)
      risks.push({ title: 'High attrition', department: 'People Ops', severity: 'high', evidence: `Attrition ${pct(pe.attrition_rate)} (${pe.exits} exits)` });
    const topExit = [...(pe.headcount_by_department || [])].sort((a, c) => (c.exits ?? 0) - (a.exits ?? 0))[0];
    if (topExit && topExit.exits != null && pe.exits >= 2 && topExit.exits / pe.exits >= 0.5)
      risks.push({ title: `Exits concentrated in ${topExit.department}`, department: 'People Ops', severity: 'medium', evidence: `${topExit.exits} of ${pe.exits} exits` });
    if (pe.exits > pe.new_hires)
      risks.push({ title: 'Headcount shrinking', department: 'People Ops', severity: 'low', evidence: `${pe.exits} exits vs ${pe.new_hires} new hires` });
  }

  const ACTION = {
    'Sales': { action: 'Review lead-source mix and pause the lowest-return channels', owner: 'Head of Sales' },
    'Project Delivery': { action: 'Hold a delivery review on blocked and late projects and assign unblock owners', owner: 'Delivery lead' },
    'People Ops': { action: 'Run exit-interview review and check hiring plan against demand', owner: 'People Ops lead' },
    'Data Quality': { action: 'Fix the flagged source records and re-run the report', owner: 'Data owner for each source' },
  };
  const seen = new Set();
  for (const r of risks) if (!seen.has(r.department) && ACTION[r.department]) {
    seen.add(r.department); actions.push({ ...ACTION[r.department], priority: r.severity === 'high' ? 'now' : 'next', rationale: r.title + ': ' + r.evidence });
  }

  const dqTop = Object.entries(b.dq_summary.by_type || {}).sort((a, c) => c[1] - a[1]).slice(0, 5).map(([t, n]) => `${n} × ${t.replace(/_/g, ' ')}`);
  return {
    executive_summary: `Automated summary (AI analysis unavailable: ${reason}). ` +
      (s ? `Sales: ${s.total_leads} leads, ${s.closed_won_deals} won, win rate ${pct(s.win_rate)}, revenue won ${num(s.revenue_won)}. ` : 'Sales: data unavailable. ') +
      (d ? `Delivery: ${d.active_projects} active (${d.blocked_projects} blocked), ${d.completed_projects} completed, on-time ${pct(d.on_time_completion_rate)}. ` : 'Delivery: data unavailable. ') +
      (pe ? `People: ${pe.new_hires} hires, ${pe.exits} exits, headcount ${pe.active_headcount}. ` : 'People: data unavailable. ') +
      (risks.length ? `${risks.length} rule-based flag(s) raised below.` : 'No rule-based flags raised.'),
    risks_and_anomalies: risks.slice(0, 8),
    recommended_actions: actions,
    data_quality_warnings: dqTop.length ? [`${b.dq_summary.total_issues} data quality issue(s): ${dqTop.join(', ')}`] : [],
    department_insights: { sales: '', delivery: '', people: '' },
  };
}

// ---------- 4. Decide the source of insights ----------
let insights = null, insights_source = null, ai_error = null, model = null;
let input_tokens = null, output_tokens = null, cost_usd = 0, grounding = null;
let cache = {};
if (ran('Lookup Cache')) { const c = $('Lookup Cache').first().json; if (c && !c.error) cache = c; }

const isMessage = input && input.type === 'message' && Array.isArray(input.content);

if (isMessage) {
  model = input.model || b.model;
  input_tokens = input.usage?.input_tokens ?? null;
  output_tokens = input.usage?.output_tokens ?? null;
  const price = pricing[model] || pricing[b.model] || pricing[b.fallback_model];
  if (price && input_tokens != null) cost_usd = (input_tokens * price.in + (output_tokens || 0) * price.out) / 1e6;
  const viaFallback = ran('Claude (fallback)') && model !== b.model;

  const tool = input.content.find(c => c.type === 'tool_use' && c.name === 'submit_report_insights');
  // tool_choice is "auto" (forced tool use is rejected by current Sonnet), so if Claude answered in text, try to read JSON from it
  let payload = tool ? tool.input : null;
  if (!payload) {
    const text = input.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { payload = JSON.parse(m[0]); } catch { payload = null; } }
  }
  if (input.stop_reason === 'max_tokens') ai_error = 'Claude output was truncated (max_tokens)';
  else if (input.stop_reason === 'refusal') ai_error = 'Claude declined the request (refusal)';
  else if (!payload) ai_error = 'Claude returned no tool_use block or JSON';
  else {
    const v = validateInsights(payload);
    if (v.ok) { insights = v.insights; insights_source = viaFallback ? 'claude_fallback_model' : 'claude'; }
    else ai_error = 'Claude output failed validation: ' + v.errs.join('; ');
  }
  if (viaFallback) ai_error = [ai_error, `Primary model ${b.model} failed; used ${model}`].filter(Boolean).join(' | ');
} else if (b.ai_allowed && b.cache_enabled && cache.hit && cache.insights) {
  const v = validateInsights(cache.insights);
  if (v.ok) { insights = v.insights; insights_source = 'cache'; model = cache.model; grounding = cache.grounding || null; }
  else ai_error = 'Cached insights invalid: ' + v.errs.join('; ');
} else if (!b.ai_allowed) {
  ai_error = b.ai_block_reason || 'AI not allowed for this run';
} else {
  // Reached via the fallback node's error output → both models failed
  const e = input.error;
  ai_error = 'Both Claude models failed: ' + (typeof e === 'string' ? e : e?.message || JSON.stringify(e || input).slice(0, 300));
}

if (!insights) { insights = ruleBased(ai_error || 'unknown reason'); insights_source = 'rule_based'; }
if (insights_source === 'claude' || insights_source === 'claude_fallback_model') grounding = groundingCheck(insights);

const status_detail = [b.status_detail, insights_source === 'rule_based' ? 'AI insights unavailable; rule-based summary shown' : null]
  .filter(Boolean).join('. ') || null;

return [{ json: { p: {
  run_id: b.run_id,
  status: b.status,
  status_detail,
  metrics: b.metrics, previous_metrics: b.previous_metrics, trend: b.trend, comparison_note: b.comparison_note,
  clean_records: b.clean_records,
  dq_summary: b.dq_summary, dq_issues: b.dq_issues, source_health: b.source_health,
  insights, insights_source, ai_error, grounding,
  model, input_hash: insights_source === 'rule_based' ? null : b.input_hash,
  input_tokens, output_tokens,
  cost_usd: Math.round(cost_usd * 1e6) / 1e6,
  latency_ms: Date.now() - ctx.started_at,
} } }];
