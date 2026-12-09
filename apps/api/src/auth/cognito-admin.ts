import {
  AdminCreateUserCommand, AdminDisableUserCommand, AdminEnableUserCommand, AdminGetUserCommand,
  CognitoIdentityProviderClient, UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';

/**
 * Cognito user administration. When no user pool is configured (local development), these do
 * nothing and return null: users then sign in with the development sign-in only.
 */
function pool() {
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  if (!userPoolId) return null;
  return { userPoolId, client: new CognitoIdentityProviderClient({ region: userPoolId.split('_')[0] }) };
}

export const cognitoConfigured = () => Boolean(process.env.COGNITO_USER_POOL_ID);

/**
 * Creates the Cognito login (Cognito emails a temporary password; at first sign-in the person sets
 * a password and an authenticator app) and returns its user id. An existing login is reused.
 */
export async function inviteCognitoUser(email: string, name: string): Promise<{ sub: string; invited: boolean } | null> {
  const p = pool();
  if (!p) return null;
  const subOf = (attrs?: { Name?: string; Value?: string }[]) => attrs?.find((a) => a.Name === 'sub')?.Value;
  try {
    const existing = await p.client.send(new AdminGetUserCommand({ UserPoolId: p.userPoolId, Username: email }));
    const sub = subOf(existing.UserAttributes);
    if (sub) return { sub, invited: false };
  } catch (err) {
    if (!(err instanceof UserNotFoundException)) throw err;
  }
  const created = await p.client.send(new AdminCreateUserCommand({
    UserPoolId: p.userPoolId,
    Username: email,
    DesiredDeliveryMediums: ['EMAIL'],
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'email_verified', Value: 'true' },
      { Name: 'name', Value: name },
    ],
  }));
  const sub = subOf(created.User?.Attributes);
  if (!sub) throw new Error('Cognito did not return the new user id.');
  return { sub, invited: true };
}

/** Blocks or restores sign-in at Cognito as well, so a disabled person cannot get new tokens. */
export async function setCognitoUserEnabled(email: string, enabled: boolean) {
  const p = pool();
  if (!p) return;
  const Command = enabled ? AdminEnableUserCommand : AdminDisableUserCommand;
  await p.client.send(new Command({ UserPoolId: p.userPoolId, Username: email }));
}
