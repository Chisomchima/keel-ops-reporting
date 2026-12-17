// Signed session cookie. Uses Web Crypto only, so the middleware and the server share it.
// The role is read from DASHBOARD_ACCOUNTS on every request, so a role change or a removed
// account takes effect at once, and a password change signs out existing sessions.
import { isRole, type Role } from './roles';

export const SESSION_COOKIE = 'keel_session';
export const SESSION_HOURS = 8;
export type Account = { user: string; role: Role; hash: string };
export type Session = { user: string; role: Role };

/** DASHBOARD_ACCOUNTS="user:role:salt.hash,user:role:salt.hash" (make entries with `npm run add-user`). */
export function accounts(): Map<string, Account> {
  const out = new Map<string, Account>();
  for (const entry of (process.env.DASHBOARD_ACCOUNTS ?? '').split(',').map(s => s.trim()).filter(Boolean)) {
    const [user, role, hash] = entry.split(':');
    if (user && isRole(role) && /^[0-9a-f]{32}\.[0-9a-f]{128}$/.test(hash ?? '')) out.set(user.toLowerCase(), { user: user.toLowerCase(), role, hash });
  }
  return out;
}

const secret = () => { const s = process.env.SESSION_SECRET; return s && s.length >= 32 ? s : null; };
export const authConfigured = () => !!secret() && accounts().size > 0;

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

async function sign(data: string, key: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data))));
}
const sameString = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function createSessionToken(acc: Account): Promise<string> {
  const key = secret(); if (!key) throw new Error('SESSION_SECRET is not set');
  const payload = b64url(enc.encode(JSON.stringify({ u: acc.user, v: acc.hash.slice(-12), exp: Date.now() + SESSION_HOURS * 3600_000 })));
  return `${payload}.${await sign(payload, key)}`;
}

export async function readSessionToken(token: string | undefined): Promise<Session | null> {
  const key = secret();
  if (!token || !key) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !sameString(sig, await sign(payload, key))) return null;
  try {
    const { u, v, exp } = JSON.parse(unb64url(payload));
    const acc = accounts().get(u);
    if (!acc || typeof exp !== 'number' || exp < Date.now() || acc.hash.slice(-12) !== v) return null;
    return { user: acc.user, role: acc.role };
  } catch { return null; }
}
