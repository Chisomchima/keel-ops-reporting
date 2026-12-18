// Plain-English reasons a report could not start. The server route uses these, so the browser only
// ever sees a sentence a person can act on, never a code like "invalid_request".

export type RunError = { error: string; details?: string[] };

export const RUN_ERRORS = {
  signedOut: 'Your sign-in has ended. Sign in again, then run the report.',
  notAdmin: 'Only admins can run reports. Ask an admin to run one for you.',
  notConnected: 'The dashboard is not connected to the report service yet. An admin needs to set N8N_WEBHOOK_URL and N8N_WEBHOOK_SECRET.',
  badRequest: 'This report could not start:',
  badSecret: 'The report service did not accept the dashboard\'s key. An admin needs to check that N8N_WEBHOOK_SECRET matches the secret set in n8n.',
  notActive: 'The report workflow is not switched on in n8n. An admin needs to activate it, then try again.',
  tooMany: 'Too many reports have been started in the last hour (the limit is 30). Please try again later.',
  serviceError: 'The report service had a problem starting this report. Try again in a minute. If it keeps happening, an admin should check the n8n execution log.',
  unreachable: 'We could not reach the report service (n8n). It may be down or restarting. Try again in a minute.',
} as const;

const DATA_START = '2025-01-01', REF_DATE = '2026-06-30', MAX_DAYS = 731;
export const DATA_RANGE = { start: DATA_START, end: REF_DATE };
export const niceDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const realDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

/** Same checks as the n8n Validate Request node, so a bad range is explained before anything is sent. */
export function customRangeProblems(start: unknown, end: unknown): string[] {
  if (!realDate(start) || !realDate(end)) return ['Pick both a start date and an end date. Each must be a real calendar date.'];
  if (start > end) return [`The start date (${niceDate(start)}) is after the end date (${niceDate(end)}). Swap them round.`];
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  if (days > MAX_DAYS) return [`That range is ${days} days long. The longest allowed is ${MAX_DAYS} days (2 years).`];
  if (end < DATA_START || start > REF_DATE)
    return [`There is no data for ${niceDate(start)} to ${niceDate(end)}. The data covers ${niceDate(DATA_START)} to ${niceDate(REF_DATE)}, so pick dates inside that range.`];
  return [];
}

/** A note, not an error: part of the range is outside the data, so the report will cover less. */
export function customRangeNote(start: string, end: string): string | null {
  const notes = [];
  if (start < DATA_START) notes.push(`The data starts on ${niceDate(DATA_START)}, so the report will start there.`);
  if (end > REF_DATE) notes.push(`The data ends on ${niceDate(REF_DATE)}, so the report will end there.`);
  return notes.length ? notes.join(' ') : null;
}
