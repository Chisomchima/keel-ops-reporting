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
const PROMPT_VERSION = 'v2.5';
const CODE_VERSION   = '2.3.0';
const MAX_CUSTOM_DAYS = 731;

const raw = $input.first().json || {};
if (!raw.headers) {                                       // webhook items always carry headers
  return [{ json: { valid: false, errors: ['Reports can only be started from the dashboard Run report button or the report webhook.'], request_source: 'unknown' } }];
}
const src = { ...(raw.query || {}), ...(raw.body && typeof raw.body === 'object' ? raw.body : {}) };
const request_source = String(raw.headers['x-report-client'] || '').toLowerCase() === 'dashboard' ? 'dashboard' : 'api';

const errors = [];
const str = (v, max = 40) => (v == null ? '' : String(v)).trim().slice(0, max);
const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nice = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

const period_key = str(src.period || 'last_30').toLowerCase();
const model = str(src.model || DEFAULT_MODEL, 60);
const force = src.force === true || src.force === 'true';

if (!ALLOWED_MODELS.includes(model)) errors.push(`That analysis model isn't allowed. Choose one of: ${ALLOWED_MODELS.join(', ')}.`);

let start, end = REF_DATE;
switch (period_key) {
  case 'last_30': start = addDays(REF_DATE, -30); break;   // 31 May 2026
  case 'last_90': start = addDays(REF_DATE, -90); break;   // 1 Apr 2026
  case 'ytd':     start = REF_DATE.slice(0, 4) + '-01-01'; break;
  case 'custom': {
    start = str(src.start, 10); end = str(src.end, 10);
    if (!isISO(start) || !isISO(end)) errors.push('Pick both a start date and an end date. Each must be a real calendar date (for example, 30 February does not exist).');
    else if (start > end) errors.push(`The start date (${nice(start)}) is after the end date (${nice(end)}). Swap them round.`);
    else if (daysBetween(start, end) + 1 > MAX_CUSTOM_DAYS) errors.push(`That range is ${daysBetween(start, end) + 1} days long. The longest allowed is ${MAX_CUSTOM_DAYS} days (2 years).`);
    else if (end < DATA_START || start > REF_DATE) errors.push(`There is no data for ${nice(start)} to ${nice(end)}. The data covers ${nice(DATA_START)} to ${nice(REF_DATE)}, so pick dates inside that range.`);
    break;
  }
  default: errors.push('Choose a period: last 30 days, last 90 days, year to date or custom dates.');
}

if (errors.length) {
  return [{ json: { valid: false, errors, request_source } }];
}

// Custom ranges that extend beyond the data are clamped, and we say so
let coverage_note = null;
if (end > REF_DATE)    { coverage_note = `You asked for dates up to ${nice(end)}, but the data stops on ${nice(REF_DATE)}. The report covers up to ${nice(REF_DATE)} only.`; end = REF_DATE; }
if (start < DATA_START) { coverage_note = (coverage_note ? coverage_note + ' ' : '') + `You asked for dates from ${nice(start)}, but the data starts on ${nice(DATA_START)}. The report covers from ${nice(DATA_START)} only.`; start = DATA_START; }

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
  comparison_note = `No comparison this time: the period before this one (${nice(prevStart)} to ${nice(prevEnd)}) starts before the data begins on ${nice(DATA_START)}, so there is nothing fair to compare with.`;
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
