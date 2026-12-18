// End-to-end role checks against a real dashboard server on demo data. Run from the repo root:
//   node tests/access_test.mjs
// Starts `next dev` on port 3117 with throwaway test accounts (your .env.local accounts are not used),
// signs in as each role and checks what it can and can't reach. Stop any other `npm run dev` in ops-dashboard first.
import { execFileSync, spawn } from 'child_process';
import { randomBytes, scryptSync } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const APP = path.join(ROOT, 'ops-dashboard');
const PORT = 3117, BASE = `http://localhost:${PORT}`;
const PW = 'test-password-123';
const ROLES = ['admin', 'leadership', 'sales', 'delivery', 'people'];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'keel-access-'));
const demo = path.join(tmp, 'demo.json');
execFileSync('node', [path.join(ROOT, 'tests/make_demo.js'), demo], { stdio: 'ignore' });
const RUN = JSON.parse(fs.readFileSync(demo, 'utf8')).runs[0].id;

const entry = (u, r) => { const s = randomBytes(16); return `${u}:${r}:${s.toString('hex')}.${scryptSync(PW, s, 64).toString('hex')}`; };
const env = { ...process.env, DEMO_RUNS_FILE: demo, SESSION_SECRET: randomBytes(32).toString('hex'),
  DASHBOARD_ACCOUNTS: ROLES.map(r => entry(`t-${r}`, r)).join(','), NODE_ENV: 'development' };
const server = spawn('npx', ['next', 'dev', '-p', String(PORT)], { cwd: APP, env, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid); } catch { /* already gone */ } };
process.on('exit', stop);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  : ' + detail : ''}`); };

const get = (p, cookie, init = {}) => fetch(BASE + p, { redirect: 'manual', ...init, headers: { ...(cookie ? { cookie } : {}), ...(init.headers ?? {}) } });
async function login(user, password = PW, next) {
  const body = new URLSearchParams({ username: user, password, ...(next ? { next } : {}) });
  const r = await get('/api/login', null, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const c = r.headers.get('set-cookie')?.match(/keel_session=[^;]+/)?.[0];
  return { status: r.status, location: r.headers.get('location'), cookie: c };
}
const page = async (q, cookie) => { const r = await get('/?run=' + RUN + q, cookie); return { status: r.status, location: r.headers.get('location'), html: r.status === 200 ? await r.text() : '' }; };
const exportCode = async (src, cookie) => (await get(`/api/export?run=${RUN}&source=${src}`, cookie)).status;
const runCode = async cookie => (await get('/api/run', cookie, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status;
const navHas = (html, label) => new RegExp(`class="sb-text">${label}<`).test(html);

try {
  for (let i = 0; ; i++) {          // wait for the server
    try { if ((await fetch(BASE + '/login')).ok) break; } catch { /* not up yet */ }
    if (i > 90) throw new Error('dashboard did not start on port ' + PORT);
    await new Promise(r => setTimeout(r, 1000));
  }

  // Signed out
  const anon = await get('/');
  check('Signed out: pages redirect to /login', anon.status === 307 && anon.headers.get('location')?.includes('/login'));
  check('Signed out: export API returns 401', await exportCode('sales') === 401);
  check('Signed out: run API returns 401', await runCode() === 401);
  const bad = await login('t-admin', 'wrong-password');
  check('Wrong password: back to /login with an error, no cookie', bad.location?.includes('error=invalid') && !bad.cookie);
  const evil = await login('t-sales', PW, '//evil.example');
  check('Login ignores an off-site "next" redirect', new URL(evil.location).host === `localhost:${PORT}` && new URL(evil.location).pathname === '/');

  const c = {};
  for (const r of ROLES) { c[r] = (await login(`t-${r}`)).cookie; check(`${r}: can sign in`, !!c[r]); }

  // Admin: everything
  let p = await page('', c.admin);
  check('admin: sees all six views in the sidebar', ['Overview', 'Sales', 'Project Delivery', 'People Operations', 'Risks &amp; actions', 'Data quality'].every(l => navHas(p.html, l)));
  check('admin: has the Run report button', p.html.includes('Run report'));
  check('admin: People records visible', (await page('&view=people&tab=records', c.admin)).html.includes('EMP-'));
  check('admin: can export every source', (await Promise.all(['sales', 'projects', 'people'].map(s => exportCode(s, c.admin)))).every(s => s === 200));

  // Leadership: whole report, read-only, no People records
  p = await page('', c.leadership);
  check('leadership: sees all six views', navHas(p.html, 'Overview') && navHas(p.html, 'People Operations') && navHas(p.html, 'Data quality'));
  check('leadership: no Run report button', !p.html.includes('Run report'));
  check('leadership: run API returns 403', await runCode(c.leadership) === 403);
  const lpr = await page('&view=people&tab=records', c.leadership);
  check('leadership: People records restricted', lpr.html.includes('restricted') && !lpr.html.includes('EMP-'));
  check('leadership: People export returns 403, Sales export 200', await exportCode('people', c.leadership) === 403 && await exportCode('sales', c.leadership) === 200);
  check('leadership: issue log hides People record ids', !(await page('&view=quality&tab=log', c.leadership)).html.includes('EMP-'));

  // Department leads: own department only
  for (const [role, label, src, other, otherLabel] of [['sales', 'Sales', 'sales', 'people', 'People Operations'], ['delivery', 'Project Delivery', 'projects', 'sales', 'Sales'], ['people', 'People Operations', 'people', 'sales', 'Sales']]) {
    p = await page('', c[role]);
    check(`${role}: lands on their own view`, navHas(p.html, label) && !navHas(p.html, 'Overview') && !navHas(p.html, otherLabel));
    check(`${role}: no Run report button, run API 403`, !p.html.includes('Run report') && await runCode(c[role]) === 403);
    const jump = await page(`&view=${other}`, c[role]);
    check(`${role}: link to another department redirects to their own`, jump.status === 307 && jump.location?.includes(`view=${role}`));
    const ov = await page('&view=overview', c[role]);
    check(`${role}: company overview redirects too`, ov.status === 307);
    check(`${role}: can export own records, not others`, await exportCode(src, c[role]) === 200 && await exportCode(other === 'sales' ? 'sales' : 'people', c[role]) === 403);
  }
  check('sales: People record ids never reach the page', !(await page('&view=sales&tab=quality', c.sales)).html.includes('EMP-'));
  check('people: People records visible', (await page('&view=people&tab=records', c.people)).html.includes('EMP-'));

  // Answering the report's questions (demo mode saves to a file next to the demo runs)
  const answer = (cookie, body) => get('/api/review', cookie, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }).then(r => r.status);
  const spend = { department: 'Sales', topic: 'spend_mode', answer: 'monthly_repeated' };
  check('Signed out: answer API returns 401', await answer(null, spend) === 401);
  check('leadership: cannot answer (read only)', await answer(c.leadership, spend) === 403);
  check('sales lead: can answer a Sales question', await answer(c.sales, spend) === 200);
  check('sales lead: cannot answer the company-wide currency question', await answer(c.sales, { department: 'All departments', topic: 'currency', answer: 'NGN' }) === 403);
  check('delivery lead: cannot answer a Sales question', await answer(c.delivery, spend) === 403);
  check('admin: can answer the currency; a bad code is refused', await answer(c.admin, { department: 'All departments', topic: 'currency', answer: 'NGN' }) === 200
    && await answer(c.admin, { department: 'All departments', topic: 'currency', answer: 'naira' }) === 400);
  check('Unknown question refused', await answer(c.admin, { department: 'Sales', topic: 'drop_table', answer: 'x' }) === 400);
  const saved = JSON.parse(fs.readFileSync(demo + '.answers.json', 'utf8'));
  check('Saved answers record who answered', saved.some(a => a.topic === 'spend_mode' && a.answered_by === 't-sales') && saved.some(a => a.topic === 'currency' && a.answered_by === 't-admin'));
  const q = (await page('&view=quality', c.admin)).html;
  check('admin: data quality shows the saved answer and answer forms', q.includes('The next report will use it') && q.includes('Answer this'));
  const lq = (await page('&view=quality', c.leadership)).html;
  check('leadership: sees the questions but no answer forms', lq.includes('Needs your decision') && !lq.includes('Answer this'));
  check('Every department shows a duplicates check', (await Promise.all(['sales', 'delivery', 'people'].map(d => page(`&view=${d}&tab=quality`, c.admin)))).every(p => p.html.includes('Duplicates')));

  // Tampering and sign out
  const forged = c.sales.replace(/\.[^.]+$/, '.AAAA');
  check('Tampered cookie is rejected', (await get('/', forged)).status === 307);
  const [name, val] = c.admin.split('=');
  const payload = JSON.parse(Buffer.from(val.split('.')[0], 'base64url').toString());
  const asAdmin = `${name}=${Buffer.from(JSON.stringify({ ...payload, u: 't-admin' })).toString('base64url')}.${val.split('.')[1]}`;
  check('Changing the user inside the cookie is rejected', (await get('/', asAdmin.replace('t-admin', 't-admin'))).status === 200 && (await get('/', `${name}=${Buffer.from(JSON.stringify({ ...payload, u: 't-people' })).toString('base64url')}.${val.split('.')[1]}`)).status === 307);
  const out = await get('/api/logout', c.admin, { method: 'POST' });
  check('Sign out clears the cookie', /keel_session=;/.test(out.headers.get('set-cookie') ?? '') && out.headers.get('location')?.endsWith('/login'));
} catch (e) {
  fail++; console.log('FAIL  ' + e.message);
} finally {
  stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
