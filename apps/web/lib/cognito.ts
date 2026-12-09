// Cognito's user-pool API, called from the web server only (never from the browser): sign-in with
// email and password, the first-sign-in new password, an authenticator code where the user has one,
// forgotten passwords, token refresh and sign-out. Only the public app client is used, so no AWS
// credentials are needed. An OTP step can be added later as one more challenge here.
import { authConfig } from './auth';

export interface CognitoError { code: string; message: string }

const region = () => authConfig().domain.match(/\.auth\.([a-z0-9-]+)\.amazoncognito\.com/)?.[1] ?? process.env.AWS_REGION ?? 'ap-south-1';

export async function idp<T>(action: 'InitiateAuth' | 'RespondToAuthChallenge' | 'ForgotPassword' | 'ConfirmForgotPassword' | 'RevokeToken', body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://cognito-idp.${region()}.amazonaws.com/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': `AWSCognitoIdentityProviderService.${action}` },
    body: JSON.stringify({ ClientId: authConfig().clientId, ...body }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = String((json as { __type?: string }).__type ?? 'Error').split('#').pop()!;
    throw { code, message: (json as { message?: string }).message ?? 'Sign-in failed.' } satisfies CognitoError;
  }
  return json as T;
}

export interface AuthResult {
  AuthenticationResult?: { AccessToken: string; RefreshToken?: string; ExpiresIn: number };
  ChallengeName?: string;
  Session?: string;
  ChallengeParameters?: Record<string, string>;
}

/** What a person is told for each Cognito refusal (never whether an account exists). */
export function signInMessage(e: CognitoError) {
  switch (e.code) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return /expired|session/i.test(e.message) ? 'That took too long. Sign in again.' : 'The email or password is not right.';
    case 'PasswordResetRequiredException':
      return 'Your password has to be reset. Use "Forgot password?".';
    case 'InvalidPasswordException':
      return 'Choose a stronger password: at least 12 characters with upper and lower case letters, a number and a symbol.';
    case 'CodeMismatchException':
      return 'That code is not right.';
    case 'ExpiredCodeException':
      return 'That code has expired. Ask for a new one.';
    case 'LimitExceededException':
    case 'TooManyRequestsException':
      return 'Too many attempts. Wait a few minutes and try again.';
    default:
      return 'Sign-in did not complete. Try again.';
  }
}
