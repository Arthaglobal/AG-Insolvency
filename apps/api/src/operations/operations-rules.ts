/**
 * Operations of the corporate debtor: reading five years of financials the way a CA does on day
 * one, the 13-week cash flow, and the weekly operations review. Pure: no database. Amounts are
 * rupees as decimal strings; arithmetic is exact in paise.
 */

export interface FinancialYear {
  /** e.g. "2025-26" */
  fy: string;
  revenue: string;
  ebitda: string;
  pat: string;
  netWorth: string;
  totalDebt: string;
  financeCost: string;
  receivables: string;
  inventory: string;
  payables: string;
  cashAndBank: string;
  relatedPartyOutflow: string;
}

export const FY_FIELDS: { key: keyof FinancialYear; label: string }[] = [
  { key: 'revenue', label: 'Revenue from operations' },
  { key: 'ebitda', label: 'EBITDA' },
  { key: 'pat', label: 'Profit after tax' },
  { key: 'netWorth', label: 'Net worth' },
  { key: 'totalDebt', label: 'Total borrowings' },
  { key: 'financeCost', label: 'Finance cost' },
  { key: 'receivables', label: 'Trade receivables' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'payables', label: 'Trade payables' },
  { key: 'cashAndBank', label: 'Cash and bank' },
  { key: 'relatedPartyOutflow', label: 'Loans/advances to related parties' },
];

const toP = (s: string) => { const neg = s.trim().startsWith('-'); const [r, f = ''] = s.trim().replace('-', '').split('.'); const v = BigInt(r || '0') * 100n + BigInt((f + '00').slice(0, 2)); return neg ? -v : v; };
const pct = (num: bigint, den: bigint) => (den === 0n ? null : Number((num * 10000n) / den) / 100);
const days = (num: bigint, den: bigint) => (den === 0n ? null : Math.round(Number((num * 365n * 10n) / den) / 10));
const ratio = (num: bigint, den: bigint) => (den === 0n ? null : Number((num * 100n) / den) / 100);

export interface Ratios {
  fy: string;
  revenueGrowthPct: number | null;
  ebitdaMarginPct: number | null;
  patMarginPct: number | null;
  interestCover: number | null;
  debtToEquity: number | null;
  receivableDays: number | null;
  inventoryDays: number | null;
  payableDays: number | null;
  workingCapitalDays: number | null;
  relatedPartyPctOfRevenue: number | null;
}

export function ratios(years: FinancialYear[]): Ratios[] {
  const sorted = [...years].sort((a, b) => a.fy.localeCompare(b.fy));
  return sorted.map((y, i) => {
    const rev = toP(y.revenue), ebitda = toP(y.ebitda), pat = toP(y.pat), nw = toP(y.netWorth), debt = toP(y.totalDebt), fin = toP(y.financeCost);
    const rec = toP(y.receivables), inv = toP(y.inventory), pay = toP(y.payables), rp = toP(y.relatedPartyOutflow);
    const prev = i > 0 ? toP(sorted[i - 1].revenue) : 0n;
    const rd = days(rec, rev), id = days(inv, rev), pd = days(pay, rev);
    return {
      fy: y.fy,
      revenueGrowthPct: i > 0 && prev !== 0n ? pct(rev - prev, prev) : null,
      ebitdaMarginPct: pct(ebitda, rev), patMarginPct: pct(pat, rev),
      interestCover: ratio(ebitda, fin), debtToEquity: nw <= 0n ? null : ratio(debt, nw),
      receivableDays: rd, inventoryDays: id, payableDays: pd,
      workingCapitalDays: rd === null || id === null || pd === null ? null : rd + id - pd,
      relatedPartyPctOfRevenue: pct(rp, rev),
    };
  });
}

export interface Flag { code: string; severity: 'HIGH' | 'MEDIUM'; finding: string; lever: string }

/**
 * Patterns an experienced reviewer looks for, with the stabilisation lever each points to. Rules,
 * not judgement: the RP reads them against the facts. TO VERIFY thresholds with the legal/finance
 * reviewer; they are conventional starting points.
 */
export function flags(years: FinancialYear[]): Flag[] {
  const r = ratios(years);
  if (r.length === 0) return [];
  const last = r[r.length - 1]; const first = r[0];
  const out: Flag[] = [];
  const declines = r.filter((x) => x.revenueGrowthPct !== null && x.revenueGrowthPct < -10).length;
  if (declines >= 2) out.push({ code: 'DEMAND_COLLAPSE', severity: 'HIGH', finding: `Revenue fell more than 10% in ${declines} of the last ${r.length - 1} years.`, lever: 'Protect the customers that remain; confirm order book before committing working capital; consider a slim-down to profitable lines.' });
  if (first.ebitdaMarginPct !== null && last.ebitdaMarginPct !== null && first.ebitdaMarginPct - last.ebitdaMarginPct >= 5) out.push({ code: 'MARGIN_SQUEEZE', severity: 'MEDIUM', finding: `EBITDA margin fell from ${first.ebitdaMarginPct}% to ${last.ebitdaMarginPct}%.`, lever: 'Reprice or exit loss-making contracts; renegotiate input costs with critical vendors as a going concern.' });
  if (last.ebitdaMarginPct !== null && last.ebitdaMarginPct < 0) out.push({ code: 'OPERATING_LOSS', severity: 'HIGH', finding: `Operating loss in ${last.fy} (EBITDA margin ${last.ebitdaMarginPct}%).`, lever: 'Every week of operation consumes cash: decide quickly, with the CoC, whether to run, mothball or run only the viable unit; size interim finance from the 13-week cash flow.' });
  if (last.interestCover !== null && last.interestCover < 1) out.push({ code: 'OVER_LEVERAGE', severity: 'HIGH', finding: `EBITDA covers ${last.interestCover}x the finance cost in ${last.fy}.`, lever: 'The debt, not the business, may be the problem: a going-concern sale with a haircut is plausible; keep operations intact for the resolution applicants.' });
  if (last.debtToEquity !== null && last.debtToEquity > 3) out.push({ code: 'HIGH_GEARING', severity: 'MEDIUM', finding: `Debt is ${last.debtToEquity}x net worth.`, lever: 'Expect secured creditors to dominate the CoC; map security over the assets early.' });
  if (first.workingCapitalDays !== null && last.workingCapitalDays !== null && last.workingCapitalDays - first.workingCapitalDays >= 45) out.push({ code: 'WORKING_CAPITAL_STRETCH', severity: 'MEDIUM', finding: `Working-capital cycle lengthened from ${first.workingCapitalDays} to ${last.workingCapitalDays} days.`, lever: 'Age the receivables and inventory now: slow-moving stock and doubtful debtors hide the real liquidity; collect, liquidate or write down.' });
  if (last.receivableDays !== null && last.receivableDays > 120) out.push({ code: 'RECEIVABLES_BLOCKED', severity: 'MEDIUM', finding: `Receivables stand at ${last.receivableDays} days of sales.`, lever: 'Pursue the large debtors; check for circular or related-party receivables.' });
  if (last.relatedPartyPctOfRevenue !== null && last.relatedPartyPctOfRevenue > 10) out.push({ code: 'RELATED_PARTY_OUTFLOW', severity: 'HIGH', finding: `Loans and advances to related parties equal ${last.relatedPartyPctOfRevenue}% of revenue.`, lever: 'Refer to the avoidance-transaction review (PUFE); recover or set off where possible.' });
  if (years.length && toP(years[years.length - 1].netWorth) < 0n) out.push({ code: 'NEGATIVE_NET_WORTH', severity: 'HIGH', finding: 'Net worth is negative in the latest year.', lever: 'Resolution will need fresh equity; realisation for creditors depends on going-concern value, so stabilising operations is worth more than asset sale.' });
  return out;
}

export function yearProblems(y: Partial<FinancialYear>): string[] {
  const out: string[] = [];
  if (!y.fy || !/^\d{4}-\d{2}$/.test(y.fy)) out.push('Give the financial year as YYYY-YY, e.g. 2025-26.');
  for (const f of FY_FIELDS) { const v = (y[f.key] ?? '0') as string; if (!/^-?\d{1,15}(\.\d{1,2})?$/.test(v.trim())) out.push(`${f.label}: enter rupees with up to two decimals.`); }
  return out;
}

// ---- 13-week cash flow ----

export interface CashWeek {
  weekStart: string; // Monday, ISO
  receipts: string;
  wages: string;
  power: string;
  statutory: string;
  criticalVendors: string;
  otherOutflow: string;
  interimFinanceIn: string;
  notes: string | null;
}

export const CASH_FIELDS: { key: keyof CashWeek; label: string; kind: 'IN' | 'OUT' }[] = [
  { key: 'receipts', label: 'Collections and sales', kind: 'IN' },
  { key: 'interimFinanceIn', label: 'Interim finance drawn', kind: 'IN' },
  { key: 'wages', label: 'Wages and salaries', kind: 'OUT' },
  { key: 'power', label: 'Power, fuel, utilities', kind: 'OUT' },
  { key: 'statutory', label: 'Statutory dues (GST, TDS, PF/ESI)', kind: 'OUT' },
  { key: 'criticalVendors', label: 'Critical vendors', kind: 'OUT' },
  { key: 'otherOutflow', label: 'Other outflows', kind: 'OUT' },
];

const fromP = (p: bigint) => { const neg = p < 0n; const a = neg ? -p : p; return `${neg ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`; };

export function cashProjection(openingCash: string, weeks: CashWeek[]) {
  let bal = toP(openingCash);
  let lowest = bal; let lowestWeek: string | null = null; let firstNegative: string | null = null; let fundingGap = 0n;
  const rows = [...weeks].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map((w) => {
    const inflow = toP(w.receipts) + toP(w.interimFinanceIn);
    const outflow = toP(w.wages) + toP(w.power) + toP(w.statutory) + toP(w.criticalVendors) + toP(w.otherOutflow);
    const opening = bal; bal = bal + inflow - outflow;
    if (bal < lowest) { lowest = bal; lowestWeek = w.weekStart; }
    if (bal < 0n && !firstNegative) firstNegative = w.weekStart;
    if (bal < 0n && -bal > fundingGap) fundingGap = -bal;
    return { weekStart: w.weekStart, opening: fromP(opening), inflow: fromP(inflow), outflow: fromP(outflow), closing: fromP(bal), notes: w.notes };
  });
  return { rows, closing: fromP(bal), lowest: fromP(lowest), lowestWeek, firstNegativeWeek: firstNegative, fundingGap: fromP(fundingGap) };
}

export function weekProblems(w: Partial<CashWeek>): string[] {
  const out: string[] = [];
  if (!w.weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(w.weekStart)) out.push('Give the week by its starting date.');
  for (const f of CASH_FIELDS) { const v = (w[f.key] ?? '0') as string; if (!/^\d{1,15}(\.\d{1,2})?$/.test(String(v).trim())) out.push(`${f.label}: enter rupees (no minus sign) with up to two decimals.`); }
  return out;
}

/** Monday on or before a date (ISO). */
export function mondayOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); return d.toISOString().slice(0, 10);
}

export function reviewProblems(r: { weekEnding: string; production: string | null; sales: string | null; cashPosition: string | null; headcount: number | null; issues: string | null }): string[] {
  const out: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.weekEnding)) out.push('Give the week-ending date.');
  if (!(r.production || r.sales || r.cashPosition || r.headcount !== null || r.issues)) out.push('Record at least one of production, sales, cash, headcount or issues.');
  return out;
}
