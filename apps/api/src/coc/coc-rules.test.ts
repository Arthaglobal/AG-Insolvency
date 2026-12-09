import { describe, expect, it } from 'vitest';
import { fromScaled, parseDecimal, percentOf, toScaled } from '../common/decimal';
import { canMove, clearDaysBetween, missingRecipients, noticeCheck, overlappingIntervals, presentAt, quorumAt, tally } from './meeting-rules';
import { checkRegister, parseCsv } from './register-rules';
import { DRAFT_CIRP_PACK, packProblems, selectPack, SYNTHETIC_PACK } from './rulepack';

// TEST DATA ONLY: synthetic rules (quorum 50%, routine > 50%, special ≥ 70%) and made-up creditors
// with illustrative weights 60 and 40 (PKG-001 §7).

const HEADER = 'party_ref,party_name,category,related_party,representative_email,admitted_amount,voting_share_percent,evidence_ref';
const GOOD = [
  HEADER,
  'FC-A,Bank A (test),FINANCIAL_CREDITOR,N,fc1@bank-a.test,"6,00,00,000.00",60,CLAIM-001',
  'FC-B,Bank B (test),FINANCIAL_CREDITOR,N,fc2@bank-b.test,40000000,40,CLAIM-002',
  'OC-C,Supplier C (test),OPERATIONAL_CREDITOR_REPRESENTATIVE,N,oc@supplier.test,,,',
  'DIR-D,Director D (test),SUSPENDED_DIRECTOR,N,director@debtor.test,,,',
].join('\n');

describe('exact decimals', () => {
  it('reads Indian grouping and refuses messy numbers', () => {
    expect(fromScaled(parseDecimal('6,00,00,000.00', 2)!)).toBe('60000000');
    expect(parseDecimal('12.34567', 4)).toBeNull();
    expect(parseDecimal('12,3', 2)).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });
  it('computes percentages exactly', () => {
    expect(fromScaled(percentOf(toScaled('1'), toScaled('3')))).toBe('33.3333');
    expect(fromScaled(percentOf(toScaled('2'), toScaled('3')))).toBe('66.6667');
  });
});

describe('CSV', () => {
  it('handles quotes, commas and blank lines', () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
  });
});

describe('creditor register', () => {
  it('accepts a clean register', () => {
    const r = checkRegister(GOOD, SYNTHETIC_PACK);
    expect(r.approvable).toBe(true);
    expect(r.totals).toEqual({ votingShare: '100', admittedAmountVoting: '100000000', voters: 2, lines: 4 });
    expect(r.issues).toEqual([]);
  });
  it('rejects duplicate parties, bad emails and totals off 100%', () => {
    const csv = [HEADER, 'FC-A,Bank A,FINANCIAL_CREDITOR,N,fc1@bank-a.test,600,60,X', 'FC-A,Bank A again,FINANCIAL_CREDITOR,N,not-an-email,300,30,Y'].join('\n');
    const r = checkRegister(csv, SYNTHETIC_PACK);
    expect(r.approvable).toBe(false);
    const msgs = r.issues.map((i) => i.message).join(' | ');
    expect(msgs).toMatch(/repeated/);
    expect(msgs).toMatch(/not a valid email/);
    expect(msgs).toMatch(/add up to 90%/);
  });
  it('refuses a vote for a related-party financial creditor and for operational creditors', () => {
    const csv = [HEADER, 'FC-A,Bank A,FINANCIAL_CREDITOR,N,a@a.test,800,80,X', 'FC-R,Related Co,FINANCIAL_CREDITOR,Y,r@r.test,200,20,Y', 'OC,Supplier,OPERATIONAL_CREDITOR_REPRESENTATIVE,N,o@o.test,,5,'].join('\n');
    const r = checkRegister(csv, SYNTHETIC_PACK);
    expect(r.approvable).toBe(false);
    expect(r.issues.filter((i) => i.severity === 'ERROR').map((i) => i.line)).toContain(3);
    expect(r.issues.filter((i) => i.severity === 'ERROR').map((i) => i.line)).toContain(4);
  });
  it('warns when a share does not match the admitted amounts', () => {
    const csv = [HEADER, 'FC-A,Bank A,FINANCIAL_CREDITOR,N,a@a.test,500,60,X', 'FC-B,Bank B,FINANCIAL_CREDITOR,N,b@b.test,500,40,Y'].join('\n');
    const r = checkRegister(csv, SYNTHETIC_PACK);
    expect(r.approvable).toBe(true);
    expect(r.issues.filter((i) => i.severity === 'WARNING')).toHaveLength(2);
  });
  it('reports a missing column', () => {
    const r = checkRegister('party_ref,party_name\nA,B', SYNTHETIC_PACK);
    expect(r.approvable).toBe(false);
    expect(r.issues[0].message).toMatch(/missing/);
  });
});

describe('rule pack selection', () => {
  it('uses the draft CIRP pack for real cases, but it cannot finalise', () => {
    const c = selectPack([SYNTHETIC_PACK, DRAFT_CIRP_PACK], 'CIRP', '2026-12-10');
    expect(c.ok).toBe(true);
    if (c.ok) { expect(c.pack.id).toBe('cirp-coc'); expect(c.finalisable).toBe(false); }
  });
  it('never uses test rules unless asked', () => {
    const c = selectPack([SYNTHETIC_PACK], 'CIRP', '2026-12-10');
    expect(c.ok).toBe(false);
  });
  it('has no pack for liquidation yet', () => {
    const c = selectPack([SYNTHETIC_PACK, DRAFT_CIRP_PACK], 'LIQUIDATION', '2026-12-10');
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toBe('UNSUPPORTED_ROUTE');
  });
  it('validates its own data', () => {
    expect(packProblems(DRAFT_CIRP_PACK)).toEqual([]);
    expect(packProblems({ ...DRAFT_CIRP_PACK, status: 'APPROVED' })).toHaveLength(1);
  });
});

describe('notice', () => {
  const meeting = new Date('2026-12-10T11:00:00+05:30');
  it('counts clear days in IST', () => {
    expect(clearDaysBetween(new Date('2026-12-06T18:00:00+05:30'), meeting)).toBe(3);
  });
  it('accepts full notice, and short notice only once approved', () => {
    expect(noticeCheck(new Date('2026-12-06T09:00:00+05:30'), meeting, SYNTHETIC_PACK, false).kind).toBe('NORMAL');
    const short = noticeCheck(new Date('2026-12-09T09:00:00+05:30'), meeting, SYNTHETIC_PACK, false);
    expect(short.kind).toBe('SHORT');
    expect(short.ok).toBe(false);
    expect(noticeCheck(new Date('2026-12-09T09:00:00+05:30'), meeting, SYNTHETIC_PACK, true).ok).toBe(true);
    expect(noticeCheck(new Date('2026-12-10T05:00:00+05:30'), meeting, SYNTHETIC_PACK, true).kind).toBe('TOO_SHORT');
  });
  it('finds entitled recipients left out of a dispatch', () => {
    const reg = [{ partyRef: 'FC-A', email: 'a@a.test', category: 'FINANCIAL_CREDITOR' }, { partyRef: 'DIR', email: 'd@d.test', category: 'SUSPENDED_DIRECTOR' }, { partyRef: 'X', email: 'x@x.test', category: 'OTHER_INVITEE' }];
    expect(missingRecipients(reg, [{ partyRef: 'FC-A', email: 'A@a.test' }], SYNTHETIC_PACK).map((r) => r.partyRef)).toEqual(['DIR']);
  });
});

describe('attendance and quorum', () => {
  const t = (hhmm: string) => new Date(`2026-12-10T${hhmm}:00+05:30`);
  const ents = [{ id: 'A', votingShare: toScaled('60'), votes: true }, { id: 'B', votingShare: toScaled('40'), votes: true }, { id: 'DIR', votingShare: 0n, votes: false }];
  const intervals = [
    { entitlementId: 'A', joinedAt: t('11:00'), leftAt: t('11:20') },
    { entitlementId: 'A', joinedAt: t('11:25'), leftAt: null }, // reconnection: same person, new interval
    { entitlementId: 'B', joinedAt: t('11:05'), leftAt: null },
    { entitlementId: 'DIR', joinedAt: t('11:00'), leftAt: null },
  ];
  it('treats a reconnection as the same attendee', () => {
    expect([...presentAt(intervals, t('11:30'))].sort()).toEqual(['A', 'B', 'DIR']);
    expect(overlappingIntervals(intervals)).toEqual([]);
  });
  it('recalculates quorum when someone leaves or recuses', () => {
    expect(quorumAt(ents, intervals, t('11:10'), SYNTHETIC_PACK).ok).toBe(true);
    const gap = quorumAt(ents, intervals, t('11:22'), SYNTHETIC_PACK);
    expect(gap.presentShare).toBe('40');
    expect(gap.ok).toBe(false);
    expect(quorumAt(ents, intervals, t('11:30'), SYNTHETIC_PACK, new Set(['A'])).ok).toBe(false);
  });
  it('flags overlapping intervals as a likely duplicate', () => {
    expect(overlappingIntervals([...intervals, { entitlementId: 'B', joinedAt: t('11:10'), leftAt: t('11:15') }])).toEqual(['B']);
  });
});

describe('vote tally', () => {
  const ents = [{ id: 'A', votingShare: toScaled('60'), votes: true }, { id: 'B', votingShare: toScaled('40'), votes: true }, { id: 'DIR', votingShare: 0n, votes: false }];
  const window = { opensAt: new Date('2026-12-10T12:00:00Z'), closesAt: new Date('2026-12-11T12:00:00Z') };
  const after = new Date('2026-12-11T13:00:00Z');
  const at = (h: number) => new Date(Date.UTC(2026, 11, 10, 12 + h));
  const approvedPack = { ...SYNTHETIC_PACK, status: 'APPROVED' as const };
  it('passes a routine resolution with 60% for', () => {
    const r = tally(ents, [{ id: '1', entitlementId: 'A', choice: 'FOR', castAt: at(1), replacesId: null }, { id: '2', entitlementId: 'B', choice: 'AGAINST', castAt: at(2), replacesId: null }], 'ROUTINE', approvedPack, window, after);
    expect(r.outcome).toBe('PASSED');
    expect([r.for, r.against, r.notVoted, r.denominator]).toEqual(['60', '40', '0', '100']);
  });
  it('fails a special resolution with 60% for', () => {
    const r = tally(ents, [{ id: '1', entitlementId: 'A', choice: 'FOR', castAt: at(1), replacesId: null }], 'SPECIAL', approvedPack, window, after);
    expect(r.outcome).toBe('NOT_PASSED');
    expect(r.notVoted).toBe('40');
  });
  it('rejects an ineligible vote and cannot double count a replay', () => {
    const r = tally(ents, [
      { id: '1', entitlementId: 'B', choice: 'FOR', castAt: at(1), replacesId: null },
      { id: '1b', entitlementId: 'B', choice: 'FOR', castAt: at(2), replacesId: null },
      { id: '2', entitlementId: 'DIR', choice: 'FOR', castAt: at(1), replacesId: null },
    ], 'ROUTINE', approvedPack, window, after);
    expect(r.for).toBe('40');
    expect(r.rejected.map((x) => x.ballotId).sort()).toEqual(['1b', '2']);
    expect(r.outcome).toBe('NOT_PASSED');
  });
  it('lets a voter correct a ballot within the window', () => {
    const r = tally(ents, [{ id: '1', entitlementId: 'A', choice: 'AGAINST', castAt: at(1), replacesId: null }, { id: '2', entitlementId: 'A', choice: 'FOR', castAt: at(3), replacesId: '1' }], 'ROUTINE', approvedPack, window, after);
    expect(r.for).toBe('60');
    expect(r.against).toBe('0');
  });
  it('rejects a late ballot', () => {
    const r = tally(ents, [{ id: '1', entitlementId: 'A', choice: 'FOR', castAt: new Date('2026-12-11T12:30:00Z'), replacesId: null }], 'ROUTINE', approvedPack, window, after);
    expect(r.rejected).toHaveLength(1);
  });
  it('holds the outcome for review while the window is open, for an unknown class, or with an unapproved pack', () => {
    expect(tally(ents, [], 'ROUTINE', approvedPack, window, at(2)).outcome).toBe('REVIEW_REQUIRED');
    expect(tally(ents, [], 'NO_SUCH_CLASS', approvedPack, window, after).outcome).toBe('REVIEW_REQUIRED');
    const draft = tally(ents, [{ id: '1', entitlementId: 'A', choice: 'FOR', castAt: at(1), replacesId: null }], 'ROUTINE', SYNTHETIC_PACK, window, after);
    expect(draft.outcome).toBe('REVIEW_REQUIRED');
    expect(draft.explanation).toMatch(/Passed/);
  });
  it('holds the outcome when the denominator is not 100%', () => {
    const bad = [{ id: 'A', votingShare: toScaled('60'), votes: true }];
    expect(tally(bad, [], 'ROUTINE', approvedPack, window, after).review.join(' ')).toMatch(/not 100%/);
  });
});

describe('meeting states', () => {
  it('follows draft → review → approved → issued → in session → held', () => {
    expect(canMove('DRAFT', 'IN_REVIEW')).toBe(true);
    expect(canMove('DRAFT', 'ISSUED')).toBe(false);
    expect(canMove('ISSUED', 'IN_SESSION')).toBe(true);
    expect(canMove('HELD', 'DRAFT')).toBe(false);
  });
});
