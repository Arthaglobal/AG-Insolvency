import { describe, expect, it } from 'vitest';
import { acceptCheck, expiryFrom, hashToken, newInvitationToken, preApprovalStands, sameHash } from './invitation-rules';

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

describe('pre-approval after a handover', () => {
  const APPOINTED = ['IRP', 'RP', 'LIQUIDATOR'];
  const rp = { capacity: 'RP', state: 'ACTIVE', effectiveFrom: new Date('2026-11-01T00:00:00Z'), effectiveTo: null };
  it('stands while the approver is still the appointed professional', () => {
    expect(preApprovalStands([rp], APPOINTED, now)).toBe(true);
  });
  it('lapses once the approver was revoked, ended, or holds only another capacity', () => {
    expect(preApprovalStands([{ ...rp, state: 'REVOKED', effectiveTo: new Date('2026-12-04T00:00:00Z') }], APPOINTED, now)).toBe(false);
    expect(preApprovalStands([{ ...rp, effectiveTo: new Date('2026-12-05T09:00:00Z') }], APPOINTED, now)).toBe(false);
    expect(preApprovalStands([{ ...rp, capacity: 'COORDINATOR' }], APPOINTED, now)).toBe(false);
    expect(preApprovalStands([], APPOINTED, now)).toBe(false);
  });
});
