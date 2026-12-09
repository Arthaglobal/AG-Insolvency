import { NextRequest, NextResponse } from 'next/server';
import { DEV_COOKIE, devAuthEnabled } from './lib/dev-auth';

/** In local development, passes the dev sign-in to the API as the x-user-email header. */
export function middleware(req: NextRequest) {
  const email = devAuthEnabled() ? req.cookies.get(DEV_COOKIE)?.value : undefined;
  if (!email) return NextResponse.next();
  const headers = new Headers(req.headers);
  headers.set('x-user-email', email);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/api/:path*'] };
