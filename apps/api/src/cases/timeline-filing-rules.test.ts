import { describe, expect, it } from 'vitest';
import { currentClock, entryProblems, timeline } from './timeline-rules';
import { delay, dueOn, formByCode, monthlyPeriods, tenthOfNextMonth } from './filing-rules';

describe('CIRP clock', () => {
  it('runs 180 days from the day after the commencement date (day 180 = ICD + 180)', () => {
    const t = timeline('2026-11-02', [], '2026-12-06');
    expect(t.endsOn).toBe('2027-05-01');
    expect(t.dayNo).toBe(34);
    expect(t.daysLeft).toBe(146);
    expect(t.totalDays).toBe(180);
    expect(t.outerLimitOn).toBe('2027-09-28');
    expect(t.clocks).toHaveLength(1);
  });
  it('opens a new clock for an extension, starting the day after', () => {
    const t = timeline('2026-11-02', [{ kind: 'EXTENSION', days: 90, orderRef: 'IA 1/2027', orderDate: '2027-04-20' }], '2027-05-03');
    expect(t.clocks[1]).toMatchObject({ startsOn: '2027-05-02', endsOn: '2027-07-30', days: 90 });
    expect(currentClock(t, '2027-05-03').index).toBe(1);
    expect(t.totalDays).toBe(270);
    expect(t.dayNo).toBe(182);
    expect(t.warnings).toEqual([]);
  });
  it('pushes the end out by excluded days and warns beyond the outer limit', () => {
    const t = timeline('2026-11-02', [{ kind: 'EXCLUSION', days: 10, orderRef: 'IA 2', orderDate: '2027-01-01' }], '2026-12-06');
    expect(t.endsOn).toBe('2027-05-11');
    const long = timeline('2026-11-02', [{ kind: 'EXTENSION', days: 90, orderRef: 'a', orderDate: '2027-04-01' }, { kind: 'EXTENSION', days: 90, orderRef: 'b', orderDate: '2027-07-01' }], '2026-12-06');
    expect(long.warnings.length).toBe(2);
  });
  it('checks a new extension entry', () => {
    expect(entryProblems({ kind: 'EXTENSION', days: 60, orderRef: 'IA 5/2027', orderDate: '2027-04-01' })).toEqual([]);
    expect(entryProblems({ kind: 'EXTENSION', days: 0, orderRef: '', orderDate: 'x' })).toHaveLength(3);
  });
});

describe('statutory forms', () => {
  it('sets due dates: 10th of next month, or 7 days', () => {
    expect(tenthOfNextMonth('2026-12-28')).toBe('2027-01-10');
    expect(dueOn(formByCode('CP-1')!, '2026-11-30')).toBe('2026-12-10');
    expect(dueOn(formByCode('CP-3B')!, '2027-06-01')).toBe('2027-06-08');
  });
  it('lists monthly CP-5 periods up to last month', () => {
    expect(monthlyPeriods('2026-11-02', '2027-01-15')).toEqual([{ period: '2026-11', dueOn: '2026-12-10' }, { period: '2026-12', dueOn: '2027-01-10' }]);
  });
  it('computes delay and the late fee', () => {
    expect(delay('2026-12-10', '2026-12-10').fee).toBe(0);
    expect(delay('2026-12-10', '2027-01-20')).toEqual({ days: 41, months: 2, fee: 1000 });
  });
});
