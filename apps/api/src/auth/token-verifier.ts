import { CognitoJwtVerifier } from 'aws-jwt-verify';

/** Checks a sign-in token and returns the Cognito user id ("sub") it was issued to. */
export interface TokenVerifier {
  verify(token: string): Promise<{ sub: string }>;
}

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');

/**
 * Verifies Cognito access tokens: signature against the user pool's public keys, issuer,
 * expiry, token_use = "access" and the web app's client id. MFA is enforced by the user
 * pool (mfa_configuration = ON), so a token exists only after the second factor.
 */
export function createCognitoVerifier(userPoolId: string, clientId: string) {
  return CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'access' });
}

export function cognitoVerifierFromEnv(): TokenVerifier | null {
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  const clientId = process.env.COGNITO_CLIENT_ID;
  if (!userPoolId || !clientId) return null;
  const verifier = createCognitoVerifier(userPoolId, clientId);
  return { verify: async (token) => ({ sub: (await verifier.verify(token)).sub }) };
}
