import { describe, expect, it } from 'vitest';
import { cashProjection, flags, mondayOf, ratios, weekProblems, yearProblems } from './operations-rules';

const y = (fy: string, revenue: string, ebitda: string, extra: Partial<Record<string, string>> = {}) => ({
  fy, revenue, ebitda, pat: extra.pat ?? '0', netWorth: extra.netWorth ?? '100', totalDebt: extra.totalDebt ?? '100', financeCost: extra.financeCost ?? '10',
  receivables: extra.receivables ?? '10', inventory: extra.inventory ?? '10', payables: extra.payables ?? '5', cashAndBank: '1', relatedPartyOutflow: extra.relatedPartyOutflow ?? '0',
});

describe('five-year reading', () => {
  it('computes margins, growth, cover and working-capital days', () => {
    const r = ratios([y('2023-24', '1000', '100'), y('2024-25', '800', '40', { receivables: '400', financeCost: '50' })]);
    expect(r[1].revenueGrowthPct).toBe(-20);
    expect(r[1].ebitdaMarginPct).toBe(5);
    expect(r[1].interestCover).toBe(0.8);
    expect(r[1].receivableDays).toBe(183);
    expect(r[0].revenueGrowthPct).toBeNull();
  });
  it('raises the patterns a reviewer looks for, each with a lever', () => {
    const f = flags([
      y('2021-22', '1000', '150'),
      y('2022-23', '850', '90'),
      y('2023-24', '700', '20', { financeCost: '60' }),
      y('2024-25', '500', '-30', { financeCost: '60', netWorth: '-20', relatedPartyOutflow: '80', receivables: '250' }),
    ]);
    const codes = f.map((x) => x.code);
    expect(codes).toContain('DEMAND_COLLAPSE');
    expect(codes).toContain('OPERATING_LOSS');
    expect(codes).toContain('OVER_LEVERAGE');
    expect(codes).toContain('RELATED_PARTY_OUTFLOW');
    expect(codes).toContain('NEGATIVE_NET_WORTH');
    expect(f.every((x) => x.lever.length > 20)).toBe(true);
  });
  it('is quiet for a steady company', () => {
    expect(flags([y('2023-24', '1000', '150'), y('2024-25', '1050', '160')])).toEqual([]);
  });
  it('checks the inputs', () => {
    expect(yearProblems({ fy: '2025', revenue: 'abc' })).toHaveLength(2);
  });
});

describe('13-week cash flow', () => {
  const w = (weekStart: string, receipts: string, out: string, fin = '0') => ({ weekStart, receipts, wages: out, power: '0', statutory: '0', criticalVendors: '0', otherOutflow: '0', interimFinanceIn: fin, notes: null });
  it('finds the first negative week and the funding gap', () => {
    const p = cashProjection('100', [w('2026-12-07', '50', '120'), w('2026-12-14', '40', '100'), w('2026-12-21', '200', '50', '0')]);
    expect(p.rows[0].closing).toBe('30.00');
    expect(p.firstNegativeWeek).toBe('2026-12-14');
    expect(p.fundingGap).toBe('30.00');
    expect(p.closing).toBe('120.00');
  });
  it('is exact in paise and sorts weeks', () => {
    const p = cashProjection('0.10', [w('2026-12-14', '0.20', '0'), w('2026-12-07', '0.00', '0.05')]);
    expect(p.rows[0].weekStart).toBe('2026-12-07');
    expect(p.closing).toBe('0.25');
  });
  it('checks inputs and finds Mondays', () => {
    expect(weekProblems({ weekStart: 'x', receipts: '-5' })).toHaveLength(2);
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });
});
