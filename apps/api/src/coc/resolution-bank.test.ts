import { describe, expect, it } from 'vitest';
import { bankProblems, cocTemplate, renderTemplate } from './resolution-bank';
import { DRAFT_CIRP_PACK } from './rulepack';

describe('CoC resolution bank', () => {
  it('uses only classes of the rule pack and matches params to the wording', () => {
    expect(bankProblems(Object.keys(DRAFT_CIRP_PACK.thresholds))).toEqual([]);
  });
  it('fills particulars and leaves the missing ones visible', () => {
    const t = cocTemplate('extend-cirp')!;
    const text = renderTemplate(t, { days: '90' });
    expect(text).toContain('by 90 days');
    expect(text).toContain('[Reasons]');
  });
  it('puts plan approval and liquidation at the 66% classes and withdrawal at 90%', () => {
    expect(cocTemplate('approve-plan')!.cls).toBe('RESOLUTION_PLAN');
    expect(cocTemplate('liquidate')!.cls).toBe('LIQUIDATION');
    expect(cocTemplate('withdraw-12a')!.cls).toBe('WITHDRAWAL_12A');
  });
});
