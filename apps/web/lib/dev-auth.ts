// Local development only: sign in as a seeded user without Cognito. The web app forwards the
// chosen email to the API as x-user-email (middleware.ts), which the API accepts only when its own
// DEV_AUTH=true on a machine marked AGI_MACHINE=development. Both apps need that marker too
// (AGI_MACHINE=development in apps/web/.env.local and apps/api/.env), and both are off in production builds.

export const DEV_COOKIE = 'agi_dev_email';

export function devAuthEnabled() {
  return process.env.DEV_AUTH === 'true'
    && process.env.AGI_MACHINE?.trim().toLowerCase() === 'development'
    && process.env.NODE_ENV !== 'production';
}

export interface QuickUser { label: string; email: string }

/**
 * Test accounts for one-click sign-in on a developer's PC, from DEV_QUICK_USERS in apps/web/.env.local
 * ("Admin=a@x.com;Maker=b@x.com;Checker=c@x.com"). Only with local sign-in (never with Cognito).
 */
/** Test accounts added after a PC's .env.local was made; shown too, unless already listed. */
const LATER_TEST_USERS: QuickUser[] = [
  { label: 'Director E', email: 'director2@debtor.test' },
  { label: 'Resolution applicant', email: 'ra@bidder.test' },
];

export function devQuickUsers(): QuickUser[] {
  if (!devAuthEnabled() || cognitoConfigured()) return [];
  const listed = (process.env.DEV_QUICK_USERS ?? '').split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
    const at = p.indexOf('=');
    return { label: p.slice(0, at).trim(), email: p.slice(at + 1).trim().toLowerCase() };
  }).filter((u) => u.label && u.email.includes('@'));
  return [...listed, ...LATER_TEST_USERS.filter((u) => !listed.some((l) => l.email === u.email))];
}

export function cognitoConfigured() {
  return Boolean(process.env.COGNITO_DOMAIN && process.env.COGNITO_CLIENT_ID && process.env.APP_URL);
}
