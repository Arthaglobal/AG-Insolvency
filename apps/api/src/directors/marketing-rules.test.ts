import { describe, expect, it } from 'vitest';
import { confidentialKeys, marketingView, RoundIn, roundChecks, roundProblems } from './marketing-rules';

const r = (over: Partial<RoundIn> = {}): RoundIn => ({
  id: 'r1', seq: 1, formGIssuedOn: '2025-10-10', eoiLastDate: '2025-10-25', eoiCount: 4, provisionalListOn: '2025-11-04', finalListOn: '2025-11-19', rfrpIssuedOn: '2025-11-24', plansDueOn: '2026-02-15',
  plansDueHistory: [{ from: null, to: '2026-02-15', changedOn: '2025-11-24', reason: null }], reason: null, ...over,
});
const base = { commencement: '2025-08-25', plansReceivedOn: [], votes: [], milestones: {}, today: '2026-04-01' };

describe('marketing milestones', () => {
  it('shows Form G and re-issues, and says how often it was issued and the plan date moved (VRC pattern)', () => {
    const v = marketingView({ ...base, rounds: [
      r({ id: 'a', seq: 1, eoiCount: 0, plansDueOn: null, plansDueHistory: [] }),
      r({ id: 'b', seq: 2, formGIssuedOn: '2025-11-20', eoiLastDate: '2025-12-05', provisionalListOn: null, finalListOn: null, rfrpIssuedOn: null, plansDueOn: null, plansDueHistory: [], reason: 'No EOI received' }),
      r({ id: 'c', seq: 3, formGIssuedOn: '2025-12-15', eoiLastDate: '2025-12-30', provisionalListOn: '2026-01-05', finalListOn: '2026-01-15', rfrpIssuedOn: '2026-01-16', plansDueOn: '2026-03-10', plansDueHistory: [{ from: null, to: '2026-02-20', changedOn: '2026-01-16', reason: null }, { from: '2026-02-20', to: '2026-03-10', changedOn: '2026-02-18', reason: 'CoC decision' }], reason: 'Too few EOIs' }),
    ] });
    expect(v.rounds.map((x) => x.label)).toEqual(['Form G', 'Form G re-issued (first re-issue)', 'Form G re-issued (second re-issue)']);
    expect(v.observations).toContain('Form G has been issued 3 times.');
    expect(v.observations).toContain('The last date for plans has moved once: 2026-02-20 to 2026-03-10.');
    expect(v.observations.some((o) => o.includes('(2026-03-10) has passed and no plan'))).toBe(true);
    expect(v.observations).toContain('Form G: No expression of interest was received.');
  });
  it('counts plans received by date only and gives the CoC voting date', () => {
    const v = marketingView({ ...base, rounds: [r()], plansReceivedOn: ['2026-02-14', '2026-02-10'], votes: [{ opensAt: '2026-03-01T04:30:00.000Z', closesAt: '2026-03-05T12:30:00.000Z', status: 'CONFIRMED', meetingSeq: 9 }] });
    expect(v.plansReceived).toEqual({ count: 2, dates: ['2026-02-10', '2026-02-14'] });
    expect(v.cocVoteOn).toBe('2026-03-01');
    expect(v.votes[0].outcomeConfirmed).toBe(true);
  });
  it('falls back to the process plan when no round is recorded', () => {
    const v = marketingView({ ...base, rounds: [], milestones: { RES_EOI_PUBLISH: '2025-10-10', RES_PLANS_DUE: '2026-02-15' } });
    expect(v.fromPlan).toBe(true);
    expect(v.rounds[0]).toMatchObject({ formGIssuedOn: '2025-10-10', plansDueOn: '2026-02-15' });
  });
  it('never carries a confidential field', () => {
    const v = marketingView({ ...base, rounds: [r()], plansReceivedOn: ['2026-02-14'], votes: [{ opensAt: '2026-03-01T04:30:00.000Z', closesAt: '2026-03-05T12:30:00.000Z', status: 'OPEN', meetingSeq: 9 }] });
    expect(confidentialKeys(v)).toEqual([]);
    expect(confidentialKeys({ plans: [{ planValue: '1', applicantName: 'X' }], fairValue: 2 })).toEqual(['.plans[0].planValue', '.plans[0].applicantName', '.fairValue']);
  });
});

describe('round checks and entry', () => {
  it('compares with the regulations', () => {
    expect(roundChecks(r(), '2025-08-25')).toEqual([]);
    const c = roundChecks(r({ formGIssuedOn: '2025-11-10', eoiLastDate: '2025-11-20', provisionalListOn: '2025-12-05', finalListOn: '2025-12-30', rfrpIssuedOn: '2026-01-01', plansDueOn: '2026-01-20' }), '2025-08-25');
    expect(c).toHaveLength(5);
  });
  it('checks order of dates and the reason for a re-issue', () => {
    expect(roundProblems(r())).toEqual([]);
    expect(roundProblems({ seq: 2, formGIssuedOn: '2025-10-10', eoiLastDate: '2025-10-01', eoiCount: -1 })).toHaveLength(3);
  });
});
