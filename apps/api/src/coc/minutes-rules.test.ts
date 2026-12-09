import { describe, expect, it } from 'vitest';
import { actionTakenReport, canMoveMinutes, completionProblems, minutesDraft, minutesEditable, needsCorrectionVersion } from './minutes-rules';

// TEST DATA ONLY.
describe('minutes states', () => {
  it('goes draft → review → circulated → authenticated → locked', () => {
    expect(canMoveMinutes('DRAFT', 'IN_REVIEW')).toBe(true);
    expect(canMoveMinutes('IN_REVIEW', 'CIRCULATED')).toBe(true);
    expect(canMoveMinutes('CIRCULATED', 'AUTHENTICATED')).toBe(true);
    expect(canMoveMinutes('AUTHENTICATED', 'LOCKED')).toBe(true);
    expect(canMoveMinutes('DRAFT', 'AUTHENTICATED')).toBe(false);
    expect(canMoveMinutes('LOCKED', 'DRAFT')).toBe(false);
  });
  it('allows editing only a draft, and corrections only by a new version', () => {
    expect(minutesEditable('DRAFT')).toBe(true);
    expect(minutesEditable('CIRCULATED')).toBe(false);
    expect(needsCorrectionVersion('LOCKED')).toBe(true);
    expect(needsCorrectionVersion('DRAFT')).toBe(false);
  });
});

describe('minutes draft', () => {
  const at = (h: string) => new Date(`2026-12-13T${h}:00+05:30`);
  const text = minutesDraft({
    caseName: 'Example Textiles Private Limited (test)', meetingTitle: '3rd meeting', seq: 3, scheduledAt: at('11:00'), heldMode: 'VIDEO', venue: null, chair: 'Test RP',
    attendance: [
      { name: 'Ms A', forParty: 'Bank A (test)', votingShare: '60', joinedAt: at('11:00'), leftAt: at('11:20') },
      { name: 'Ms A', forParty: 'Bank A (test)', votingShare: '60', joinedAt: at('11:25'), leftAt: null },
      { name: 'Mr B', forParty: 'Bank B (test)', votingShare: '40', joinedAt: at('11:05'), leftAt: null },
    ],
    items: [{ seq: 1, title: 'Minutes', wording: 'To confirm.', resolutionClass: null }, { seq: 2, title: 'CIRP costs', wording: 'RESOLVED THAT …', resolutionClass: 'ROUTINE' }],
    outcomes: [{ itemSeq: 2, outcome: 'PASSED', for: '60', against: '40', abstained: '0', notVoted: '0', explanation: 'Passed.' }],
    quorumAtStart: { ok: true, explanation: '100% present.' },
  });
  it('names the meeting and lists each attendee once with all their intervals', () => {
    expect(text).toMatch(/^MINUTES OF THE 3RD MEETING/);
    expect(text.match(/Ms A, for Bank A/g)).toHaveLength(1);
    expect(text).toMatch(/11:00 am–11:20 am, 11:25 am–end|11:00–11:20, 11:25–end/i);
  });
  it('records the vote result for voted items and leaves a place for discussion', () => {
    expect(text).toMatch(/for 60%, against 40%/);
    expect(text).toMatch(/\[Discussion: record the deliberations here\]/);
  });
});

describe('actions and the Action Taken Report', () => {
  const rows = [
    { id: '1', title: 'File Form …', owner: 'Coordinator', dueOn: '2026-12-10', status: 'OPEN' as const, source: 'CoC 3, item 2', evidence: null, completedOn: null },
    { id: '2', title: 'Appoint valuers', owner: 'RP', dueOn: '2026-12-20', status: 'OPEN' as const, source: 'CoC 3, item 4', evidence: null, completedOn: null },
    { id: '3', title: 'Publish Form G', owner: 'RP', dueOn: '2026-12-05', status: 'DONE' as const, source: 'CoC 2, item 3', evidence: 'Newspaper copies', completedOn: '2026-12-04' },
    { id: '4', title: 'Old task', owner: 'RP', dueOn: '2026-12-01', status: 'DROPPED' as const, source: 'CoC 2, item 5', evidence: null, completedOn: null },
  ];
  it('shows open actions with days overdue, most overdue first', () => {
    const r = actionTakenReport(rows, '2026-12-15');
    expect(r.open.map((a) => [a.id, a.overdueDays])).toEqual([['1', 5], ['2', 0]]);
    expect(r.summary).toBe('1 done, 2 open (1 overdue), 1 dropped, as on 2026-12-15.');
  });
  it('does not count work completed after the as-of date', () => {
    expect(actionTakenReport(rows, '2026-12-03').done).toHaveLength(0);
  });
  it('needs evidence to complete when evidence is required', () => {
    expect(completionProblems({ status: 'OPEN', evidenceRequired: true }, '')).toHaveLength(1);
    expect(completionProblems({ status: 'OPEN', evidenceRequired: true }, 'Acknowledgement no. …')).toEqual([]);
    expect(completionProblems({ status: 'DONE', evidenceRequired: false }, null)).toHaveLength(1);
  });
});
