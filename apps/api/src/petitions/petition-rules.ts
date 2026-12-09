/**
 * Pre-admission rules: who sees what, the checklist for each subscriber, and the date signals
 * (limitation, demand notice, pre-existing dispute, s.10A, threshold). DRAFT for the legal reviewer
 * (docs/decisions.md D34): every rule, date and figure here is to be confirmed. The signals are
 * pointers for the team, not legal advice and not a prediction of the Bench's view.
 */

export const ROLES = ['APPLICANT_FC', 'APPLICANT_OC', 'CORPORATE_DEBTOR', 'COUNSEL_APPLICANT', 'COUNSEL_DEBTOR', 'OBSERVER_FC', 'PROPOSED_IRP'] as const;
export type Role = (typeof ROLES)[number];
export type Side = 'APPLICANT' | 'RESPONDENT' | 'OBSERVER';

export const ROLE_LABEL: Record<Role, string> = {
  APPLICANT_FC: 'Financial creditor (applicant)',
  APPLICANT_OC: 'Operational creditor (applicant)',
  CORPORATE_DEBTOR: 'Corporate debtor',
  COUNSEL_APPLICANT: "Counsel for the applicant",
  COUNSEL_DEBTOR: 'Counsel for the corporate debtor',
  OBSERVER_FC: 'Financial creditor (following)',
  PROPOSED_IRP: 'Proposed IRP',
};

export const SECTIONS = ['7', '9', '10', '95'] as const;
export const SECTION_LABEL: Record<string, string> = {
  '7': 'Section 7 — financial creditor', '9': 'Section 9 — operational creditor', '10': 'Section 10 — corporate applicant', '95': 'Section 95 — personal guarantor',
};

export function sideOf(role: Role): Side {
  if (role === 'APPLICANT_FC' || role === 'APPLICANT_OC' || role === 'COUNSEL_APPLICANT') return 'APPLICANT';
  if (role === 'CORPORATE_DEBTOR' || role === 'COUNSEL_DEBTOR') return 'RESPONDENT';
  return 'OBSERVER';
}

/** "CP (IB) No. 321/7/HDB/2026" and "CP(IB)-321/7/HDB/2026" are the same petition. */
export function cpKey(cp: string): string {
  return cp.toUpperCase().replace(/\bNO\.?\s*/g, '').replace(/[\s.:-]+/g, '').replace(/[–—]/g, '');
}

/** Problems with a new petition record. */
export function petitionProblems(p: { bench: string; cpNumber: string; section: string; applicantName: string; debtorName: string; filedOn?: string | null }): string[] {
  const out: string[] = [];
  if (p.bench.trim().length < 3) out.push('Name the bench (e.g. NCLT Hyderabad).');
  if (!/\d/.test(p.cpNumber)) out.push('The petition number needs its number (e.g. CP (IB) No. 321/7/HDB/2026).');
  if (!(SECTIONS as readonly string[]).includes(p.section)) out.push('Section must be 7, 9, 10 or 95.');
  if (p.applicantName.trim().length < 2) out.push("Give the applicant's name.");
  if (p.debtorName.trim().length < 2) out.push("Give the corporate debtor's name.");
  if (p.filedOn && p.filedOn > new Date().toISOString().slice(0, 10)) out.push('The filing date cannot be in the future.');
  return out;
}

/** Which roles make sense for which section (a corporate applicant under s.10 is the debtor itself). */
export function roleFits(section: string, role: Role): boolean {
  if (role === 'APPLICANT_FC') return section === '7';
  if (role === 'APPLICANT_OC') return section === '9';
  return true;
}

export interface CheckItem { key: string; label: string; help: string; ref?: string }

const S7_APPLICANT: CheckItem[] = [
  { key: 'form-1', label: 'Application in Form 1 with the fee', help: 'Signed by an authorised person; board resolution or power of attorney attached.', ref: 'Rule 4, AAA Rules 2016' },
  { key: 'debt-documents', label: 'Documents of the financial debt', help: 'Sanction letters, loan agreements, security documents and proof of disbursal against the time value of money.', ref: 's.5(8)' },
  { key: 'default-record', label: 'Record of default', help: 'From an information utility (NeSL) or other evidence such as statements of account, recall notices and acknowledgements.', ref: 's.7(3)(a)' },
  { key: 'irp-consent', label: "Proposed IRP's written consent in Form 2", help: 'With the IP\'s registration and a valid authorisation for assignment; no disciplinary bar.', ref: 's.7(3)(b)' },
  { key: 'limitation', label: 'Date of default and limitation worked out', help: 'Three years from the date of default; acknowledgements in balance sheets or letters can restart it.', ref: 'Art. 137, s.238A' },
  { key: 'threshold', label: 'Default of ₹1 crore or more', help: 'For applications filed on or after 24 March 2020.', ref: 's.4' },
  { key: 's10a', label: 'Default is not only within 25 Mar 2020 – 24 Mar 2021', help: 'No application can ever be filed for a default in that period.', ref: 's.10A' },
  { key: 'service', label: 'Copy served on the corporate debtor', help: 'Keep proof of dispatch and delivery.', ref: 'Rule 4(3)' },
];
const S9_APPLICANT: CheckItem[] = [
  { key: 'demand-notice', label: 'Demand notice (Form 3) or invoice (Form 4) delivered', help: 'At the registered office; keep the proof of delivery.', ref: 's.8(1)' },
  { key: 'ten-days', label: '10 days passed without payment or a notice of dispute', help: 'The application can be filed only after this.', ref: 's.8(2), s.9(1)' },
  { key: 'no-dispute', label: 'No dispute existed before the notice', help: 'Check correspondence, emails, suits or arbitration raised by the debtor before the notice; a plausible prior dispute ends the application.', ref: 's.9(5)(ii)(d)' },
  { key: 'form-5', label: 'Application in Form 5 with the affidavit of no notice of dispute', help: 'With copies of invoices or notice and the record of default.', ref: 's.9(3)' },
  { key: 'default-record', label: 'Record of default', help: 'Information utility record or other proof such as ledgers and bank statements showing non-payment.', ref: 's.9(3)(c)' },
  { key: 'limitation', label: 'Date of default and limitation worked out', help: 'Three years from the date of default.', ref: 'Art. 137, s.238A' },
  { key: 'threshold', label: 'Default of ₹1 crore or more', help: 'For applications filed on or after 24 March 2020.', ref: 's.4' },
  { key: 's10a', label: 'Default is not only within 25 Mar 2020 – 24 Mar 2021', help: 'No application can ever be filed for a default in that period.', ref: 's.10A' },
  { key: 'irp-optional', label: 'IRP proposed (optional for an operational creditor)', help: 'If none is proposed, the Bench asks IBBI to recommend one.', ref: 's.9(4)' },
];
const RESPONDENT: CheckItem[] = [
  { key: 'appearance', label: 'Appear on the first date; counsel engaged', help: 'Board resolution authorising the representative; vakalatnama filed.' },
  { key: 'reply', label: 'Reply filed within the time the Bench gives', help: 'Diarise the date; ask for time only with reasons.' },
  { key: 'check-debt', label: 'Is it a debt of the kind claimed?', help: 'Financial debt needs disbursal against time value of money; operational debt arises from goods, services or dues.', ref: 's.5(8), s.5(21)' },
  { key: 'check-default', label: 'Is there a default, and on what date?', help: 'Reconcile payments, set-offs and the account; the date of default drives limitation.', ref: 's.3(12)' },
  { key: 'check-limitation', label: 'Limitation', help: 'Three years from default; check acknowledgements in balance sheets, letters and restructuring.', ref: 'Art. 137, s.238A' },
  { key: 'check-threshold', label: 'Threshold of ₹1 crore', help: 'Only the amount in default counts, not the whole loan.', ref: 's.4' },
  { key: 'check-10a', label: 'Section 10A period', help: 'A default between 25 Mar 2020 and 24 Mar 2021 cannot found an application.', ref: 's.10A' },
  { key: 'dispute-record', label: 'Pre-existing dispute (operational creditor petitions)', help: 'Collect correspondence raising disputes on quality, quantity or amount before the demand notice.', ref: 's.8(2), s.9(5)' },
  { key: 'settlement', label: 'Settlement options', help: 'Before admission the applicant may withdraw (Rule 8); after admission withdrawal needs 90% of the CoC (s.12A, Form FA).', ref: 'Rule 8, s.12A' },
  { key: 'admission-ready', label: 'Ready if the petition is admitted', help: 'Management is suspended and the IRP takes charge; directors must cooperate and hand over records and assets.', ref: 's.17, s.19' },
];
const OBSERVER: CheckItem[] = [
  { key: 'exposure', label: 'Own exposure and security recorded', help: 'Outstanding, overdue since, security and guarantees.' },
  { key: 'follow', label: 'Hearings followed', help: 'Each hearing and order in the timeline.' },
  { key: 'intervene', label: 'Decide whether to intervene or file own application', help: 'Another creditor can file its own application while one is pending; the first admitted goes ahead.' },
  { key: 'irp-view', label: 'View on the proposed IRP', help: 'The CoC can replace the IRP at its first meeting.', ref: 's.22' },
  { key: 'claim-ready', label: 'Claim ready for filing if admitted', help: 'Form C for financial creditors, with proof, within the time in the public announcement.', ref: 'Reg. 8' },
];
const PROPOSED_IRP: CheckItem[] = [
  { key: 'consent', label: 'Consent in Form 2 given; authorisation for assignment valid', help: 'Registration and AFA in force; no disciplinary bar.', ref: 's.7(3)(b), Reg. 7A' },
  { key: 'independence', label: 'Independence confirmed', help: 'No relationship with the corporate debtor or the applicant within the regulation\'s limits.', ref: 'Reg. 3' },
  { key: 'day-one', label: 'Ready for day one', help: 'Team, public announcement text, bank and site plan for the first three days.', ref: 'Reg. 6' },
];

export function checklistFor(section: string, role: Role): CheckItem[] {
  const side = sideOf(role);
  if (role === 'PROPOSED_IRP') return PROPOSED_IRP;
  if (side === 'OBSERVER') return OBSERVER;
  if (side === 'RESPONDENT') return section === '9' ? RESPONDENT : RESPONDENT.filter((i) => i.key !== 'dispute-record');
  return section === '9' ? S9_APPLICANT : S7_APPLICANT;
}

// ---- Date signals --------------------------------------------------------------------------

export interface Facts { defaultDate?: string | null; demandNoticeServedOn?: string | null; disputeNoticeOn?: string | null; amountInDefault?: string | null; filedOn?: string | null }
export interface Signal { key: string; label: string; state: 'OK' | 'WARN' | 'BAR' | 'INFO'; date?: string; note: string }

const DAY = 86_400_000;
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(d(s).getTime() + n * DAY));
const addYears = (s: string, n: number) => { const t = d(s); t.setUTCFullYear(t.getUTCFullYear() + n); return iso(t); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2029-06-29" → "29 Jun 2029" for notes read by people. */
export const show = (s: string) => { const t = d(s); return `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };

/** Supreme Court's suo motu exclusion (Misc. App. 21/2022): 15 Mar 2020 – 28 Feb 2022; at least 90 days from 1 Mar 2022. TO VERIFY. */
export const COVID_FROM = '2020-03-15';
export const COVID_TO = '2022-02-28';
export const COVID_FLOOR = '2022-05-29';
export const S10A_FROM = '2020-03-25';
export const S10A_TO = '2021-03-24';
export const THRESHOLD_FROM = '2020-03-24';
export const THRESHOLD_PAISE = 1_00_00_000n * 100n;

/**
 * Last day to file: three years from the date of default (Art. 137), with the suo motu exclusion
 * added for any part of the period that fell within it, and never earlier than 29 May 2022 when
 * the period would have run out inside the excluded window. Acknowledgements are not counted here.
 */
export function limitationLastDay(defaultDate: string): string {
  const plain = addDays(addYears(defaultDate, 3), -1);
  // Time does not run during the excluded window.
  if (defaultDate >= COVID_FROM && defaultDate <= COVID_TO) return addDays(addYears('2022-03-01', 3), -1);
  let last = plain;
  if (defaultDate < COVID_FROM && plain >= COVID_FROM) {
    const windowDays = Math.round((d(COVID_TO).getTime() - d(COVID_FROM).getTime()) / DAY) + 1;
    last = addDays(plain, windowDays);
    // A period that would have ended inside the window gets at least 90 days from 1 Mar 2022.
    if (plain <= COVID_TO && last < COVID_FLOOR) last = COVID_FLOOR;
  }
  return last;
}

/** Rupees as written ("1,25,00,000" or "12500000.50") to paise; null if unreadable. */
export function rupeesToPaise(s: string | null | undefined): bigint | null {
  if (!s) return null;
  const m = s.replace(/[,\s₹]/g, '').replace(/^rs\.?/i, '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
}

export function signals(section: string, f: Facts, today: string): Signal[] {
  const out: Signal[] = [];
  const filed = f.filedOn ?? null;
  if (f.defaultDate) {
    const last = limitationLastDay(f.defaultDate);
    const ref = filed ?? today;
    if (ref > last) out.push({ key: 'limitation', label: 'Limitation', state: 'BAR', date: last, note: `Three years from the default ran out on ${show(last)}${filed ? ', before the filing date' : ''}, unless an acknowledgement or part-payment extended it.` });
    else {
      const left = Math.round((d(last).getTime() - d(ref).getTime()) / DAY);
      out.push({ key: 'limitation', label: 'Limitation', state: filed ? 'OK' : left < 90 ? 'WARN' : 'OK', date: last, note: filed ? `Filed within limitation (last day ${show(last)}).` : `Last day to file ${show(last)} (${left} days from today).` });
    }
    if (f.defaultDate >= S10A_FROM && f.defaultDate <= S10A_TO) out.push({ key: 's10a', label: 'Section 10A', state: 'BAR', date: f.defaultDate, note: 'The default falls between 25 Mar 2020 and 24 Mar 2021: no application can be filed for it. Check for a later default.' });
  }
  if (section === '9') {
    if (f.demandNoticeServedOn) {
      const earliest = addDays(f.demandNoticeServedOn, 11);
      out.push({ key: 'ten-days', label: 'Demand notice', state: filed && filed < earliest ? 'BAR' : 'INFO', date: earliest, note: filed && filed < earliest ? `Filed before the 10 days after the notice ran out (earliest ${show(earliest)}).` : `The application could be filed from ${show(earliest)}.` });
      if (f.disputeNoticeOn) {
        if (f.disputeNoticeOn < f.demandNoticeServedOn) out.push({ key: 'dispute', label: 'Pre-existing dispute', state: 'WARN', date: f.disputeNoticeOn, note: 'A dispute was raised before the demand notice. If it is plausible, the application fails (the Mobilox test).' });
        else if (f.disputeNoticeOn <= addDays(f.demandNoticeServedOn, 10)) out.push({ key: 'dispute', label: 'Notice of dispute', state: 'WARN', date: f.disputeNoticeOn, note: 'A notice of dispute was given within the 10 days; the Bench will look at whether the dispute existed before the notice.' });
        else out.push({ key: 'dispute', label: 'Dispute raised late', state: 'INFO', date: f.disputeNoticeOn, note: 'The dispute was raised after the 10-day window; on its own that does not stop the application.' });
      }
    }
  }
  const paise = rupeesToPaise(f.amountInDefault);
  if (paise !== null) {
    const after = (filed ?? today) >= THRESHOLD_FROM;
    if (after && paise < THRESHOLD_PAISE) out.push({ key: 'threshold', label: 'Threshold', state: 'BAR', note: 'The amount in default is below ₹1 crore.' });
    else out.push({ key: 'threshold', label: 'Threshold', state: 'OK', note: after ? 'The amount in default is ₹1 crore or more.' : 'Filed before 24 Mar 2020: the ₹1 lakh threshold applied.' });
  }
  if (filed && (section === '7' || section === '9')) {
    out.push({ key: 'fourteen-days', label: `Decision period (s.${section}(${section === '7' ? '4' : '5'}))`, state: 'INFO', date: addDays(filed, 14), note: 'The Code asks the Bench to decide within 14 days of receipt; the Supreme Court has read this as directory, not mandatory.' });
  }
  return out;
}

/** What admission would mean, by side. */
export function admissionMeans(role: Role): string[] {
  const side = sideOf(role);
  if (role === 'PROPOSED_IRP') return ['The IRP takes charge from the order date and makes the public announcement within 3 days.', 'Open the CIRP case in AG Insolvency from this petition on admission.'];
  if (side === 'RESPONDENT') return ['Moratorium: suits, enforcement and recovery against the company stop (s.14).', "The board is suspended; the IRP manages the company and the directors must cooperate (s.17, s.19).", 'Withdrawal after admission needs 90% of the CoC (s.12A).', 'Promoters may be ineligible to submit a resolution plan (s.29A).'];
  if (side === 'APPLICANT') return ['The CIRP starts; claims are invited by public announcement.', 'The applicant joins the CoC with its admitted claim (financial creditor) or attends without vote (operational creditor, if dues are at least 10% of debt).', 'Settlement after admission needs 90% of the CoC (s.12A).'];
  return ['File a claim within the time in the public announcement to join the CoC.', 'The CoC may confirm or replace the IRP at its first meeting.'];
}
