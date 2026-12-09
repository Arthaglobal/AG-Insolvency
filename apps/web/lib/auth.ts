import type { NextResponse } from 'next/server';

// Sign-in is the portal's own page (email and password), checked by Cognito from the web server
// (lib/cognito.ts). Tokens never reach browser JavaScript: they live in httpOnly cookies, and the
// API reads the access token from its cookie on the same site.

export const ACCESS_COOKIE = 'agi_access';
export const REFRESH_COOKIE = 'agi_refresh';

export interface AuthConfig {
  domain: string;
  clientId: string;
  appUrl: string;
  secure: boolean;
}

export function authConfig(): AuthConfig {
  const domain = process.env.COGNITO_DOMAIN;
  const clientId = process.env.COGNITO_CLIENT_ID;
  const appUrl = process.env.APP_URL;
  if (!domain || !clientId || !appUrl) {
    throw new Error('Set COGNITO_DOMAIN, COGNITO_CLIENT_ID and APP_URL to enable sign-in.');
  }
  return { domain: domain.replace(/\/$/, ''), clientId, appUrl: appUrl.replace(/\/$/, ''), secure: appUrl.startsWith('https://') };
}

interface Tokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

export function setSessionCookies(res: NextResponse, cfg: AuthConfig, tokens: Tokens) {
  res.cookies.set(ACCESS_COOKIE, tokens.access_token, {
    httpOnly: true, secure: cfg.secure, sameSite: 'strict', path: '/', maxAge: tokens.expires_in,
  });
  if (tokens.refresh_token) {
    res.cookies.set(REFRESH_COOKIE, tokens.refresh_token, {
      httpOnly: true, secure: cfg.secure, sameSite: 'strict', path: '/auth', maxAge: 12 * 60 * 60,
    });
  }
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { path: '/auth', maxAge: 0 });
}
