// Runs whenever the main workflow fails (production executions only).
// Builds a styled HTML email (inline styles + tables: what Gmail and Outlook render reliably).
const DASHBOARD_URL = '';          // set by tools/build_workflow.py --dashboard-url
const TIMEZONE = 'Africa/Lagos';   // matches the workflow's timezone setting

const e = $input.first().json;
const exec = e.execution || {};
const rawMessage = (exec.error && (exec.error.message || exec.error.description)) || 'Unknown error';
const node = exec.lastNodeExecuted || exec.error?.node?.name || 'unknown node';
const workflow = e.workflow?.name || 'AI Operations Reporting System';
const when = new Date().toLocaleString('en-GB', { timeZone: TIMEZONE, dateStyle: 'medium', timeStyle: 'short' });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? esc(u) : null;

// Which stage failed, in plain words (matches the workflow's sections)
const STAGE = [
  [/webhook|validate|is valid|respond: invalid/i, 'Trigger & validation'],
  [/start run|can start|respond: (accepted|rejected)/i, 'Start run (guard rails)'],
  [/sales|projects|people|airtable|sheets/i, 'Collect data'],
  [/build report/i, 'Clean & calculate'],
  [/cache|route ai|claude/i, 'AI analysis'],
  [/finalize|finish run/i, 'Save results'],
].find(([re]) => re.test(node))?.[1] || 'Unknown stage';

const HINT = {
  'Trigger & validation': 'Check the request body (period, dates, model) and the webhook secret.',
  'Start run (guard rails)': 'Check the Supabase API credential (service_role key) and that the schema SQL has been run.',
  'Collect data': 'Check the Google Sheets / Airtable credentials and that the People API is reachable.',
  'Clean & calculate': 'Open the execution and look at the Build Report error; a source may have changed its columns.',
  'AI analysis': 'Check the Anthropic credential and your API credit balance.',
  'Save results': 'Check the Supabase API credential and that finish_run exists (re-run the schema SQL).',
  'Unknown stage': 'Open the execution to see where it stopped.',
}[STAGE];

const execUrl = safeUrl(exec.url), dashUrl = safeUrl(DASHBOARD_URL);
// inline-block links wrap onto a new line on narrow phones instead of overflowing
const button = (href, label, primary) => href ? `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 18px;border-radius:8px;font:600 14px/1 Arial,Helvetica,sans-serif;text-decoration:none;${primary
  ? 'background:#2f5bea;color:#ffffff;border:1px solid #2f5bea;' : 'background:#ffffff;color:#2f5bea;border:1px solid #c9d6ff;'}">${label}</a>` : '';
const row = (k, v) => `
  <tr>
    <td style="padding:9px 0;border-bottom:1px solid #eef0f3;color:#667085;font:13px/1.4 Arial,Helvetica,sans-serif;width:104px;vertical-align:top;">${k}</td>
    <td style="padding:9px 0;border-bottom:1px solid #eef0f3;color:#16181d;font:600 13px/1.4 Arial,Helvetica,sans-serif;vertical-align:top;">${v}</td>
  </tr>`;

const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Keel: report run failed</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;">
<div style="display:none;max-height:0;overflow:hidden;">Failed at ${esc(node)} (${esc(STAGE)}). The run is marked failed; the dashboard has stopped waiting.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 8px;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e4e7ec;">
    <tr><td style="background:#c0392b;height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:26px 24px 8px;">
      <div style="font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#c0392b;">● Run failed</div>
      <h1 style="margin:12px 0 6px;font:700 22px/1.3 Arial,Helvetica,sans-serif;color:#16181d;">The operations report didn't finish</h1>
      <p style="margin:0;font:15px/1.55 Arial,Helvetica,sans-serif;color:#475467;">It stopped at <b style="color:#16181d;">${esc(node)}</b>, in the <b style="color:#16181d;">${esc(STAGE)}</b> stage. The run has been marked <b>failed</b> in Supabase, so the dashboard has stopped waiting for it.</p>
    </td></tr>
    <tr><td style="padding:20px 24px 4px;">
      <div style="font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#667085;margin-bottom:8px;">Error</div>
      <div style="background:#fdf2f1;border:1px solid #f5c6c1;border-left:4px solid #c0392b;border-radius:8px;padding:14px 16px;font:13px/1.5 'SFMono-Regular',Menlo,Consolas,monospace;color:#7a1f16;white-space:pre-wrap;word-break:break-word;">${esc(String(rawMessage).slice(0, 1200))}</div>
    </td></tr>
    <tr><td style="padding:18px 24px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('Workflow', esc(workflow))}
        ${row('Failed node', esc(node))}
        ${row('Stage', esc(STAGE))}
        ${row('When', esc(when) + ' <span style="color:#98a2b3;font-weight:400;">(' + esc(TIMEZONE) + ')</span>')}
        ${row('Execution', exec.id ? '#' + esc(exec.id) : 'n/a')}
      </table>
    </td></tr>
    <tr><td style="padding:20px 24px 4px;">
      <div style="background:#eef3ff;border:1px solid #c9d6ff;border-radius:8px;padding:14px 16px;font:14px/1.5 Arial,Helvetica,sans-serif;color:#1d2b5e;">
        <b>Where to look first:</b> ${esc(HINT)}
      </div>
    </td></tr>
    ${(execUrl || dashUrl) ? `<tr><td style="padding:22px 24px 0;">${button(execUrl, 'Open execution in n8n', true)}${button(dashUrl, 'Open dashboard', !execUrl)}</td></tr>` : ''}
    <tr><td style="padding:14px 24px 26px;">
      <p style="margin:0;font:13px/1.55 Arial,Helvetica,sans-serif;color:#667085;">After fixing it, start a new run from the dashboard. Nothing partial was saved for this run.</p>
    </td></tr>
    <tr><td style="background:#f9fafb;border-top:1px solid #eef0f3;padding:16px 24px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#98a2b3;">
      Keel · Operations reporting for Koya Talent · automatic alert from the n8n error workflow
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;

return [{ json: {
  n8n_execution_id: exec.id ? String(exec.id) : null,
  message: `Failed at "${node}": ${rawMessage}`.slice(0, 900),
  subject: `Keel: report failed at "${node}" (${STAGE})`.slice(0, 150),
  html,
} }];
