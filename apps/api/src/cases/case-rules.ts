/**
 * Case identity rules. Pure: no database.
 */

/** Company CIN: L/U, 5-digit industry code, state, year, type, 6-digit number (21 characters). */
const CIN = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
/** LLP identification number, for LLP corporate debtors. */
const LLPIN = /^[A-Z]{3}-\d{4}$/;

export type DebtorIdKind = 'CIN' | 'LLPIN';

export function normaliseDebtorId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/** Checks a CIN or LLPIN's shape (not whether it exists). */
export function debtorIdKind(raw: string): DebtorIdKind | null {
  const id = normaliseDebtorId(raw);
  if (CIN.test(id)) return 'CIN';
  if (LLPIN.test(id)) return 'LLPIN';
  return null;
}

/** "CP (IB) No. 123/7/HDB/2026" and "cp(ib)  no.123/7/hdb/2026" are the same docket. */
export function normaliseDocket(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)\s*/g, ') ')
    .replace(/\bNO\s*\.\s*/g, 'NO. ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Optimistic concurrency (PLT §4 "If-Match for competing edits"): the client sends the version it
 * read; a mismatch means someone else saved first.
 */
export function versionMatches(ifMatch: string | undefined, current: number): boolean {
  if (ifMatch === undefined) return false;
  const v = Number(ifMatch.replace(/^W\//, '').replace(/"/g, ''));
  return Number.isInteger(v) && v === current;
}

/** Day of the process in IST: day 1 is the day after the insolvency commencement date (so day 180 ends
 * on ICD + 180, as the CIRP clock counts); the commencement date itself is day 0. */
export function processDay(commencement: Date, on: Date): number {
  const ist = (d: Date) => {
    const t = new Date(d.getTime() + 330 * 60 * 1000);
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  };
  return Math.max(0, Math.floor((ist(on) - ist(commencement)) / 86_400_000));
}
