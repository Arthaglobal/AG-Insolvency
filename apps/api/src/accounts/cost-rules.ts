/**
 * The CIRP cost register: what counts, how it is summed and what the CoC ratifies. Pure: no database.
 *
 * TO VERIFY (legal reviewer): insolvency resolution process costs (s.5(13), CIRP Regs reg. 31) —
 * interim finance and its cost, the IRP/RP's fees, costs of running the CD as a going concern,
 * and other costs the CoC approves; the IRP's fees and costs are CIRP costs only on CoC ratification;
 * reg. 34B and IBBI's circular on fee disclosure.
 */

export const COST_CATEGORIES = ['RP_FEE', 'OFFICE_STAFF', 'REIMBURSEMENT', 'PROFESSIONAL_FEES', 'GOING_CONCERN', 'INTERIM_FINANCE', 'OTHER'] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<CostCategory, string> = {
  RP_FEE: "Professional's fee",
  OFFICE_STAFF: 'Office and staff charges',
  REIMBURSEMENT: 'Reimbursement of expenses paid for the CD',
  PROFESSIONAL_FEES: 'Other professionals (valuers, counsel, auditors)',
  GOING_CONCERN: 'Running the CD as a going concern',
  INTERIM_FINANCE: 'Interim finance and its cost',
  OTHER: 'Other CIRP costs',
};

/** Categories that are the professional's own charges: disclosed separately and ratified by the CoC. */
export const PROFESSIONAL_OWN: readonly CostCategory[] = ['RP_FEE', 'OFFICE_STAFF', 'REIMBURSEMENT'];

const MONEY = /^-?\d{1,13}(\.\d{1,2})?$/;

export function costProblems(e: { category: string; description: string; payee: string; period: string | null; spentOn: string; amount: string; gstAmount: string; voucherRef: string | null; voucherDocId: string | null; paidByCd: boolean }): string[] {
  const out: string[] = [];
  if (!(COST_CATEGORIES as readonly string[]).includes(e.category)) out.push('Choose the category of cost.');
  if (e.description.trim().length < 3) out.push('Describe the cost.');
  if (e.payee.trim().length < 2) out.push('Enter who is paid.');
  if (!MONEY.test(e.amount) || e.amount === '0' || e.amount === '0.00') out.push('Enter the amount in rupees with up to two decimals (a negative amount records a correction).');
  if (!MONEY.test(e.gstAmount) || e.gstAmount.startsWith('-')) out.push('Enter GST as a non-negative amount, or 0.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.spentOn)) out.push('Enter the date of the expense or the invoice.');
  if ((e.category === 'RP_FEE' || e.category === 'OFFICE_STAFF') && !(e.period && /^\d{4}-\d{2}$/.test(e.period))) out.push('Fees and office charges need the month they belong to (YYYY-MM).');
  if (!e.voucherRef?.trim() && !e.voucherDocId) out.push('Attach the voucher or invoice, or record its reference.');
  if (e.category === 'REIMBURSEMENT' && e.paidByCd) out.push('A reimbursement is something the professional or practice paid; mark it as not paid by the CD.');
  return out;
}

/** Exact sum of amounts given as strings with up to two decimals, in paise. */
export const toPaise = (s: string) => { const neg = s.startsWith('-'); const [r, f = ''] = s.replace('-', '').split('.'); const v = BigInt(r) * 100n + BigInt((f + '00').slice(0, 2)); return neg ? -v : v; };
export const fromPaise = (p: bigint) => { const neg = p < 0n; const a = neg ? -p : p; return `${neg ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`; };

export interface CostLine { category: CostCategory; amount: string; gstAmount: string; status: string; paidByCd: boolean }

/** Totals by category and by status, with the professional's own charges shown apart. */
export function summarise(lines: CostLine[]) {
  const byCategory: Record<string, string> = {};
  const byStatus: Record<string, string> = {};
  let total = 0n, own = 0n, awaitingRatification = 0n, reimbursable = 0n;
  const cat: Record<string, bigint> = {}; const st: Record<string, bigint> = {};
  for (const l of lines) {
    if (l.status === 'REJECTED') continue;
    const v = toPaise(l.amount) + toPaise(l.gstAmount);
    cat[l.category] = (cat[l.category] ?? 0n) + v; st[l.status] = (st[l.status] ?? 0n) + v; total += v;
    if (PROFESSIONAL_OWN.includes(l.category)) own += v;
    if (l.status === 'APPROVED') awaitingRatification += v;
    if (!l.paidByCd && l.status !== 'RATIFIED') reimbursable += v;
  }
  for (const k of Object.keys(cat)) byCategory[k] = fromPaise(cat[k]);
  for (const k of Object.keys(st)) byStatus[k] = fromPaise(st[k]);
  return { total: fromPaise(total), professionalOwn: fromPaise(own), awaitingRatification: fromPaise(awaitingRatification), reimbursableOutstanding: fromPaise(reimbursable), byCategory, byStatus };
}

/** Agenda wording for a batch of approved costs placed before the CoC. */
export function ratificationWording(upTo: string, s: ReturnType<typeof summarise>): string {
  return `RESOLVED THAT the insolvency resolution process costs incurred up to ${upTo}, amounting to Rs ${s.awaitingRatification} as set out in the statement placed before the committee (of which Rs ${s.professionalOwn} are the fees, office charges and reimbursements of the resolution professional), be and are hereby ratified and approved as CIRP costs.`;
}
