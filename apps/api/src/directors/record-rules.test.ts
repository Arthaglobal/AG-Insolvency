import { describe, expect, it } from 'vitest';
import { handoverProblems, handoverState, lookbackWindows, tenureProblems, transactionWindow, unregisteredApplications, yearsBefore } from './record-rules';

describe('look-back windows (VRC: ICD 25.08.2025, tenure from March 2024)', () => {
  const w = lookbackWindows('2025-08-25', { from: '2024-03-01', to: null });
  const by = (s: string) => w.find((x) => x.section === s)!;
  it('s.43 and s.45: 1 year for others, 2 years for related parties, to the day before the ICD', () => {
    expect(by('43').others).toEqual({ from: '2024-08-25', to: '2025-08-24' });
    expect(by('43').related).toEqual({ from: '2023-08-25', to: '2025-08-24' });
    expect(by('45').related).toEqual({ from: '2023-08-25', to: '2025-08-24' });
  });
  it('s.50: 2 years; ss.49 and 66: no fixed window', () => {
    expect(by('50').others).toEqual({ from: '2023-08-25', to: '2025-08-24' });
    expect(by('49')).toMatchObject({ noFixedWindow: true, others: null, related: null });
    expect(by('66').noFixedWindow).toBe(true);
  });
  it('places the whole tenure before the ICD inside the related-party windows', () => {
    expect(by('43').tenureInside).toEqual({ from: '2024-03-01', to: '2025-08-24' });
    expect(by('43').text).toContain('(all of it)');
    expect(by('66').tenureInside).toEqual({ from: '2024-03-01', to: '2025-08-24' });
    expect(by('43').text).toContain('legal reviewer');
  });
  it('clips a tenure that began before the window, and one that ended before it', () => {
    expect(lookbackWindows('2025-08-25', { from: '2015-01-01', to: '2024-12-31' }).find((x) => x.section === '43')!.tenureInside).toEqual({ from: '2023-08-25', to: '2024-12-31' });
    const old = lookbackWindows('2025-08-25', { from: '2015-01-01', to: '2022-06-30' }).find((x) => x.section === '43')!;
    expect(old.tenureInside).toBeNull();
    expect(old.text).toContain('None of your tenure');
  });
  it('handles 29 February', () => {
    expect(yearsBefore('2028-02-29', 1)).toBe('2027-02-28');
    expect(yearsBefore('2025-08-25', 2)).toBe('2023-08-25');
  });
});

describe('transactions against the windows', () => {
  const w = lookbackWindows('2025-08-25', null);
  it('2022 transactions sit outside ss.43 and 45, not outside s.66', () => {
    expect(transactionWindow({ kind: 'PREFERENTIAL', relatedParty: true, transactionOn: '2022-05-10' }, w).inside).toBe(false);
    expect(transactionWindow({ kind: 'PREFERENTIAL', relatedParty: true, transactionOn: '2022-05-10' }, w).text).toContain('s.49 or s.66');
    expect(transactionWindow({ kind: 'FRAUDULENT', relatedParty: false, transactionOn: '2022-05-10' }, w).inside).toBe(true);
    expect(transactionWindow({ kind: 'UNDERVALUED', relatedParty: false, transactionOn: '2024-01-10' }, w).inside).toBe(false);
    expect(transactionWindow({ kind: 'UNDERVALUED', relatedParty: true, transactionOn: '2024-01-10' }, w).inside).toBe(true);
    expect(transactionWindow({ kind: 'EXTORTIONATE', relatedParty: false, transactionOn: null }, w).inside).toBeNull();
  });
});

describe('tenure, hand-over and applications', () => {
  it('checks tenure', () => {
    expect(tenureProblems({ from: '2024-03-01', to: null }, '2025-08-25')).toEqual([]);
    expect(tenureProblems({ from: '2026-03-01', to: '2025-01-01' }, '2025-08-25')).toHaveLength(2);
  });
  it('needs a date or a reason, not both', () => {
    expect(handoverProblems({ item: 'Books of account', handedOverOn: '2025-09-02', notHandedReason: null })).toEqual([]);
    expect(handoverProblems({ item: 'Mail', handedOverOn: null, notHandedReason: 'Held under O.S. 206/2023' })).toEqual([]);
    expect(handoverProblems({ item: 'Mail', handedOverOn: null, notHandedReason: null })).toHaveLength(1);
    expect(handoverProblems({ item: 'x', handedOverOn: '2025-09-02', notHandedReason: 'because' })).toHaveLength(2);
    expect(handoverState({ handedOverOn: '2025-09-02', rpAcknowledgedOn: null })).toBe('AWAITING_ACK');
    expect(handoverState({ handedOverOn: null, rpAcknowledgedOn: null })).toBe('NOT_HANDED_OVER');
  });
  it('finds filed applications missing from the IA register', () => {
    const t = [{ id: 't1', kind: 'PREFERENTIAL', status: 'APPLICATION_FILED', applicationRef: 'IA No. 12/2026', applicationOn: '2026-03-01' }, { id: 't2', kind: 'UNDERVALUED', status: 'APPLICATION_FILED', applicationRef: 'IA 40/2026', applicationOn: null }, { id: 't3', kind: 'UNDERVALUED', status: 'UNDER_REVIEW', applicationRef: null, applicationOn: null }];
    expect(unregisteredApplications(t, ['IA no 12/2026']).map((x) => x.transactionId)).toEqual(['t2']);
  });
});
