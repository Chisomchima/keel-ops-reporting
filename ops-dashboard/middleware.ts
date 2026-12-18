import { NextResponse, type NextRequest } from 'next/server';
import { canView, homeView } from '@/lib/access';
import { readSessionToken, SESSION_COOKIE } from '@/lib/session';
import { parseView, viewHref } from '@/lib/views';

// Every page and API route needs a signed-in account. What each role may see is checked
// again where the data is read (app/page.tsx and the API routes), not only here.
const PUBLIC = new Set(['/login', '/api/login', '/api/logout', '/icon.svg']);

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.has(pathname)) return NextResponse.next();
  const session = await readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    // A view this role can't open: send them to their own view before anything renders
    const view = req.nextUrl.searchParams.get('view');
    if (pathname === '/' && view && !canView(session.role, parseView(view))) {
      const run = req.nextUrl.searchParams.get('run');
      return NextResponse.redirect(new URL(viewHref(run && /^[0-9a-f-]{36}$/i.test(run) ? run : undefined, homeView(session.role)), req.url));
    }
    return NextResponse.next();
  }
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const url = new URL('/login', req.url);
  if (pathname !== '/' || search) url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

// Illustrations are public decoration (the sign-in page needs one before anyone is signed in)
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|illustrations/).*)'] };
