import { describe, expect, it } from 'vitest';
import { costProblems, fromPaise, ratificationWording, summarise, toPaise } from './cost-rules';

const ok = { category: 'GOING_CONCERN', description: 'Electricity bill (test)', payee: 'State DISCOM (test)', period: null, spentOn: '2026-11-20', amount: '12500.50', gstAmount: '0', voucherRef: 'BILL-001', voucherDocId: null, paidByCd: true };

describe('cost entries', () => {
  it('accepts a complete entry', () => { expect(costProblems(ok)).toEqual([]); });
  it('needs a month for fees, a voucher, and the right payer for reimbursements', () => {
    expect(costProblems({ ...ok, category: 'RP_FEE' })).toHaveLength(1);
    expect(costProblems({ ...ok, voucherRef: null })).toHaveLength(1);
    expect(costProblems({ ...ok, category: 'REIMBURSEMENT', paidByCd: true })).toHaveLength(1);
    expect(costProblems({ ...ok, amount: '0' })).toHaveLength(1);
    expect(costProblems({ ...ok, amount: '12.345' })).toHaveLength(1);
  });
  it('sums exactly in paise', () => {
    expect(String(toPaise('0.10') + toPaise('0.20'))).toBe('30');
    expect(fromPaise(toPaise('-5.05'))).toBe('-5.05');
    const s = summarise([
      { category: 'RP_FEE', amount: '100000', gstAmount: '18000', status: 'APPROVED', paidByCd: false },
      { category: 'GOING_CONCERN', amount: '0.10', gstAmount: '0', status: 'RATIFIED', paidByCd: true },
      { category: 'OTHER', amount: '999', gstAmount: '0', status: 'REJECTED', paidByCd: true },
    ]);
    expect(s.total).toBe('118000.10');
    expect(s.professionalOwn).toBe('118000.00');
    expect(s.awaitingRatification).toBe('118000.00');
    expect(s.reimbursableOutstanding).toBe('118000.00');
    expect(s.byStatus.RATIFIED).toBe('0.10');
  });
  it('drafts the ratification wording with the professional’s own charges shown apart', () => {
    const w = ratificationWording('30 November 2026', summarise([{ category: 'RP_FEE', amount: '100000', gstAmount: '0', status: 'APPROVED', paidByCd: false }]));
    expect(w).toContain('Rs 100000.00');
    expect(w).toContain('resolution professional');
  });
});
