#!/usr/bin/env python3
"""Embed code/*.js into the n8n workflow and set the source links.

    python3 tools/build_workflow.py                       # refresh the committed workflow (placeholders kept)
    python3 tools/build_workflow.py --supabase-ref abcd1234 --alert-email you@example.com \
        --out my-workflow.n8n.json                        # a ready-to-import copy with your values filled in

Never edit the Code nodes inside n8n and this repo separately: edit code/*.js, run this, re-import.
"""
import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAIN = ROOT / 'week2-ops-reporting-v2.n8n.json'
ERR = ROOT / 'week2-error-handler.n8n.json'

CODE = {
    'Validate Request': 'code/01_validate_request.js',
    'Build Report': 'code/02_build_report.js',
    'Finalize Insights': 'code/03_finalize_insights.js',
    'Build Review Email': 'code/05_review_alert.js',
}
SALES_SHEET = 'https://docs.google.com/spreadsheets/d/153Cvbp30zyOXsLnZVU-5-mGe4eK-8utWxtwbRYuYH4s/edit'
AIRTABLE_BASE = 'https://airtable.com/appMqfGYWUqSaZROI'
PEOPLE_API = 'https://week2-people-ops-api.vercel.app/api/people-ops'

README_NOTE = """## Week 2 Ops Reporting v2.2
**Setup**
1. Credentials: Webhook → Header Auth (`x-report-secret`). Claude (primary + fallback) → **Anthropic** credential (n8n's Anthropic integration). Supabase API (service_role) on Start Run / Lookup Cache / Finish Run. Google Sheets OAuth on Sales. Airtable token on Projects.
2. Replace YOUR-PROJECT-REF in the 3 Supabase URLs (or run tools/build_workflow.py --supabase-ref …).
3. Projects (Airtable): pick the table from the list (base is preset). If your token cannot see the base, open the shared view → Copy base → point the node at your copy.
4. Columns are detected automatically. Check Build Report output → dq_summary.column_map after the first run.
5. Settings → Error workflow → "Week 2: Error Handler".

**Triggers**: the Webhook (dashboard Run report button, or POST with the x-report-secret header) and the Answer Webhook (the dashboard saves a person's answer to an open question). Both use the same Header Auth credential. To test in the editor: click "Listen for test event" on the Webhook, then send a request to the TEST URL (see README).

**Open questions**: after each completed run, the open questions are emailed to the alert address, but only when the list changed since the last email. Uses the same Gmail credential as the error workflow.

**Flow**: validate → start_run (dedupe, rate limit, budget) → 202 → 3 sources (fail-soft) → clean + metrics + DQ + cleaned records → cache → Claude (Sonnet 5.5) → fallback (Haiku 5.5) → rule-based fallback → finish_run (metrics, insights, DQ, cleaned records in one transaction).

**Periods** are anchored to 30 Jun 2026, never today. People API is fetched unfiltered on purpose: headcount at period start needs the full history."""

# ---------------------------------------------------------------------------
# Canvas layout: one coloured, titled section per stage + a note under every node
# (col, row) are relative to the section; sticky notes are regenerated each build.
# ---------------------------------------------------------------------------
SECTIONS = [
    ('1 · Trigger & validation', 7,
     'The **only** entry point. The dashboard (or a POST with `x-report-secret`) sends the period and model. '
     'Bad input gets a 400 with a list of errors.',
     [('Webhook', 0, 0), ('Validate Request', 1, 0), ('Is Valid?', 2, 0), ('Respond: Invalid (400)', 3, 1)]),
    ('2 · Start run (guard rails)', 6,
     '`start_run` in Supabase: model allowlist, one run per period at a time, hourly rate limit, daily AI budget. '
     'Replies 202 straight away; the dashboard polls for the result.',
     [('Start Run', 0, 0), ('Can Start?', 1, 0), ('Respond: Accepted (202)', 2, 0), ('Respond: Rejected', 2, 1)]),
    ('3 · Collect data', 4,
     'Pull all records from the 3 sources. Each node retries 3× and **never stops the run**: a failed source '
     'shows as "unavailable" and the run is marked partial.',
     [('Sales (Google Sheets)', 0, 0), ('Projects (Airtable)', 1, 0), ('People (API)', 2, 0)]),
    ('4 · Clean & calculate', 5,
     'Detect columns, clean records, filter to the period, calculate every KPI (+ comparison period and monthly '
     'trend), log data-quality issues, build the Claude request. Claude never sees raw rows.',
     [('Build Report', 0, 0)]),
    ('5 · AI analysis', 3,
     'Reuse cached insights for identical input ($0). Otherwise Sonnet 5.5 → Haiku 5.5 fallback → rule-based '
     'summary, so the dashboard always gets insights.',
     [('Lookup Cache', 0, 0), ('Route AI', 1, 0), ('Claude (primary)', 2, 0), ('Claude (fallback)', 3, 1)]),
    ('6 · Save results', 2,
     'Validate the AI output, check its numbers against the metrics, cost the run, then save metrics, insights, '
     'DQ issues and cleaned records in one transaction.',
     [('Finalize Insights', 0, 0), ('Finish Run', 1, 0)]),
    ('7 · Ask a person', 7,
     'Never guess: email the open questions to a person, **only when the list changed** since the last email. '
     'If the email fails, the record is reset so the next run tries again.',
     [('Check Review Alert', 0, 0), ('Email Needed?', 1, 0), ('Build Review Email', 2, 0), ('Send Review Email', 3, 0), ('Reset Review Alert', 4, 1)]),
    ('8 · Answers from the dashboard', 6,
     'The dashboard sends a person\'s answer (after checking their role). `save_review_answer` checks it fits the question '
     'and stores who answered. The next run uses it.',
     [('Answer Webhook', 0, 0), ('Save Answer', 1, 0), ('Respond: Answer', 2, 0)]),
]

NODE_NOTES = {
    'Webhook': 'POST /ops-report · Header Auth (x-report-secret)',
    'Validate Request': 'Checks period/model; builds dates anchored to 30 Jun 2026 + comparison period',
    'Is Valid?': 'Invalid input → 400',
    'Respond: Invalid (400)': 'Returns the list of validation errors',
    'Start Run': 'RPC start_run → inserts a "running" row, returns run_id + pricing',
    'Can Start?': 'action = start? (else duplicate / rate limited / bad model)',
    'Respond: Accepted (202)': 'Dashboard gets run_id and starts polling',
    'Respond: Rejected': '409 duplicate · 429 rate limited · 400 bad model',
    'Sales (Google Sheets)': 'All lead rows (148) · retry 3× · continue on error',
    'Projects (Airtable)': 'All project records · retry 3× · continue on error',
    'People (API)': 'GET all 92 records, unfiltered (headcount needs full history)',
    'Build Report': 'Clean → metrics → DQ log → cleaned records → Claude request',
    'Lookup Cache': 'RPC find_cached_insights (same metrics + model + prompt)',
    'Route AI': 'Call Claude? No if cached or AI budget reached',
    'Claude (primary)': 'Sonnet 5.5 · strict tool · effort medium · error → fallback',
    'Claude (fallback)': 'Haiku 5.5, same request · errors flow on to rule-based',
    'Finalize Insights': 'Validate output · grounding check · cost · rule-based fallback',
    'Finish Run': 'RPC finish_run: one transaction, safe to retry',
    'Check Review Alert': 'RPC claim_review_alert: did the open questions change? (skipped on partial runs)',
    'Email Needed?': 'send = true?',
    'Build Review Email': 'HTML email: each open question, what the report did for now',
    'Send Review Email': 'Gmail · same credential as the error workflow · retry 2×',
    'Reset Review Alert': 'Email failed → forget it was sent, so the next run retries',
    'Answer Webhook': 'POST /ops-answer · Header Auth (x-report-secret)',
    'Save Answer': 'RPC save_review_answer: checks the answer, keeps who and when',
    'Respond: Answer': '200 saved · 400 not a valid answer · 502 database error',
}

ERR_NOTES = {
    'Error Trigger': 'Fires when the main workflow fails (production runs)',
    'Build Alert': 'Styled HTML email: failed node, stage, error, where to look first',
    'Mark Run Failed': 'RPC fail_run → dashboard shows "failed"',
    'Send Alert (Gmail)': 'Emails a styled failure alert (recipient set in tools/build_config.json). Needs a Gmail OAuth2 credential',
}

COL_W, ROW_H, TOP, PAD, GAP, TEXT_H = 220, 200, 0, 50, 60, 190


def sticky(idx, name, content, x, y, w, h, color):
    return {'id': f'20000000-0000-4000-8000-{idx:012d}', 'name': name, 'type': 'n8n-nodes-base.stickyNote',
            'typeVersion': 1, 'position': [x, y],
            'parameters': {'content': content, 'width': w, 'height': h, 'color': color}}


def rpc_node(nid, name, fn, body, **extra):
    n = {'id': nid, 'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.2,
         'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000,
         'parameters': {'method': 'POST', 'url': f'https://YOUR-PROJECT-REF.supabase.co/rest/v1/rpc/{fn}',
                        'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'supabaseApi',
                        'sendBody': True, 'specifyBody': 'json', 'jsonBody': body, 'options': {'timeout': 15000}},
         'position': [0, 0]}
    n.update(extra)
    return n


def add_human_in_the_loop(w, alert_email):
    """Open-questions email after Finish Run, and the /ops-answer webhook. Rebuilt from scratch on every build."""
    names = {'Check Review Alert', 'Email Needed?', 'Build Review Email', 'Send Review Email', 'Reset Review Alert',
             'Answer Webhook', 'Save Answer', 'Respond: Answer'}
    w['nodes'] = [n for n in w['nodes'] if n['name'] not in names]
    w['connections'] = {k: v for k, v in w['connections'].items() if k not in names}
    alert = "$('Build Report').first().json.review_alert"
    w['nodes'] += [
        rpc_node('10000000-0000-4000-8000-000000000031', 'Check Review Alert', 'claim_review_alert',
                 f'={{{{ JSON.stringify({{ p: {{ digest: {alert}.digest, skip: {alert}.skip }} }}) }}}}',
                 onError='continueRegularOutput'),
        {'id': '10000000-0000-4000-8000-000000000032', 'name': 'Email Needed?', 'type': 'n8n-nodes-base.if', 'typeVersion': 2,
         'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose'},
                                       'combinator': 'and',
                                       'conditions': [{'id': '10000000-0000-4000-8000-000000000033',
                                                       'leftValue': '={{ $json.send === true }}', 'rightValue': '',
                                                       'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}]},
                        'options': {}}, 'position': [0, 0]},
        {'id': '10000000-0000-4000-8000-000000000034', 'name': 'Build Review Email', 'type': 'n8n-nodes-base.code', 'typeVersion': 2,
         'onError': 'continueErrorOutput',     # a finished report must never turn into a "run failed" alert
         'parameters': {'mode': 'runOnceForAllItems', 'language': 'javaScript', 'jsCode': ''}, 'position': [0, 0]},
        {'id': '10000000-0000-4000-8000-000000000035', 'name': 'Send Review Email', 'type': 'n8n-nodes-base.gmail', 'typeVersion': 2.1,
         'retryOnFail': True, 'maxTries': 2, 'onError': 'continueErrorOutput', 'disabled': not alert_email,
         'parameters': {'resource': 'message', 'operation': 'send', 'sendTo': alert_email or 'YOUR-ALERT-EMAIL',
                        'subject': '={{ $json.subject }}', 'emailType': 'html', 'message': '={{ $json.html }}',
                        'options': {'appendAttribution': False}}, 'position': [0, 0]},
        rpc_node('10000000-0000-4000-8000-000000000036', 'Reset Review Alert', 'claim_review_alert',
                 f'={{{{ JSON.stringify({{ p: {{ reset: true, digest: {alert}.digest }} }}) }}}}',
                 onError='continueRegularOutput'),
        {'id': '10000000-0000-4000-8000-000000000041', 'name': 'Answer Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2,
         'webhookId': '10000000-0000-4000-8000-000000000042',
         'parameters': {'httpMethod': 'POST', 'path': 'ops-answer', 'authentication': 'headerAuth',
                        'responseMode': 'responseNode', 'options': {}}, 'position': [0, 0]},
        rpc_node('10000000-0000-4000-8000-000000000043', 'Save Answer', 'save_review_answer',
                 '={{ JSON.stringify({ p: $json.body }) }}', onError='continueRegularOutput'),
        {'id': '10000000-0000-4000-8000-000000000044', 'name': 'Respond: Answer', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.1,
         'parameters': {'respondWith': 'json', 'responseBody': '={{ JSON.stringify($json) }}',
                        'options': {'responseCode': '={{ $json.ok === true ? 200 : $json.ok === false ? 400 : 502 }}'}},
         'position': [0, 0]},
    ]
    link = lambda to, out=0: {'node': to, 'type': 'main', 'index': 0}
    w['connections'].update({
        'Finish Run': {'main': [[link('Check Review Alert')]]},
        'Check Review Alert': {'main': [[link('Email Needed?')]]},
        'Email Needed?': {'main': [[link('Build Review Email')], []]},
        'Build Review Email': {'main': [[link('Send Review Email')], [link('Reset Review Alert')]]},
        'Send Review Email': {'main': [[], [link('Reset Review Alert')]]},     # output 2 = the email failed
        'Answer Webhook': {'main': [[link('Save Answer')]]},
        'Save Answer': {'main': [[link('Respond: Answer')]]},
    })


def lay_out(w):
    w['nodes'] = [n for n in w['nodes'] if n['type'] != 'n8n-nodes-base.stickyNote']
    nodes = {n['name']: n for n in w['nodes']}
    x0 = 0
    stickies = []
    for i, (title, color, text, members) in enumerate(SECTIONS, start=1):
        cols = max(c for _, c, _ in members) + 1
        rows = max(r for _, _, r in members) + 1
        width = max(cols * COL_W - (COL_W - 100) + 2 * PAD, 340)
        inner = (width - (cols * COL_W - (COL_W - 100))) // 2          # centre narrow sections
        for name, c, r in members:
            nodes[name]['position'] = [x0 + inner + c * COL_W, TOP + TEXT_H + r * ROW_H]
            if name in NODE_NOTES:
                nodes[name]['notes'] = NODE_NOTES[name]
                nodes[name]['notesInFlow'] = True
        height = TEXT_H + (rows - 1) * ROW_H + 100 + 90
        stickies.append(sticky(i, f'Section {title}', f'## {title}\n{text}', x0, TOP - 20, width, height, color))
        x0 += width + GAP
    stickies.append(sticky(99, 'Read me', README_NOTE, 0, TOP - 500, 760, 450, 1))
    w['nodes'] = stickies + w['nodes']          # stickies first so they render behind the nodes
    missing = [n for n in NODE_NOTES if n not in nodes]
    if missing:
        sys.exit(f'layout: unknown node(s) {missing}')


def describe_error_workflow(err_text, alert_email=None, dashboard_url=None):
    e = json.loads(err_text)
    e['name'] = 'Week 2: Error Handler'
    for n in e['nodes']:
        if n['name'] == 'Build Alert':          # code/04_error_alert.js → styled HTML email
            code = (ROOT / 'code/04_error_alert.js').read_text()
            if dashboard_url:
                code = code.replace("const DASHBOARD_URL = '';", f"const DASHBOARD_URL = {json.dumps(dashboard_url)};", 1)
            n['parameters']['jsCode'] = code
        if n['name'] == 'Send Alert (Gmail)':   # the email alert is an optional extra (not in the brief)
            n['parameters'].update({'emailType': 'html', 'message': "={{ $('Build Alert').first().json.html }}",
                                    'subject': "={{ $('Build Alert').first().json.subject }}",
                                    'options': {'appendAttribution': False}})
            n['disabled'] = not alert_email
            n['onError'] = 'continueRegularOutput'
            if alert_email:
                n['parameters']['sendTo'] = alert_email
    e['nodes'] = [n for n in e['nodes'] if n['type'] != 'n8n-nodes-base.stickyNote']
    for n in e['nodes']:
        if n['name'] in ERR_NOTES:
            n['notes'] = ERR_NOTES[n['name']]
            n['notesInFlow'] = True
    e['nodes'].insert(0, sticky(98, 'Section Error handling', '## Error handling\nRuns when the main workflow crashes: '
                      'marks the run **failed** in Supabase (so the dashboard stops waiting) and emails you a styled alert. '
                      'Set it in the main workflow → Settings → Error workflow. The alert email goes to the address in tools/build_config.json.', -40, -200, 940, 380, 3))
    return json.dumps(e, indent=2, ensure_ascii=False) + '\n'



def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--supabase-ref', help='your Supabase project ref (the xxxx in https://xxxx.supabase.co)')
    ap.add_argument('--dashboard-url', help='optional: dashboard URL for the "Open dashboard" button in alert emails')
    ap.add_argument('--alert-email', help='email address for failure alerts via Gmail (default: tools/build_config.json)')
    ap.add_argument('--out', help='write the main workflow here instead of updating the committed file')
    a = ap.parse_args()
    cfg_file = ROOT / 'tools' / 'build_config.json'
    cfg = json.loads(cfg_file.read_text()) if cfg_file.exists() else {}
    a.alert_email = a.alert_email or cfg.get('alert_email') or None
    a.dashboard_url = a.dashboard_url or cfg.get('dashboard_url') or None
    a.supabase_ref = a.supabase_ref or cfg.get('supabase_ref') or None
    if a.alert_email and not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', a.alert_email):
        sys.exit('alert email does not look like an email address')
    if a.supabase_ref and not re.fullmatch(r'[a-z0-9]{6,40}', a.supabase_ref):
        sys.exit('--supabase-ref should look like abcdefghijklmnop (letters/digits only)')

    w = json.loads(MAIN.read_text())
    w['name'] = 'Week 2: AI Operations Reporting System (v2.2)'
    # One trigger only: the Webhook. Drop the old Manual / Schedule triggers and their connections.
    drop = {n['name'] for n in w['nodes'] if n['type'] in ('n8n-nodes-base.manualTrigger', 'n8n-nodes-base.scheduleTrigger')}
    w['nodes'] = [n for n in w['nodes'] if n['name'] not in drop]
    w['connections'] = {k: v for k, v in w['connections'].items() if k not in drop}
    add_human_in_the_loop(w, a.alert_email)
    nodes = {n['name']: n for n in w['nodes']}

    for name, rel in CODE.items():
        nodes[name]['parameters']['jsCode'] = (ROOT / rel).read_text()
    if a.dashboard_url:
        nodes['Build Review Email']['parameters']['jsCode'] = nodes['Build Review Email']['parameters']['jsCode'].replace(
            "const DASHBOARD_URL = '';", f"const DASHBOARD_URL = {json.dumps(a.dashboard_url)};", 1)

    nodes['Sales (Google Sheets)']['parameters']['documentId'] = {'__rl': True, 'mode': 'url', 'value': SALES_SHEET}
    nodes['Sales (Google Sheets)']['parameters']['sheetName'] = {'__rl': True, 'mode': 'name', 'value': 'Sheet1'}
    nodes['Projects (Airtable)']['parameters']['base'] = {'__rl': True, 'mode': 'url', 'value': AIRTABLE_BASE}
    nodes['Projects (Airtable)']['parameters']['table'] = {'__rl': True, 'mode': 'list', 'value': ''}
    nodes['People (API)']['parameters']['url'] = PEOPLE_API
    nodes['People (API)']['parameters']['method'] = 'GET'

    # Claude through n8n's Anthropic credential (one credential for both nodes)
    for name in ('Claude (primary)', 'Claude (fallback)'):
        p = nodes[name]['parameters']
        p['authentication'] = 'predefinedCredentialType'
        p['nodeCredentialType'] = 'anthropicApi'
        for k in ('genericAuthType',):
            p.pop(k, None)
        p['options'] = {'timeout': 120000}

    lay_out(w)

    text = json.dumps(w, indent=2, ensure_ascii=False)
    if a.dashboard_url and not re.fullmatch(r'https?://\S+', a.dashboard_url):
        sys.exit('--dashboard-url must start with http:// or https://')
    err = describe_error_workflow(ERR.read_text(), a.alert_email, a.dashboard_url)
    if a.supabase_ref:
        text = text.replace('YOUR-PROJECT-REF', a.supabase_ref)
        err = err.replace('YOUR-PROJECT-REF', a.supabase_ref)

    out = pathlib.Path(a.out) if a.out else MAIN
    out.write_text(text + '\n')
    err_out = (out.parent / (out.stem.replace('.n8n', '') + '-error-handler.n8n.json')) if a.out else ERR
    err_out.write_text(err)
    print(f'wrote {out}')
    for name, rel in CODE.items():
        print(f'  {name:18} ← {rel} ({len(nodes[name]["parameters"]["jsCode"])} chars)')


if __name__ == '__main__':
    main()
