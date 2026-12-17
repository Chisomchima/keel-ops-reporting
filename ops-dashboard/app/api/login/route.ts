import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import { accounts, authConfigured, createSessionToken, SESSION_COOKIE, SESSION_HOURS } from '@/lib/session';

// Slows down password guessing: 5 wrong tries locks a username for 15 minutes (per server instance).
const MAX_TRIES = 5, LOCK_MS = 15 * 60_000;
const failures = new Map<string, { n: number; until: number }>();
const safeNext = (n: unknown) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/');

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const user = String(form?.get('username') ?? '').trim().toLowerCase().slice(0, 100);
  const password = String(form?.get('password') ?? '').slice(0, 200);
  const next = safeNext(form?.get('next'));
  const back = (error: string) => {
    const u = new URL('/login', req.url); u.searchParams.set('error', error);
    if (next !== '/') u.searchParams.set('next', next);
    return NextResponse.redirect(u, 303);
  };

  if (!authConfigured()) return back('setup');
  const f = failures.get(user);
  if (f && f.until > Date.now()) return back('locked');

  const acc = accounts().get(user);
  const ok = await verifyPassword(password, acc?.hash);
  if (!ok || !acc) {
    const n = (f && f.until <= Date.now() && f.until ? 0 : f?.n ?? 0) + 1;
    failures.set(user, { n, until: n >= MAX_TRIES ? Date.now() + LOCK_MS : 0 });
    await new Promise(r => setTimeout(r, 500));
    return back(n >= MAX_TRIES ? 'locked' : 'invalid');
  }
  failures.delete(user);
  const res = NextResponse.redirect(new URL(next, req.url), 303);
  res.cookies.set(SESSION_COOKIE, await createSessionToken(acc), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_HOURS * 3600,
  });
  return res;
}
