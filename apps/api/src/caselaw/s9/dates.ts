/**
 * Section 9: dates, periods and amounts, worked out by code (model policy rule 1: no model produces a
 * statutory figure). Every rule here is UNVERIFIED until the owner confirms it; each result carries the
 * rule it applied so the research note can show the working.
 *
 * Dates are calendar dates as 'YYYY-MM-DD' strings (no time zones). Amounts are in rupees.
 */

export type IsoDate = string;

const DAY = 86_400_000;
const toUtc = (d: IsoDate): number => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`Not a date (YYYY-MM-DD): ${d}`);
  const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  if (new Date(t).toISOString().slice(0, 10) !== d) throw new Error(`Not a calendar date: ${d}`);
  return t;
};
const fromUtc = (t: number): IsoDate => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: IsoDate, n: number): IsoDate => fromUtc(toUtc(d) + n * DAY);
export const daysBetween = (a: IsoDate, b: IsoDate): number => Math.round((toUtc(b) - toUtc(a)) / DAY);
/** Same day and month, n years on; 29 February falls back to 28 February. */
export function addYears(d: IsoDate, n: number): IsoDate {
  const y = +d.slice(0, 4) + n; const m = +d.slice(5, 7); let day = +d.slice(8, 10);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (day > last) day = last;
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
const max = (a: IsoDate, b: IsoDate) => (a >= b ? a : b);

// ---- Threshold (s.4) ------------------------------------------------------------------------------

/** Notification S.O. 1205(E) of 24.03.2020 raised the minimum default from Rs 1 lakh to Rs 1 crore. */
export const THRESHOLD_RAISED_ON: IsoDate = '2020-03-24';
export const THRESHOLD_BEFORE = 100_000;
export const THRESHOLD_FROM = 10_000_000;

export const thresholdOn = (d: IsoDate): number => (toUtc(d) >= toUtc(THRESHOLD_RAISED_ON) ? THRESHOLD_FROM : THRESHOLD_BEFORE);

export interface ThresholdCheck {
  amount: number;
  byFilingDate: { date: IsoDate; threshold: number; met: boolean };
  byDefaultDate: { date: IsoDate; threshold: number; met: boolean };
  /** The two readings differ: the governing date is a question for the authorities (issue map TH-2). */
  readingsDiffer: boolean;
  rule: string;
}

export function checkThreshold(amount: number, defaultDate: IsoDate, filingDate: IsoDate): ThresholdCheck {
  if (!(amount >= 0)) throw new Error('Amount must be a number of rupees, 0 or more.');
  toUtc(defaultDate); toUtc(filingDate);
  const f = thresholdOn(filingDate); const d = thresholdOn(defaultDate);
  const byFilingDate = { date: filingDate, threshold: f, met: amount >= f };
  const byDefaultDate = { date: defaultDate, threshold: d, met: amount >= d };
  return {
    amount, byFilingDate, byDefaultDate,
    readingsDiffer: byFilingDate.met !== byDefaultDate.met,
    rule: 's.4: Rs 1 lakh; Rs 1 crore from 24.03.2020 (S.O. 1205(E)). Shown by date of filing and by date of default.',
  };
}

// ---- Section 10A -------------------------------------------------------------------------------------

export const S10A_FROM: IsoDate = '2020-03-25';
/** Six months, extended twice; the one-year limit in s.10A ends on 24.03.2021. */
export const S10A_TO: IsoDate = '2021-03-24';
/** s.10A came in by the Ordinance of 05.06.2020. */
export const S10A_INSERTED_ON: IsoDate = '2020-06-05';

export interface Section10ACheck {
  defaultDate: IsoDate;
  inPeriod: boolean;
  /** For information: filed before s.10A came in (issue map 10A-3, a question for the authorities). */
  filedBeforeInsertion?: boolean;
  rule: string;
}

export function checkSection10A(defaultDate: IsoDate, filingDate?: IsoDate): Section10ACheck {
  const t = toUtc(defaultDate);
  if (filingDate) toUtc(filingDate);
  return {
    defaultDate,
    inPeriod: t >= toUtc(S10A_FROM) && t <= toUtc(S10A_TO),
    ...(filingDate ? { filedBeforeInsertion: toUtc(filingDate) < toUtc(S10A_INSERTED_ON) } : {}),
    rule: 's.10A: no application for a default committed from 25.03.2020 to 24.03.2021; earlier defaults not covered.',
  };
}

// ---- Demand notice: the 10-day wait (ss.8(2), 9(1)) ------------------------------------------------

/**
 * s.9(1): the application may be filed "after the expiry of the period of ten days from the date of
 * delivery". The day of delivery is left out (s.9 General Clauses Act), so the ten days end on
 * delivery + 10 and the first day to file is delivery + 11.
 */
export function earliestFilingDate(noticeDelivered: IsoDate): { lastDayToReply: IsoDate; earliestFiling: IsoDate; rule: string } {
  return {
    lastDayToReply: addDays(noticeDelivered, 10),
    earliestFiling: addDays(noticeDelivered, 11),
    rule: 'ss.8(2), 9(1): ten days from delivery, the day of delivery excluded.',
  };
}

export const filedTooEarly = (noticeDelivered: IsoDate, filingDate: IsoDate) => toUtc(filingDate) < toUtc(earliestFilingDate(noticeDelivered).earliestFiling);

// ---- Limitation (s.238A; Article 137) -----------------------------------------------------------

export const COVID_EXCLUSION_FROM: IsoDate = '2020-03-15';
export const COVID_EXCLUSION_TO: IsoDate = '2022-02-28';
/** "90 days from 01.03.2022" where limitation would have expired within the excluded period. */
export const COVID_MINIMUM_END: IsoDate = addDays('2022-03-01', 90);

export interface LimitationResult {
  /** The date from which three years run: the date of default, or of the latest acknowledgement. */
  startsFrom: IsoDate;
  /** Three years on, before any exclusion. */
  normalLastDay: IsoDate;
  /** After the Supreme Court's exclusion of 15.03.2020 to 28.02.2022. */
  lastDay: IsoDate;
  covidApplied: boolean;
  /** Set when a filing date was given. */
  inTime?: boolean;
  working: string[];
  rule: string;
}

/**
 * Article 137: three years from the date of default. An acknowledgement in writing, signed before the
 * period ends, starts a fresh period from its date (s.18 Limitation Act): pass it in `acknowledgements`
 * and the code uses the latest one that was made in time. Other exclusions (s.14) are not computed.
 */
export function limitation(defaultDate: IsoDate, opts: { filingDate?: IsoDate; acknowledgements?: IsoDate[] } = {}): LimitationResult {
  toUtc(defaultDate); if (opts.filingDate) toUtc(opts.filingDate); (opts.acknowledgements ?? []).forEach(toUtc);
  const working: string[] = [];
  let start = defaultDate;
  let end = addYears(start, 3);
  working.push(`Default ${defaultDate}: three years end ${end}.`);
  for (const a of [...(opts.acknowledgements ?? [])].sort()) {
    if (a < start) continue;
    if (toUtc(a) <= toUtc(lastDayWithCovid(start, end).lastDay)) {
      start = a; end = addYears(a, 3);
      working.push(`Acknowledgement ${a}, within the period: fresh three years end ${end}.`);
    } else working.push(`Acknowledgement ${a} came after the period had ended: no effect.`);
  }
  const c = lastDayWithCovid(start, end);
  working.push(...c.working);
  const r: LimitationResult = { startsFrom: start, normalLastDay: end, lastDay: c.lastDay, covidApplied: c.applied, working, rule: 's.238A, Art. 137 (3 years); s.18 acknowledgement; SC suo motu WP(C) 3/2020 exclusion 15.03.2020-28.02.2022.' };
  if (opts.filingDate) r.inTime = toUtc(opts.filingDate) <= toUtc(c.lastDay);
  return r;
}

function lastDayWithCovid(start: IsoDate, normalEnd: IsoDate): { lastDay: IsoDate; applied: boolean; working: string[] } {
  if (normalEnd < COVID_EXCLUSION_FROM) return { lastDay: normalEnd, applied: false, working: [] };
  if (start > COVID_EXCLUSION_TO) return { lastDay: normalEnd, applied: false, working: [] };
  let lastDay: IsoDate;
  const working: string[] = [];
  if (start >= COVID_EXCLUSION_FROM) {
    // The right accrued inside the excluded period: the three years run as if from 28.02.2022.
    lastDay = addYears(COVID_EXCLUSION_TO, 3);
    working.push(`Period started inside 15.03.2020-28.02.2022: three years counted from 01.03.2022, end ${lastDay}.`);
  } else {
    const balance = daysBetween(addDays(COVID_EXCLUSION_FROM, -1), normalEnd);
    lastDay = addDays(COVID_EXCLUSION_TO, balance);
    working.push(`${balance} days were left on 15.03.2020; they run again from 01.03.2022: end ${lastDay}.`);
  }
  if (lastDay < COVID_MINIMUM_END) {
    lastDay = max(lastDay, COVID_MINIMUM_END);
    working.push(`At least 90 days from 01.03.2022: end ${lastDay}.`);
  }
  return { lastDay, applied: true, working };
}
