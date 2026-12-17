// =====================================================================
// n8n Code node: "Validate Request"   (Run Once for All Items)
// The workflow has ONE trigger: the Webhook (POST JSON body, Header Auth).
// Anything else is rejected. Validates everything, computes
// the reporting + comparison periods, and never trusts caller input.
// =====================================================================

const REF_DATE       = '2026-06-30';         // brief's reference date: never "today"
const DATA_START     = '2025-01-01';         // sources cover Jan 2025 to Jun 2026
const DEFAULT_MODEL  = 'claude-sonnet-5-5';
const ALLOWED_MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];   // DB allowlist is checked again in start_run
const PROMPT_VERSION = 'v2.3';
const CODE_VERSION   = '2.1.0';
const MAX_CUSTOM_DAYS = 731;

const raw = $input.first().json || {};
if (!raw.headers) {                                       // webhook items always carry headers
  return [{ json: { valid: false, errors: ['This workflow only runs from its webhook (dashboard Run report button or POST /webhook/ops-report)'], request_source: 'unknown' } }];
}
const src = { ...(raw.query || {}), ...(raw.body && typeof raw.body === 'object' ? raw.body : {}) };
const request_source = String(raw.headers['x-report-client'] || '').toLowerCase() === 'dashboard' ? 'dashboard' : 'api';

const errors = [];
const str = (v, max = 40) => (v == null ? '' : String(v)).trim().slice(0, max);
const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

const period_key = str(src.period || 'last_30').toLowerCase();
const model = str(src.model || DEFAULT_MODEL, 60);
const force = src.force === true || src.force === 'true';

if (!ALLOWED_MODELS.includes(model)) errors.push(`model must be one of: ${ALLOWED_MODELS.join(', ')}`);

let start, end = REF_DATE;
switch (period_key) {
  case 'last_30': start = addDays(REF_DATE, -30); break;   // 31 May 2026
  case 'last_90': start = addDays(REF_DATE, -90); break;   // 1 Apr 2026
  case 'ytd':     start = REF_DATE.slice(0, 4) + '-01-01'; break;
  case 'custom': {
    start = str(src.start, 10); end = str(src.end, 10);
    if (!isISO(start) || !isISO(end)) errors.push('custom period needs start and end as YYYY-MM-DD');
    else if (start > end) errors.push('start must be on or before end');
    else if (daysBetween(start, end) + 1 > MAX_CUSTOM_DAYS) errors.push(`custom range cannot exceed ${MAX_CUSTOM_DAYS} days`);
    else if (end < DATA_START || start > REF_DATE) errors.push(`range is outside the data (${DATA_START} to ${REF_DATE})`);
    break;
  }
  default: errors.push('period must be last_30, last_90, ytd or custom');
}

if (errors.length) {
  return [{ json: { valid: false, errors, request_source } }];
}

// Custom ranges that extend beyond the data are clamped, and we say so
let coverage_note = null;
if (end > REF_DATE)    { coverage_note = `End date clamped to ${REF_DATE} (last day of data).`; end = REF_DATE; }
if (start < DATA_START) { coverage_note = (coverage_note ? coverage_note + ' ' : '') + `Start date clamped to ${DATA_START} (first day of data).`; start = DATA_START; }

// Comparison period
let prevStart, prevEnd, comparison_basis;
if (period_key === 'ytd') {
  const y = +REF_DATE.slice(0, 4) - 1;
  prevStart = `${y}-01-01`; prevEnd = `${y}${REF_DATE.slice(4)}`; comparison_basis = 'same months last year';
} else {
  const len = daysBetween(start, end) + 1;
  prevEnd = addDays(start, -1); prevStart = addDays(prevEnd, -(len - 1)); comparison_basis = 'equal-length window immediately before';
}
// Comparison window must be fully inside the data, or the "change" is meaningless
let comparison_note = null;
if (prevStart < DATA_START) {
  comparison_note = `No comparison: the previous period (${prevStart} to ${prevEnd}) starts before the data begins (${DATA_START}).`;
  prevStart = null; prevEnd = null;
}

const fmt = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const NAMES = { last_30: 'Last 30 days', last_90: 'Last 90 days', ytd: 'Year to date', custom: 'Custom range' };

return [{ json: {
  valid: true,
  request_source, force, model,
  period_key, period_label: `${NAMES[period_key]} (${fmt(start)} to ${fmt(end)})`,
  period_start: start, period_end: end, reference_date: REF_DATE, data_start: DATA_START,
  previous_start: prevStart, previous_end: prevEnd, comparison_basis, comparison_note, coverage_note,
  prompt_version: PROMPT_VERSION, code_version: CODE_VERSION,
  n8n_execution_id: String($execution.id),
  started_at: Date.now(),
} }];
