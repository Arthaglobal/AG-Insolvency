import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookies, REFRESH_COOKIE } from '../../../lib/auth';
import { idp } from '../../../lib/cognito';
import { cognitoConfigured, DEV_COOKIE } from '../../../lib/dev-auth';

export const dynamic = 'force-dynamic';

/** Revokes the refresh token and clears the cookies. */
export async function GET(req: NextRequest) {
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  if (cognitoConfigured() && refresh) await idp('RevokeToken', { Token: refresh }).catch(() => undefined); // Sign-out continues even if revocation fails.
  const res = NextResponse.redirect(new URL('/', req.url));
  clearSessionCookies(res);
  res.cookies.set(DEV_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
