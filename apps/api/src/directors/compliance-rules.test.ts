import { describe, expect, it } from 'vitest';
import { clockSteps, complianceSummary, filingStep, MilestoneIn, milestoneStep, viewProblems, viewState } from './compliance-rules';

const m = (over: Partial<MilestoneIn> = {}): MilestoneIn => ({
  key: 'RES_EOI_PUBLISH', workstream: 'RESOLUTION', title: 'Publish Form G', ref: 'reg. 36A(1)', norm: 'Within 60 days of commencement', modelDueOn: '2025-10-24', caseDueOn: null, status: 'PENDING', doneOn: null, evidence: null, note: null, ...over,
});

describe('process steps', () => {
  it('done on time, done late, overdue, due soon, not applicable', () => {
    expect(milestoneStep(m({ status: 'DONE', doneOn: '2025-10-20', evidence: 'Business Standard 20.10.2025' }), 'R', '2026-01-01')).toMatchObject({ state: 'DONE', lateDays: 0, deviation: null });
    const late = milestoneStep(m({ status: 'DONE', doneOn: '2025-11-03', evidence: 'x' }), 'R', '2026-01-01');
    expect(late).toMatchObject({ state: 'DONE_LATE', lateDays: 10 });
    expect(late.deviation).toContain('10 days after the model date of 2025-10-24');
    expect(milestoneStep(m(), 'R', '2025-11-01')).toMatchObject({ state: 'OVERDUE', lateDays: 8 });
    expect(milestoneStep(m(), 'R', '2025-10-15').state).toBe('DUE_SOON');
    expect(milestoneStep(m(), 'R', '2025-09-01').state).toBe('PENDING');
    expect(milestoneStep(m({ status: 'NOT_APPLICABLE', note: 'No class of creditors' }), 'R', '2026-01-01').deviation).toContain('No class of creditors');
  });
  it('says when done has no evidence or no date, and when the team moved the date', () => {
    expect(milestoneStep(m({ status: 'DONE', doneOn: '2025-10-20' }), 'R', '2026-01-01').deviation).toBe('Recorded as done, without evidence.');
    expect(milestoneStep(m({ status: 'DONE' }), 'R', '2026-01-01').deviation).toContain('date is not recorded');
    expect(milestoneStep(m({ caseDueOn: '2025-11-30' }), 'R', '2025-11-01')).toMatchObject({ state: 'PENDING', deviation: 'The team set a case date of 2025-11-30; the model date is 2025-10-24.' });
  });
});

describe('CIRP clock steps', () => {
  // VRC: ICD 25.08.2025; day 180 = 21.02.2026; day 330 = 21.07.2026.
  const base = { commencement: '2025-08-25', endsOn: '2026-02-21', outerLimitOn: '2026-07-21', warnings: [], entries: [] as never[] };
  it('flags the 180 days passed with no extension order on record', () => {
    const s = clockSteps({ ...base, dayNo: 200 }, '2026-03-13');
    expect(s.find((x) => x.key === 'CLOCK:180')).toMatchObject({ state: 'OVERDUE', lateDays: 20, dueOn: '2026-02-21' });
    expect(s.find((x) => x.key === 'CLOCK:180')!.deviation).toContain('no extension order is on record');
  });
  it('flags the 330-day outer limit passed', () => {
    const s = clockSteps({ ...base, endsOn: '2026-05-22', entries: [{ kind: 'EXTENSION', days: 90, orderRef: 'IA 9/2026', orderDate: '2026-02-10' }], dayNo: 484 }, '2026-12-22');
    expect(s.find((x) => x.key === 'CLOCK:330')).toMatchObject({ state: 'OVERDUE', dueOn: '2026-07-21' });
    expect(s.find((x) => x.key === 'CLOCK:E1')).toMatchObject({ state: 'DONE', doneOn: '2026-02-10', evidence: 'IA 9/2026', deviation: null });
    expect(s.find((x) => x.key === 'CLOCK:180')!.state).toBe('NO_DATE');
  });
  it('flags an extended period that has run out before the outer limit, and excluded days', () => {
    const s = clockSteps({ ...base, endsOn: '2026-04-22', entries: [{ kind: 'EXTENSION', days: 60, orderRef: 'a', orderDate: '2026-02-10' }], dayNo: 250 }, '2026-05-02');
    expect(s.find((x) => x.key === 'CLOCK:END')).toMatchObject({ state: 'OVERDUE', lateDays: 10 });
    const ex = clockSteps({ ...base, endsOn: '2026-03-03', entries: [{ kind: 'EXCLUSION', days: 10, orderRef: 'b', orderDate: '2026-01-10' }], dayNo: 150 }, '2026-01-22');
    expect(ex.find((x) => x.key === 'CLOCK:180')!.dueOn).toBe('2026-03-03');
  });
});

describe('IBBI forms', () => {
  it('filed late, not filed, filed without acknowledgement', () => {
    expect(filingStep({ formCode: 'CP-5', title: 'Monthly', period: '2026-01', dueOn: '2026-02-10', filedOn: '2026-02-20', status: 'FILED', hasAck: true }, '2026-03-01')).toMatchObject({ state: 'DONE_LATE', lateDays: 10 });
    expect(filingStep({ formCode: 'CP-5', title: 'Monthly', period: '2026-02', dueOn: '2026-03-10', filedOn: null, status: 'NOT_STARTED', hasAck: false }, '2026-03-15')).toMatchObject({ state: 'OVERDUE', lateDays: 5 });
    expect(filingStep({ formCode: 'CP-1', title: 'x', period: 'p', dueOn: '2026-03-10', filedOn: '2026-03-01', status: 'FILED', hasAck: false }, '2026-03-15').deviation).toContain('without the IBBI acknowledgement');
  });
  it('summarises', () => {
    const steps = [milestoneStep(m(), 'R', '2025-11-01'), milestoneStep(m({ status: 'DONE', doneOn: '2025-11-03', evidence: 'x' }), 'R', '2026-01-01')];
    expect(complianceSummary(steps)).toEqual({ steps: 2, done: 1, doneLate: 1, overdue: 1, deviations: 2 });
  });
});

describe("a director's view for the minutes", () => {
  it('needs a meeting they had notice of and some text', () => {
    expect(viewProblems({ body: 'I object to the fee.', meetingVisible: true, meetingStatus: 'HELD' })).toEqual([]);
    expect(viewProblems({ body: 'no', meetingVisible: false, meetingStatus: null })).toHaveLength(2);
  });
  it('tells the director where it stands', () => {
    const mins = [{ versionNo: 1, status: 'AUTHENTICATED', circulatedAt: '2026-01-25T00:00:00.000Z', authenticatedAt: '2026-01-28T00:00:00.000Z' }];
    expect(viewState({ status: 'LODGED', lodgedAt: '2026-01-20T00:00:00.000Z', rpNote: null }, mins)).toContain('authenticated after you lodged');
    expect(viewState({ status: 'LODGED', lodgedAt: '2026-01-26T00:00:00.000Z', rpNote: null }, [{ ...mins[0], authenticatedAt: null, status: 'CIRCULATED' }])).toContain('Draft minutes');
    expect(viewState({ status: 'LODGED', lodgedAt: '2026-01-29T00:00:00.000Z', rpNote: null }, mins)).toBe('Lodged with the RP. Waiting for the minutes.');
    expect(viewState({ status: 'MINUTED', lodgedAt: 'x', rpNote: 'Item 4, para 2' }, [])).toContain('Item 4, para 2');
  });
});
