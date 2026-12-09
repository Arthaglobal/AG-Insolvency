import { describe, expect, it } from 'vitest';
import { appointedRights, canCheck, canMake, defaultRights, mayApproveEntry, mayCheck, readRights, rightsProblems, someoneCanCheck, teamRights, withinDuty } from './rights';

describe('seats and rights (AGCSCM pattern)', () => {
  it('gives a maker seat making but not checking, and a checker seat the reverse', () => {
    expect(canMake(defaultRights('MAKER'), 'MEETINGS')).toBe(true);
    expect(canCheck(defaultRights('MAKER'), 'MEETINGS')).toBe(false);
    expect(canMake(defaultRights('CHECKER'), 'MEETINGS')).toBe(false);
    expect(canCheck(defaultRights('CHECKER'), 'MEETINGS')).toBe(true);
  });
  it('never lets stored rights exceed the seat', () => {
    const stored = { maker: ['MEETINGS'], checker: ['MEETINGS'], download: true };
    expect(teamRights(stored, 'MAKER')).toEqual({ maker: ['MEETINGS'], checker: [], download: true });
    expect(withinDuty(readRights(stored)!, 'NONE')).toEqual({ maker: [], checker: [], download: true });
  });
  it('drops unknown areas from stored rights', () => {
    expect(readRights({ maker: ['MEETINGS', 'NUCLEAR'], checker: ['DOCUMENTS'], download: false })).toEqual({ maker: ['MEETINGS'], checker: [], download: false });
    expect(readRights(null)).toBeNull();
  });
  it('explains rights that clash with the seat', () => {
    expect(rightsProblems({ maker: [], checker: ['MEETINGS'], download: true }, 'MAKER')).toHaveLength(1);
    expect(rightsProblems({ maker: ['MEETINGS'], checker: [], download: true }, 'BOTH')).toEqual([]);
    expect(rightsProblems({ maker: ['MEETINGS'], checker: ['MEETINGS'], download: true }, null)).toHaveLength(1);
    expect(rightsProblems({ maker: ['MEETINGS'], checker: ['MEETINGS'], download: true }, 'BOTH')).toEqual([]);
  });
});

describe('the appointed professional', () => {
  it('does not prepare CoC papers or accounts', () => {
    const r = appointedRights(false);
    for (const a of ['REGISTER', 'MEETINGS', 'MINUTES', 'ACTIONS', 'FILINGS', 'ACCOUNTS'] as const) expect(canMake(r, a)).toBe(false);
    expect(canMake(r, 'CASE')).toBe(true);
    expect(r.checker).toEqual([]);
  });
  it('may also check when the case allows it (one-person practice)', () => {
    expect(canCheck(appointedRights(true), 'MEETINGS')).toBe(true);
  });
});

describe('checking and approving', () => {
  const checker = { userId: 'c', rights: defaultRights('CHECKER') };
  it('refuses checking your own entry or an area you do not check', () => {
    expect(mayCheck(checker, { makerId: 'm', area: 'MEETINGS' }).ok).toBe(true);
    expect(mayCheck(checker, { makerId: 'c', area: 'MEETINGS' }).ok).toBe(false);
    expect(mayCheck({ userId: 'x', rights: defaultRights('MAKER') }, { makerId: 'm', area: 'MEETINGS' }).ok).toBe(false);
  });
  it('approves only checked entries, by the appointed professional, never their own', () => {
    const rp = { userId: 'rp', isAppointed: true, rpMayCheck: false };
    expect(mayApproveEntry(rp, { makerId: 'm', checkedById: 'c' }).ok).toBe(true);
    expect(mayApproveEntry(rp, { makerId: 'm', checkedById: null }).ok).toBe(false);
    expect(mayApproveEntry(rp, { makerId: 'rp', checkedById: 'c' }).ok).toBe(false);
    expect(mayApproveEntry({ ...rp, isAppointed: false }, { makerId: 'm', checkedById: 'c' }).ok).toBe(false);
  });
  it('lets the professional check and approve only in a one-person setting', () => {
    expect(mayApproveEntry({ userId: 'rp', isAppointed: true, rpMayCheck: false }, { makerId: 'm', checkedById: 'rp' }).ok).toBe(false);
    expect(mayApproveEntry({ userId: 'rp', isAppointed: true, rpMayCheck: true }, { makerId: 'm', checkedById: 'rp' }).ok).toBe(true);
  });
  it('knows when nobody else can check', () => {
    const team = [{ userId: 'm', rights: defaultRights('BOTH') }, { userId: 'x', rights: defaultRights('MAKER') }];
    expect(someoneCanCheck(team, 'm', 'MEETINGS')).toBe(false);
    expect(someoneCanCheck([...team, checker], 'm', 'MEETINGS')).toBe(true);
  });
});
