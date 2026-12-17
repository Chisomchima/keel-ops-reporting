import 'server-only';
import { scrypt, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { readSessionToken, SESSION_COOKIE, type Session } from './session';

export async function getSession(): Promise<Session | null> {
  return readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

const scryptAsync = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, fail) => scrypt(pw, salt, 64, (e, k) => (e ? fail(e) : ok(k))));
// compared against when the user doesn't exist, so a wrong username takes as long as a wrong password
const DUMMY = '00000000000000000000000000000000.' + '0'.repeat(128);

export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt, hash] = (stored ?? DUMMY).split('.');
  const got = await scryptAsync(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(got, Buffer.from(hash, 'hex')) && !!stored;
}
