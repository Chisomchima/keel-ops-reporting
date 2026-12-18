// n8n Code node: "Build Review Email". Runs after Finish Run, only when claim_review_alert said the list of
// open questions changed. Builds the email that asks a person to answer them on the dashboard.
// Inline styles + tables: what Gmail and Outlook render reliably.
const DASHBOARD_URL = '';          // set by tools/build_workflow.py --dashboard-url

const a = $('Build Report').first().json.review_alert;
const open = a.open || [];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = /^https?:\/\//i.test(DASHBOARD_URL)
  ? esc(`${DASHBOARD_URL.replace(/\/$/, '')}/?run=${encodeURIComponent(a.run_id)}&view=quality`) : null;
const n = open.length, plural = n === 1 ? 'question needs' : 'questions need';

const item = (r, i) => `
  <tr><td style="padding:14px 0;border-bottom:1px solid #eef0f3;">
    <div style="font:600 15px/1.4 Arial,Helvetica,sans-serif;color:#0b3558;">${i + 1}. ${esc(r.title)}
      <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#eef4ff;color:#1d4f91;font:600 11px/1.6 Arial,Helvetica,sans-serif;">${esc(r.department)}</span>
      ${r.count != null ? `<span style="color:#667085;font:12px Arial,Helvetica,sans-serif;"> ${esc(r.count)} ${r.count === 1 ? 'record' : 'records'}</span>` : ''}</div>
    ${r.reopened ? `<p style="margin:6px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#9a3412;">${esc(r.reopened)}</p>` : ''}
    <p style="margin:6px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#344054;"><b>Question:</b> ${esc(r.question)}</p>
    <p style="margin:4px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#667085;"><b>Until then:</b> ${esc(r.what_we_did)}</p>
  </td></tr>`;

const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Keel: ${n} ${plural} an answer</title></head>
<body style="margin:0;padding:0;background:#f8fafd;">
<div style="display:none;max-height:0;overflow:hidden;">The report won't guess. Answer on the dashboard and the next report uses your answer.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafd;padding:24px 8px;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e4e7ec;">
    <tr><td style="background:#d9622b;height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:26px 24px 6px;">
      <div style="font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#d9622b;">Needs your decision</div>
      <h1 style="margin:12px 0 6px;font:700 22px/1.3 Arial,Helvetica,sans-serif;color:#0b3558;">${n} ${plural} an answer</h1>
      <p style="margin:0;font:15px/1.55 Arial,Helvetica,sans-serif;color:#475467;">While making the <b>${esc(a.period_label)}</b> report, Keel found things in the data it won't guess about. Until someone answers, the report does what is listed under each question and says so on every page.</p>
    </td></tr>
    <tr><td style="padding:10px 24px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${open.map(item).join('')}</table></td></tr>
    <tr><td style="padding:20px 24px 4px;">
      <div style="background:#eef4ff;border:1px solid #c9dcff;border-radius:8px;padding:14px 16px;font:14px/1.5 Arial,Helvetica,sans-serif;color:#0b3558;">
        <b>How to answer:</b> open the dashboard, go to <b>Data quality</b> (or a department's <b>Data checks</b> tab) and answer each question. The next report uses your answer and shows who gave it.
      </div>
    </td></tr>
    ${link ? `<tr><td style="padding:22px 24px 0;"><a href="${link}" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#006bff;color:#ffffff;font:600 14px/1 Arial,Helvetica,sans-serif;text-decoration:none;">Answer on the dashboard</a></td></tr>` : ''}
    <tr><td style="padding:16px 24px 26px;">
      <p style="margin:0;font:13px/1.55 Arial,Helvetica,sans-serif;color:#667085;">You get this email only when the list of open questions changes, not every time a report runs.</p>
    </td></tr>
    <tr><td style="background:#f9fafb;border-top:1px solid #eef0f3;padding:16px 24px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#98a2b3;">
      Keel · Operations reporting for Koya Talent · sent by the report workflow
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;

return [{ json: { subject: `Keel: ${n} ${plural} an answer`.slice(0, 150), html, digest: a.digest } }];
