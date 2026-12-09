import { describe, expect, it } from 'vitest';
import { can, canSee, canUploadTo, chooseAssignment, grantProblems, inForce, mayApprove, needsApproval } from './capacities';

// Test data only: made-up ids.
const P1 = 'party-1';
const P2 = 'party-2';

describe('capability matrix', () => {
  it('gives the appointed professional every capability', () => {
    expect(can('RP', 'ACCESS_APPROVE')).toBe(true);
    expect(can('IRP', 'AUDIT_VIEW')).toBe(true);
  });
  it('lets a coordinator prepare but not approve access or CoC papers', () => {
    expect(can('COORDINATOR', 'ACCESS_PROPOSE')).toBe(true);
    expect(can('COORDINATOR', 'ACCESS_APPROVE')).toBe(false);
    expect(can('COORDINATOR', 'COC_PREPARE')).toBe(true);
    expect(can('COORDINATOR', 'COC_APPROVE')).toBe(false);
    expect(can('RP', 'COC_APPROVE')).toBe(true);
  });
  it('keeps creditors and directors to viewing', () => {
    for (const c of ['FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'RESOLUTION_APPLICANT'] as const) {
      expect(can(c, 'CASE_VIEW')).toBe(true);
      expect(can(c, 'CASE_EDIT')).toBe(false);
      expect(can(c, 'DOC_UPLOAD')).toBe(false);
    }
  });
});

describe('visibility', () => {
  const creditor1 = { capacity: 'FINANCIAL_CREDITOR' as const, representedPartyId: P1 };
  const counselFor2 = { capacity: 'COUNSEL' as const, representedPartyId: P2 };
  it('hides team papers from participants', () => {
    expect(canSee(creditor1, { audience: 'TEAM', partyId: null })).toBe(false);
    expect(canSee({ capacity: 'COORDINATOR', representedPartyId: null }, { audience: 'TEAM', partyId: null })).toBe(true);
  });
  it('shows participant papers to everyone on the case', () => {
    expect(canSee(creditor1, { audience: 'PARTICIPANTS', partyId: null })).toBe(true);
  });
  it("keeps one party's workspace from another party's counsel", () => {
    expect(canSee(counselFor2, { audience: 'PARTY', partyId: P1 })).toBe(false);
    expect(canSee(counselFor2, { audience: 'PARTY', partyId: P2 })).toBe(true);
  });
  it('lets counsel file only into their own party workspace', () => {
    expect(canUploadTo(counselFor2, { audience: 'PARTY', partyId: P2 })).toBe(true);
    expect(canUploadTo(counselFor2, { audience: 'PARTY', partyId: P1 })).toBe(false);
    expect(canUploadTo(counselFor2, { audience: 'PARTICIPANTS', partyId: null })).toBe(false);
  });
});

describe('grants', () => {
  it('requires a party for party-bound capacities and authority for all', () => {
    expect(grantProblems({ capacity: 'COUNSEL', representedPartyId: null, authorityNote: 'Vakalatnama dated 1 Dec' })).toHaveLength(1);
    expect(grantProblems({ capacity: 'COORDINATOR', representedPartyId: null, authorityNote: '' })).toHaveLength(1);
    expect(grantProblems({ capacity: 'FINANCIAL_CREDITOR', representedPartyId: P1, authorityNote: 'Board resolution' })).toEqual([]);
  });
  it("sends a coordinator's proposal for approval but not the RP's", () => {
    expect(needsApproval('COORDINATOR')).toBe(true);
    expect(needsApproval('RP')).toBe(false);
  });
  it('never lets someone approve their own proposal', () => {
    expect(mayApprove({ userId: 'u1', capacity: 'RP' }, { proposedById: 'u1' }).ok).toBe(false);
    expect(mayApprove({ userId: 'u1', capacity: 'RP' }, { proposedById: 'u2' }).ok).toBe(true);
    expect(mayApprove({ userId: 'u3', capacity: 'COORDINATOR' }, { proposedById: 'u2' }).ok).toBe(false);
  });
});

describe('choosing the acting capacity', () => {
  const rp = { id: 'a1', capacity: 'RP' as const, representedPartyId: null };
  const counsel = { id: 'a2', capacity: 'COUNSEL' as const, representedPartyId: P1 };
  it('uses the only assignment', () => {
    expect(chooseAssignment([rp], undefined)).toEqual({ ok: true, assignment: rp });
  });
  it('refuses to guess between several', () => {
    const r = chooseAssignment([rp, counsel], undefined);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('CAPACITY_REQUIRED');
  });
  it('accepts a capacity name or assignment id', () => {
    expect(chooseAssignment([rp, counsel], 'counsel')).toEqual({ ok: true, assignment: counsel });
    expect(chooseAssignment([rp, counsel], 'a1')).toEqual({ ok: true, assignment: rp });
  });
  it('refuses a capacity the person does not hold', () => {
    const r = chooseAssignment([rp], 'LIQUIDATOR');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('CAPACITY_NOT_HELD');
  });
  it('refuses with no assignment at all', () => {
    const r = chooseAssignment([], undefined);
    expect(r.ok).toBe(false);
  });
});

describe('in force', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  it('respects state and dates', () => {
    expect(inForce({ state: 'ACTIVE', effectiveFrom: new Date('2026-12-01'), effectiveTo: null }, now)).toBe(true);
    expect(inForce({ state: 'ACTIVE', effectiveFrom: new Date('2026-12-06'), effectiveTo: null }, now)).toBe(false);
    expect(inForce({ state: 'ACTIVE', effectiveFrom: new Date('2026-12-01'), effectiveTo: new Date('2026-12-05T09:00:00Z') }, now)).toBe(false);
    expect(inForce({ state: 'REVOKED', effectiveFrom: new Date('2026-12-01'), effectiveTo: null }, now)).toBe(false);
  });
});
