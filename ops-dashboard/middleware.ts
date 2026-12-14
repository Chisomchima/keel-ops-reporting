import { NextResponse, type NextRequest } from 'next/server';

// Optional password protection. Set DASHBOARD_USER and DASHBOARD_PASSWORD to enable.
// Strongly recommended once deployed: the Run button costs money.
export function middleware(req: NextRequest) {
  const user = process.env.DASHBOARD_USER, pass = process.env.DASHBOARD_PASSWORD;
  if (!user || !pass) return NextResponse.next();
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Basic ')) {
    const [u, ...rest] = atob(auth.slice(6)).split(':');
    if (u === user && rest.join(':') === pass) return NextResponse.next();
  }
  return new NextResponse('Authentication required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Ops Report"' } });
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
