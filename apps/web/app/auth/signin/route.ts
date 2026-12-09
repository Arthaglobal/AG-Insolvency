import { NextRequest, NextResponse } from 'next/server';
import { authConfig, setSessionCookies } from '../../../lib/auth';
import { AuthResult, CognitoError, idp, signInMessage } from '../../../lib/cognito';
import { cognitoConfigured, DEV_COOKIE, devAuthEnabled, devQuickUsers } from '../../../lib/dev-auth';

export const dynamic = 'force-dynamic';

/** Holds Cognito's session between the password and a further step (new password, code), never readable by scripts. */
const CHALLENGE_COOKIE = 'agi_challenge';

type Body = { step?: 'password' | 'new-password' | 'code' | 'forgot' | 'reset' | 'as'; email?: string; password?: string; newPassword?: string; code?: string };

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

/**
 * Sign-in with the email as user name and a password. Steps, as Cognito asks for them:
 * "password"; then "new-password" the first time (after the temporary password from the invitation);
 * then "code" only for someone who has set up an authenticator. "forgot" and "reset" reset a
 * forgotten password with the code Cognito emails. An OTP step will be added here later.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Body;
  const email = (b.email ?? '').trim().toLowerCase();

  // Local development: the email signs in, if the password is the one in DEV_PASSWORD.
  if (!cognitoConfigured()) {
    if (!devAuthEnabled()) return fail('Sign-in is not configured on this server.', 503);
    // One click as a listed test account (DEV_QUICK_USERS), on a developer's PC only.
    if (b.step === 'as') {
      if (!devQuickUsers().some((u) => u.email === email)) return fail('That is not one of the test accounts for this PC.', 403);
      const res = NextResponse.json({ done: true });
      res.cookies.set(DEV_COOKIE, email, { httpOnly: true, sameSite: 'lax', path: '/' });
      return res;
    }
    if (!process.env.DEV_PASSWORD) return fail('Set DEV_PASSWORD in apps/web/.env.local to sign in locally.', 503);
    if (!email || b.password !== process.env.DEV_PASSWORD) return fail('The email or password is not right.', 401);
    const res = NextResponse.json({ done: true });
    res.cookies.set(DEV_COOKIE, email, { httpOnly: true, sameSite: 'lax', path: '/' });
    return res;
  }

  const cfg = authConfig();
  const finish = (r: AuthResult) => {
    if (r.AuthenticationResult) {
      const res = NextResponse.json({ done: true });
      setSessionCookies(res, cfg, { access_token: r.AuthenticationResult.AccessToken, refresh_token: r.AuthenticationResult.RefreshToken, expires_in: r.AuthenticationResult.ExpiresIn });
      res.cookies.set(CHALLENGE_COOKIE, '', { path: '/auth', maxAge: 0 });
      return res;
    }
    const next = r.ChallengeName === 'NEW_PASSWORD_REQUIRED' ? 'new-password' : r.ChallengeName === 'SOFTWARE_TOKEN_MFA' ? 'code' : null;
    if (!next || !r.Session) return fail('This account needs a sign-in step this page does not offer yet. Contact your administrator.', 409);
    const res = NextResponse.json({ next });
    res.cookies.set(CHALLENGE_COOKIE, JSON.stringify({ session: r.Session, email: r.ChallengeParameters?.USER_ID_FOR_SRP ?? email }), {
      httpOnly: true, secure: cfg.secure, sameSite: 'strict', path: '/auth', maxAge: 300,
    });
    return res;
  };
  const challenge = (): { session: string; email: string } | null => {
    try { return JSON.parse(req.cookies.get(CHALLENGE_COOKIE)?.value ?? 'null'); } catch { return null; }
  };

  try {
    switch (b.step ?? 'password') {
      case 'password':
        if (!email || !b.password) return fail('Enter your email and password.');
        return finish(await idp<AuthResult>('InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email, PASSWORD: b.password } }));
      case 'new-password': {
        const c = challenge();
        if (!c) return fail('That took too long. Sign in again.', 401);
        if (!b.newPassword) return fail('Choose a new password.');
        return finish(await idp<AuthResult>('RespondToAuthChallenge', { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: c.session, ChallengeResponses: { USERNAME: c.email, NEW_PASSWORD: b.newPassword } }));
      }
      case 'code': {
        const c = challenge();
        if (!c) return fail('That took too long. Sign in again.', 401);
        return finish(await idp<AuthResult>('RespondToAuthChallenge', { ChallengeName: 'SOFTWARE_TOKEN_MFA', Session: c.session, ChallengeResponses: { USERNAME: c.email, SOFTWARE_TOKEN_MFA_CODE: (b.code ?? '').trim() } }));
      }
      case 'forgot':
        if (!email) return fail('Enter your email.');
        await idp('ForgotPassword', { Username: email });
        return NextResponse.json({ next: 'reset' });
      case 'reset':
        if (!email || !b.code || !b.newPassword) return fail('Enter the code from the email and a new password.');
        await idp('ConfirmForgotPassword', { Username: email, ConfirmationCode: b.code.trim(), Password: b.newPassword });
        return NextResponse.json({ next: 'password', message: 'Password changed. Sign in with the new password.' });
      default:
        return fail('Unknown step.');
    }
  } catch (e) {
    const err = e as CognitoError;
    // A forgotten-password request never reveals whether the email has an account.
    if (b.step === 'forgot' && (err.code === 'UserNotFoundException' || err.code === 'NotAuthorizedException')) return NextResponse.json({ next: 'reset' });
    return fail(signInMessage(err), err.code === 'NotAuthorizedException' ? 401 : 400);
  }
}
