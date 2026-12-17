import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { getSession } from '@/lib/auth';
import { authConfigured } from '@/lib/session';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  invalid: 'That username and password don’t match an account.',
  locked: 'Too many attempts. Try again in 15 minutes.',
  setup: 'Sign-in isn’t set up yet.',
};

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  if (await getSession()) redirect('/');
  const ready = authConfigured();
  return (
    <main className="login">
      <div className="login-card panel">
        <Brand />
        <h1>Sign in</h1>
        {!ready ? (
          <p className="login-msg crit">Sign-in isn&rsquo;t set up. Add <code>DASHBOARD_ACCOUNTS</code> and <code>SESSION_SECRET</code> to the dashboard&rsquo;s environment (see the README).</p>
        ) : (
          <form method="post" action="/api/login">
            {error && ERRORS[error] && <p className="login-msg crit" role="alert">{ERRORS[error]}</p>}
            <input type="hidden" name="next" value={next ?? '/'} />
            <label><span>Username</span><input name="username" autoComplete="username" required autoFocus /></label>
            <label><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit" className="btn-primary">Sign in</button>
          </form>
        )}
        <p className="mut small">Access depends on your role. Ask an admin if you need an account.</p>
      </div>
    </main>
  );
}
