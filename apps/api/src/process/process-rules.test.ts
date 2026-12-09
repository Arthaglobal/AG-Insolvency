import { describe, expect, it } from 'vitest';
import { PLAYBOOKS, playbookFor } from './playbooks';
import { canMovePlan, canMovePufe, DRAFT_CIRP_MILESTONES, dueSoon, modelDueOn, overdue, planMoveProblems, pufeMoveProblems, pufeProblems, statusProblems, summary } from './process-rules';

const icd = '2026-11-02';
const def = (key: string) => DRAFT_CIRP_MILESTONES.milestones.find((m) => m.key === key)!;

describe('model timeline', () => {
  it('has unique keys and the reg. 40A anchors', () => {
    const keys = DRAFT_CIRP_MILESTONES.milestones.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(def('CLM_PUBLIC_ANNOUNCEMENT').day).toBe(3);
    expect(def('RES_AA_APPROVAL').day).toBe(180);
    expect(def('PUFE_DETERMINATION').day).toBe(115);
  });
  it('computes due dates from T and pushes them out by excluded days', () => {
    expect(modelDueOn(icd, def('CLM_PUBLIC_ANNOUNCEMENT'), 0)).toBe('2026-11-05');
    expect(modelDueOn(icd, def('RES_AA_APPROVAL'), 0)).toBe('2027-05-01');
    expect(modelDueOn(icd, def('RES_AA_APPROVAL'), 10)).toBe('2027-05-11');
    expect(modelDueOn(icd, def('OPS_GOING_CONCERN'), 0)).toBeNull();
  });
  it('knows overdue and due-soon', () => {
    expect(overdue('2026-11-05', 'PENDING', '2026-12-06')).toBe(31);
    expect(overdue('2026-11-05', 'DONE', '2026-12-06')).toBe(0);
    expect(dueSoon('2026-12-15', 'PENDING', '2026-12-06')).toBe(true);
    expect(dueSoon('2027-01-15', 'PENDING', '2026-12-06')).toBe(false);
    const s = summary([
      { ...def('CLM_PUBLIC_ANNOUNCEMENT'), dueOn: '2026-11-05', status: 'DONE', doneOn: '2026-11-04', overdueDays: 0, dueSoon: false },
      { ...def('CLM_VALUERS'), dueOn: '2026-12-18', status: 'PENDING', doneOn: null, overdueDays: 0, dueSoon: true },
      { ...def('CLM_COC_REPORT'), dueOn: '2026-11-25', status: 'PENDING', doneOn: null, overdueDays: 11, dueSoon: false },
    ]);
    expect(s).toEqual({ total: 3, done: 1, overdue: 1, dueSoon: 1, notApplicable: 0 });
  });
  it('needs evidence to mark done and a reason for not applicable', () => {
    expect(statusProblems('DONE', { doneOn: null, evidence: null, note: null })).toHaveLength(2);
    expect(statusProblems('NOT_APPLICABLE', { doneOn: null, evidence: null, note: 'No class of creditors' })).toEqual([]);
  });
});

describe('avoidance transactions', () => {
  const t = { kind: 'PREFERENTIAL', counterparty: 'Related Co (test)', description: 'Repayment of unsecured loan ahead of others', amount: '2500000', transactionOn: '2026-06-01', relatedParty: true };
  it('accepts a transaction inside the look-back', () => { expect(pufeProblems(t, icd)).toEqual([]); });
  it('flags a transaction outside the look-back', () => {
    expect(pufeProblems({ ...t, relatedParty: false, transactionOn: '2025-06-01' }, icd)).toHaveLength(1);
    expect(pufeProblems({ ...t, kind: 'FRAUDULENT', transactionOn: '2019-01-01' }, icd)).toEqual([]);
  });
  it('moves only forward, with the facts recorded', () => {
    expect(canMovePufe('SUSPECTED', 'UNDER_REVIEW')).toBe(true);
    expect(canMovePufe('ORDERED', 'DROPPED')).toBe(false);
    expect(pufeMoveProblems('APPLICATION_FILED', { determinationOn: null, applicationRef: null, applicationOn: null, orderRef: null, reason: null })).toHaveLength(1);
    expect(pufeMoveProblems('DROPPED', { determinationOn: null, applicationRef: null, applicationOn: null, orderRef: null, reason: 'Within normal course of business' })).toEqual([]);
  });
});

describe('resolution plans', () => {
  it('follows the track and needs the CoC decision and the order', () => {
    expect(canMovePlan('RECEIVED', 'COMPLIANT')).toBe(true);
    expect(canMovePlan('RECEIVED', 'APPROVED_BY_COC')).toBe(false);
    expect(planMoveProblems('APPROVED_BY_COC', { decisionConfirmed: false, orderRef: null, reason: null })).toHaveLength(1);
    expect(planMoveProblems('APPROVED_BY_AA', { decisionConfirmed: true, orderRef: 'Order dated …', reason: null })).toEqual([]);
  });
});

describe('sector playbooks', () => {
  it('has unique keys that do not clash with the model timeline', () => {
    const base = new Set(DRAFT_CIRP_MILESTONES.milestones.map((m) => m.key));
    for (const p of PLAYBOOKS) {
      const keys = p.steps.map((s) => s.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.some((k) => base.has(k))).toBe(false);
      expect(p.steps.every((s) => s.workstream === 'OPERATIONS')).toBe(true);
    }
    expect(playbookFor('MANUFACTURING')?.steps.length).toBeGreaterThan(10);
    expect(playbookFor('OTHER')).toBeNull();
  });
});
