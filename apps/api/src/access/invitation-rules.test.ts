import { describe, expect, it } from 'vitest';
import { acceptCheck, expiryFrom, hashToken, newInvitationToken, sameHash } from './invitation-rules';

const now = new Date('2026-12-05T10:00:00Z');
const pending = { state: 'PENDING' as const, expiresAt: expiryFrom(now), email: 'Counsel@Example.test' };

describe('invitation tokens', () => {
  it('stores only a hash that matches the token', () => {
    const { token, tokenHash } = newInvitationToken();
    expect(token.length).toBeGreaterThan(40);
    expect(tokenHash).not.toContain(token);
    expect(sameHash(hashToken(token), tokenHash)).toBe(true);
    expect(sameHash(hashToken(token + 'x'), tokenHash)).toBe(false);
  });
  it('makes a different token every time', () => {
    expect(newInvitationToken().token).not.toBe(newInvitationToken().token);
  });
});

describe('accepting', () => {
  it('accepts the intended person, ignoring letter case', () => {
    expect(acceptCheck(pending, 'counsel@example.test', now)).toEqual({ ok: true });
  });
  it('refuses another identity', () => {
    expect(acceptCheck(pending, 'someone.else@example.test', now)).toEqual({ ok: false, reason: 'WRONG_PERSON' });
  });
  it('cannot be replayed', () => {
    expect(acceptCheck({ ...pending, state: 'ACCEPTED' }, 'counsel@example.test', now)).toEqual({ ok: false, reason: 'ALREADY_USED' });
  });
  it('expires', () => {
    expect(acceptCheck(pending, 'counsel@example.test', expiryFrom(now, 8))).toEqual({ ok: false, reason: 'EXPIRED' });
  });
  it('refuses an unknown or withdrawn invitation', () => {
    expect(acceptCheck(null, 'a@b.test', now)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(acceptCheck({ ...pending, state: 'CANCELLED' }, 'counsel@example.test', now)).toEqual({ ok: false, reason: 'CANCELLED' });
  });
});
