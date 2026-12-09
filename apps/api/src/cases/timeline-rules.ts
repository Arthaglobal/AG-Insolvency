/**
 * The CIRP clock: 180 days from the insolvency commencement date, extended by the Adjudicating
 * Authority's orders, with periods it excludes. Pure: no database.
 *
 * TO VERIFY (legal reviewer):
 * - s.12(1): CIRP completed within 180 days of admission; s.12(2)-(3): one extension, up to 90 days,
 *   on a CoC resolution passed by 66% and the RP's application; the proviso to s.12(3) sets an outer
 *   limit of 330 days including time in legal proceedings.
 * - Counting (Venkat, 7 Dec 2026): the commencement date is excluded (General Clauses Act s.9), so day 1
 *   is the day after the ICD and the 180th day is ICD + 180 days; likewise the 330th day is ICD + 330.
 * - An excluded period (ordered by the Adjudicating Authority) pushes the end date out by those days.
 * Practice often sees extensions of 30, 60 or 90 days; the clock accepts any number of days and
 * warns when an extension goes beyond 90 days or the end goes beyond 330 days.
 */

export type TimelineKind = 'INITIAL' | 'EXTENSION' | 'EXCLUSION';

export interface TimelineEntry {
  kind: TimelineKind;
  days: number;
  orderRef: string | null;
  orderDate: string | null;
}

export interface Clock {
  label: string;
  startsOn: string;
  endsOn: string;
  days: number;
  orderRef: string | null;
}

export interface Timeline {
  commencement: string;
  /** One clock per period: the initial 180 days and each extension. */
  clocks: Clock[];
  /** Total days excluded by order. */
  excludedDays: number;
  /** Last day of the process as things stand. */
  endsOn: string;
  /** The day on which the outer limit (330 days, plus excluded periods) falls. */
  outerLimitOn: string;
  /** Days left today, counting today (0 on the last day itself means it ends today; negative: overdue). */
  daysLeft: number;
  /** Today's day of the process (the day after the ICD is day 1). */
  dayNo: number;
  /** Total days allowed as things stand: 180 plus extensions (excluded periods are not counted as days). */
  totalDays: number;
  warnings: string[];
}

export const INITIAL_DAYS = 180;
export const MAX_EXTENSION_DAYS = 90;
export const OUTER_LIMIT_DAYS = 330;

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY);

/** India date (UTC+05:30) of a moment, as YYYY-MM-DD. */
export const indiaDate = (at: Date) => toIso(at.getTime() + 330 * 60_000);

export function timeline(commencement: string, entries: TimelineEntry[], today: string): Timeline {
  const warnings: string[] = [];
  const excludedDays = entries.filter((e) => e.kind === 'EXCLUSION').reduce((n, e) => n + e.days, 0);
  const clocks: Clock[] = [];
  // Initial clock: 180 days plus excluded days (an exclusion lengthens the running period).
  let end = addDays(commencement, INITIAL_DAYS + excludedDays);
  clocks.push({ label: `CIRP ${INITIAL_DAYS} days`, startsOn: addDays(commencement, 1), endsOn: end, days: INITIAL_DAYS, orderRef: null });
  const exts = entries.filter((e) => e.kind === 'EXTENSION');
  exts.forEach((e, i) => {
    if (e.days > MAX_EXTENSION_DAYS) warnings.push(`Extension ${i + 1} is ${e.days} days; the Code allows up to ${MAX_EXTENSION_DAYS} days. Check the order.`);
    const start = addDays(end, 1);
    end = addDays(end, e.days);
    clocks.push({ label: `Extension ${i + 1}: ${e.days} days`, startsOn: start, endsOn: end, days: e.days, orderRef: e.orderRef });
  });
  if (exts.length > 1) warnings.push('More than one extension is recorded. The Code provides for one extension; record the order that allows another.');
  const outerLimitOn = addDays(commencement, OUTER_LIMIT_DAYS + excludedDays);
  if (toMs(end) > toMs(outerLimitOn)) warnings.push(`The process now runs beyond the ${OUTER_LIMIT_DAYS}-day outer limit (${outerLimitOn}). Check the orders.`);
  const daysLeft = daysBetween(today, end);
  const totalDays = INITIAL_DAYS + exts.reduce((n, e) => n + e.days, 0);
  return { commencement, clocks, excludedDays, endsOn: end, outerLimitOn, daysLeft, dayNo: daysBetween(commencement, today), totalDays, warnings };
}

/** Problems with a new extension or exclusion, in plain words. */
export function entryProblems(e: { kind: TimelineKind; days: number; orderRef: string; orderDate: string }): string[] {
  const out: string[] = [];
  if (e.kind === 'INITIAL') out.push('The initial period comes from the commencement date; record an extension or an exclusion.');
  if (!Number.isInteger(e.days) || e.days < 1 || e.days > 365) out.push('Enter the number of days in the order (1 to 365).');
  if (!e.orderRef.trim()) out.push("Enter the Adjudicating Authority's order (IA number and date).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.orderDate)) out.push('Enter the date of the order.');
  return out;
}

/** The clock that applies today: the period containing today, or the last one when it has run out. */
export function currentClock(t: Timeline, today: string): { clock: Clock; index: number } {
  const i = t.clocks.findIndex((c) => toMs(c.startsOn) <= toMs(today) && toMs(today) <= toMs(c.endsOn));
  const index = i >= 0 ? i : toMs(today) < toMs(t.commencement) ? 0 : t.clocks.length - 1;
  return { clock: t.clocks[index], index };
}
