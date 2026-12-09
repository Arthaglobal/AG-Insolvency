import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Invitations (PLT §2): single-use, time-limited, bound to the intended person's verified email.
 * Only a hash of the token is stored; the token itself travels only in the invitation link.
 */

export const INVITATION_DAYS = 7;

export function newInvitationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

export const expiryFrom = (from: Date, days = INVITATION_DAYS) => new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

export const normaliseEmail = (e: string) => e.trim().toLowerCase();

export type AcceptRefusal = 'NOT_FOUND' | 'ALREADY_USED' | 'CANCELLED' | 'EXPIRED' | 'WRONG_PERSON';

export const REFUSAL_MESSAGE: Record<AcceptRefusal, string> = {
  NOT_FOUND: 'This invitation link is not valid. Ask the person who invited you to send a new one.',
  ALREADY_USED: 'This invitation has already been used.',
  CANCELLED: 'This invitation was withdrawn.',
  EXPIRED: 'This invitation has expired. Ask the person who invited you to send a new one.',
  WRONG_PERSON: 'This invitation was sent to a different email. Sign in with the email the invitation was sent to.',
};

/** Whether the signed-in person may accept this invitation now. */
export function acceptCheck(
  inv: { state: 'PENDING' | 'ACCEPTED' | 'CANCELLED'; expiresAt: Date; email: string } | null,
  signedInEmail: string,
  now: Date,
): { ok: true } | { ok: false; reason: AcceptRefusal } {
  if (!inv) return { ok: false, reason: 'NOT_FOUND' };
  if (inv.state === 'ACCEPTED') return { ok: false, reason: 'ALREADY_USED' };
  if (inv.state === 'CANCELLED') return { ok: false, reason: 'CANCELLED' };
  if (inv.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: 'EXPIRED' };
  if (normaliseEmail(inv.email) !== normaliseEmail(signedInEmail)) return { ok: false, reason: 'WRONG_PERSON' };
  return { ok: true };
}
