/**
 * Statutory forms the IRP/RP files with IBBI, with due dates. Pure: no database.
 *
 * TO VERIFY (legal reviewer). From 1 June 2025, regulation 40B of the CIRP Regulations (as
 * substituted) and IBBI's circular of 26 May 2025 consolidate Form IP-1 and CIRP 1–8 into CP-1 to
 * CP-5; most are due by the 10th of the month after the event (CP-3B within 7 days of the AA's
 * order). Checked against the circular's table on 7 Dec 2026. A fee of Rs 500 per form per calendar
 * month of delay (plus GST) applies under reg. 40B(4); IBBI's circular of 18 Dec 2025 starts the levy
 * for forms due on or before 31 Dec 2025 and filed after that date. Form IP-1 was withdrawn for IBC assignments
 * (circular of 14 July 2025). Form III on demitting office: IBBI FAQ (CIRP & Liquidation).
 */

export type FilingTrigger =
  /** Report certifying constitution of the CoC filed with the AA (reg. 17(1)). */
  | 'COC_REPORT_FILED'
  /** Request for resolution plans issued. */
  | 'RFRP_ISSUED'
  /** Resolution plan, liquidation or closure application filed with the AA. */
  | 'PLAN_OR_LIQUIDATION_FILED'
  /** That application disposed of by the AA. */
  | 'PLAN_OR_LIQUIDATION_DISPOSED'
  /** Avoidance application filed with, or disposed of by, the AA. */
  | 'AVOIDANCE_APPLICATION'
  /** Every month while the process runs. */
  | 'MONTHLY'
  /** The professional demits office (replaced, process ended …). */
  | 'DEMITTED_OFFICE';

export interface FormDef {
  code: string;
  title: string;
  filedBy: 'IRP' | 'RP' | 'IRP/RP' | 'IP';
  trigger: FilingTrigger;
  due: 'TENTH_NEXT_MONTH' | 'SEVEN_DAYS' | 'TENTH_EVERY_MONTH';
  ref: string;
}

export const FORMS: FormDef[] = [
  { code: 'CP-1', title: 'From commencement to constitution of the CoC', filedBy: 'IRP', trigger: 'COC_REPORT_FILED', due: 'TENTH_NEXT_MONTH', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'CP-2', title: 'From constitution of the CoC to issue of the RFRP', filedBy: 'RP', trigger: 'RFRP_ISSUED', due: 'TENTH_NEXT_MONTH', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'CP-3A', title: 'Resolution plan, liquidation or closure application filed with the AA', filedBy: 'RP', trigger: 'PLAN_OR_LIQUIDATION_FILED', due: 'TENTH_NEXT_MONTH', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'CP-3B', title: 'Order of the AA on the plan, liquidation or closure', filedBy: 'RP', trigger: 'PLAN_OR_LIQUIDATION_DISPOSED', due: 'SEVEN_DAYS', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'CP-4', title: 'Avoidance transactions reported to the AA', filedBy: 'RP', trigger: 'AVOIDANCE_APPLICATION', due: 'TENTH_NEXT_MONTH', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'CP-5', title: 'Monthly update for the previous month', filedBy: 'IRP/RP', trigger: 'MONTHLY', due: 'TENTH_EVERY_MONTH', ref: 'CIRP Regs reg. 40B; IBBI circular 26-05-2025' },
  { code: 'FORM-III', title: 'Intimation on demitting office (including as deemed RP)', filedBy: 'IP', trigger: 'DEMITTED_OFFICE', due: 'SEVEN_DAYS', ref: 'IBBI FAQ on CIRP & Liquidation' },
];

export const formByCode = (code: string) => FORMS.find((f) => f.code === code);
export const LATE_FEE_PER_MONTH = 500;

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** 10th of the month after the month of a date. */
export function tenthOfNextMonth(eventOn: string): string {
  const [y, m] = eventOn.split('-').map(Number);
  return iso(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 10));
}

export function dueOn(form: FormDef, eventOn: string): string {
  if (form.due === 'SEVEN_DAYS') return iso(ms(eventOn) + 7 * 86_400_000);
  return tenthOfNextMonth(eventOn);
}

/**
 * Monthly CP-5 periods from the commencement month up to (not including) the current month: one
 * filing per month, due on the 10th of the next month.
 */
export function monthlyPeriods(commencement: string, today: string): { period: string; dueOn: string }[] {
  const out: { period: string; dueOn: string }[] = [];
  let [y, m] = commencement.split('-').map(Number);
  const [ty, tm] = today.split('-').map(Number);
  while (y < ty || (y === ty && m < tm)) {
    const period = `${y}-${String(m).padStart(2, '0')}`;
    out.push({ period, dueOn: tenthOfNextMonth(`${period}-01`) });
    m += 1; if (m === 13) { m = 1; y += 1; }
  }
  return out;
}

/** Months (calendar, started) of delay after the due date, and the late fee. Zero when filed in time. */
export function delay(due: string, filedOrToday: string): { days: number; months: number; fee: number } {
  const days = Math.max(0, Math.round((ms(filedOrToday) - ms(due)) / 86_400_000));
  const months = days === 0 ? 0 : Math.ceil(days / 30);
  return { days, months, fee: months * LATE_FEE_PER_MONTH };
}

export type FilingStatus = 'DUE' | 'PREPARED' | 'CHECKED' | 'APPROVED' | 'FILED';
