import { NextRequest, NextResponse } from 'next/server';
import { ACCESS_COOKIE, authConfig, REFRESH_COOKIE } from '../../../lib/auth';
import { AuthResult, idp } from '../../../lib/cognito';
import { cognitoConfigured } from '../../../lib/dev-auth';

export const dynamic = 'force-dynamic';

/** Gets a new access token with the refresh token (valid 12 hours), without signing in again. */
export async function POST(req: NextRequest) {
  if (!cognitoConfigured()) return NextResponse.json({ message: 'Sign in again.' }, { status: 401 });
  const cfg = authConfig();
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refresh) return NextResponse.json({ message: 'Sign in again.' }, { status: 401 });
  try {
    const r = await idp<AuthResult>('InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: refresh } });
    if (!r.AuthenticationResult) throw new Error('no tokens');
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ACCESS_COOKIE, r.AuthenticationResult.AccessToken, {
      httpOnly: true, secure: cfg.secure, sameSite: 'strict', path: '/', maxAge: r.AuthenticationResult.ExpiresIn,
    });
    return res;
  } catch {
    return NextResponse.json({ message: 'Sign in again.' }, { status: 401 });
  }
}
