import { describe, expect, it } from 'vitest';
import { admissionMeans, checklistFor, cpKey, limitationLastDay, petitionProblems, roleFits, rupeesToPaise, sideOf, signals } from './petition-rules';

describe('petition identity', () => {
  it('treats spelling variants of a CP number as one petition', () => {
    expect(cpKey('CP (IB) No. 321/7/HDB/2026')).toBe(cpKey('cp(ib)-321/7/HDB/2026'));
    expect(cpKey('CP (IB) No. 321/7/HDB/2026')).not.toBe(cpKey('CP (IB) No. 322/7/HDB/2026'));
  });
  it('checks a new petition', () => {
    expect(petitionProblems({ bench: 'NCLT Hyderabad', cpNumber: 'CP (IB) No. 1/7/HDB/2026', section: '7', applicantName: 'Bank A', debtorName: 'X Ltd' })).toEqual([]);
    expect(petitionProblems({ bench: 'N', cpNumber: 'CP', section: '8', applicantName: '', debtorName: '' }).length).toBe(5);
  });
});

describe('sides and roles', () => {
  it('puts each role on its side', () => {
    expect(sideOf('APPLICANT_FC')).toBe('APPLICANT');
    expect(sideOf('COUNSEL_DEBTOR')).toBe('RESPONDENT');
    expect(sideOf('OBSERVER_FC')).toBe('OBSERVER');
  });
  it('matches applicant roles to the section', () => {
    expect(roleFits('7', 'APPLICANT_FC')).toBe(true);
    expect(roleFits('9', 'APPLICANT_FC')).toBe(false);
    expect(roleFits('9', 'APPLICANT_OC')).toBe(true);
  });
});

describe('checklists', () => {
  it('gives an operational creditor the demand-notice steps', () => {
    expect(checklistFor('9', 'APPLICANT_OC').map((i) => i.key)).toContain('demand-notice');
    expect(checklistFor('7', 'APPLICANT_FC').map((i) => i.key)).toContain('irp-consent');
  });
  it('shows the pre-existing dispute defence only against s.9 petitions', () => {
    expect(checklistFor('9', 'CORPORATE_DEBTOR').map((i) => i.key)).toContain('dispute-record');
    expect(checklistFor('7', 'COUNSEL_DEBTOR').map((i) => i.key)).not.toContain('dispute-record');
  });
  it('explains admission to each side', () => {
    expect(admissionMeans('CORPORATE_DEBTOR').join(' ')).toMatch(/Moratorium/);
    expect(admissionMeans('PROPOSED_IRP').join(' ')).toMatch(/public announcement/);
  });
});

describe('limitation', () => {
  it('is three years from default outside the excluded window', () => {
    expect(limitationLastDay('2023-06-10')).toBe('2026-06-09');
  });
  it('adds the excluded window when the period ran into it', () => {
    // 2018-01-01 + 3y - 1 = 2020-12-31, inside the window; 716 excluded days are added back.
    expect(limitationLastDay('2018-01-01')).toBe('2022-12-17');
  });
  it('starts from 1 March 2022 for a default inside the window', () => {
    expect(limitationLastDay('2021-06-30')).toBe('2025-02-28');
  });
});

describe('signals', () => {
  it('flags a time-barred application', () => {
    const s = signals('7', { defaultDate: '2019-01-15', filedOn: '2026-10-20' }, '2026-12-07');
    expect(s.find((x) => x.key === 'limitation')?.state).toBe('BAR');
  });
  it('flags the s.10A period', () => {
    expect(signals('7', { defaultDate: '2020-06-01' }, '2026-12-07').find((x) => x.key === 's10a')?.state).toBe('BAR');
  });
  it('flags a dispute raised before the demand notice', () => {
    const s = signals('9', { demandNoticeServedOn: '2026-08-01', disputeNoticeOn: '2026-07-10' }, '2026-12-07');
    expect(s.find((x) => x.key === 'dispute')?.state).toBe('WARN');
    expect(s.find((x) => x.key === 'ten-days')?.date).toBe('2026-08-12');
  });
  it('checks the threshold in paise', () => {
    expect(String(rupeesToPaise('1,25,00,000'))).toBe('1250000000');
    expect(signals('7', { amountInDefault: '99,00,000', filedOn: '2026-10-20' }, '2026-12-07').find((x) => x.key === 'threshold')?.state).toBe('BAR');
    expect(signals('7', { amountInDefault: '4,80,00,000', filedOn: '2026-10-20' }, '2026-12-07').find((x) => x.key === 'threshold')?.state).toBe('OK');
  });
});
