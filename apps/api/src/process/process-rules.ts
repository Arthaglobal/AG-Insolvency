/**
 * The RP's process plan: the model timeline of a CIRP (reg. 40A), avoidance transactions (PUFE) and
 * the resolution-plan track. Pure: no database.
 *
 * TO VERIFY (legal reviewer): every day number below is from the reg. 40A table as published
 * (T = insolvency commencement date). Where amendments moved a date (e.g. IM, EoI, reg. 35A) the
 * later figure is used and the earlier one noted. The pack is DRAFT until approved in your name.
 */

export type Workstream = 'OPERATIONS' | 'CLAIMS' | 'PUFE' | 'RESOLUTION' | 'COURT';

export const WORKSTREAM_LABEL: Record<Workstream, string> = {
  OPERATIONS: 'Running the company (going concern)',
  CLAIMS: 'Claims and the CoC',
  PUFE: 'Avoidance transactions (PUFE)',
  RESOLUTION: 'Finding a buyer (resolution plan)',
  COURT: 'Court and compliance',
};

export interface MilestoneDef {
  key: string;
  workstream: Workstream;
  title: string;
  /** Section or regulation. */
  ref: string;
  /** Latest day, T+N (null: no model day; a duty that runs throughout). */
  day: number | null;
  norm: string;
  /** Who normally does it. */
  owner: 'IRP' | 'RP' | 'IRP/RP' | 'CoC' | 'AA';
  note?: string;
}

export interface MilestonePack {
  id: string;
  version: number;
  status: 'DRAFT' | 'APPROVED';
  effectiveFrom: string;
  milestones: MilestoneDef[];
}

export const DRAFT_CIRP_MILESTONES: MilestonePack = {
  id: 'CIRP_MODEL_TIMELINE',
  version: 1,
  status: 'DRAFT',
  effectiveFrom: '2026-12-06',
  milestones: [
    // ---- Operations: s.17, s.18, s.20, s.25 duties (no model day; from commencement) ----
    { key: 'OPS_TAKE_CONTROL', workstream: 'OPERATIONS', title: 'Take control and custody of assets, records and bank accounts', ref: 's.18(1)(f), s.25(2)(a)', day: 7, norm: 'At once on appointment (7 days is a working target, not a statutory day)', owner: 'IRP' },
    { key: 'OPS_BANK_MANDATES', workstream: 'OPERATIONS', title: 'Change bank mandates; open the CIRP account', ref: 's.17(1)(d)', day: 7, norm: 'Working target', owner: 'IRP' },
    { key: 'OPS_GOING_CONCERN', workstream: 'OPERATIONS', title: 'Manage operations as a going concern; monthly operations review', ref: 's.20(1), s.25(1)', day: null, norm: 'Throughout the process', owner: 'IRP/RP' },
    { key: 'OPS_KEY_STAFF', workstream: 'OPERATIONS', title: 'Engage key staff, vendors and customers; protect contracts', ref: 's.20(2)', day: 14, norm: 'Working target', owner: 'IRP' },
    { key: 'OPS_INTERIM_FINANCE', workstream: 'OPERATIONS', title: 'Assess need for interim finance; place before the CoC if needed', ref: 's.20(2)(c), s.28(1)(a)', day: 45, norm: 'Working target', owner: 'RP' },
    { key: 'OPS_STATUTORY', workstream: 'OPERATIONS', title: 'Keep statutory compliances (GST, TDS, PF/ESI, ROC) current', ref: 's.17(2)(e)', day: null, norm: 'Throughout the process', owner: 'IRP/RP' },
    { key: 'OPS_INSURANCE', workstream: 'OPERATIONS', title: 'Insure assets; physical verification of inventory and fixed assets', ref: 's.25(2)(a)', day: 30, norm: 'Working target', owner: 'IRP/RP' },

    // ---- Claims and CoC: reg. 40A table ----
    { key: 'CLM_PUBLIC_ANNOUNCEMENT', workstream: 'CLAIMS', title: 'Public announcement inviting claims (Form A)', ref: 'reg. 6(1)', day: 3, norm: 'Within 3 days of appointment of IRP', owner: 'IRP' },
    { key: 'CLM_CLAIMS_LAST_DATE', workstream: 'CLAIMS', title: 'Last date for submission of claims (first window)', ref: 's.15(1)(c), reg. 12(1)', day: 14, norm: '14 days from appointment of IRP', owner: 'IRP' },
    { key: 'CLM_VERIFY', workstream: 'CLAIMS', title: 'Verify claims received in the first window', ref: 'reg. 13(1)', day: 21, norm: 'Within 7 days of receipt', owner: 'IRP' },
    { key: 'CLM_AR_APPLICATION', workstream: 'CLAIMS', title: 'Apply for appointment of Authorised Representative (class of creditors), if any', ref: 's.21(6A)(b), reg. 16A', day: 23, norm: 'Within 2 days of verification', owner: 'IRP', note: 'Mark not applicable when there is no class of creditors.' },
    { key: 'CLM_COC_REPORT', workstream: 'CLAIMS', title: 'File report certifying constitution of the CoC', ref: 'reg. 17(1)', day: 23, norm: 'Model day T+23', owner: 'IRP' },
    { key: 'CLM_FIRST_COC', workstream: 'CLAIMS', title: 'First meeting of the CoC', ref: 's.22(1), reg. 19(2)', day: 30, norm: 'Within 7 days of filing the CoC report, on 5 days notice', owner: 'IRP' },
    { key: 'CLM_RP_RESOLUTION', workstream: 'CLAIMS', title: 'CoC decides to appoint the IRP as RP or replace them', ref: 's.22(2)', day: 30, norm: 'At the first meeting', owner: 'CoC' },
    { key: 'CLM_RP_DEEMED', workstream: 'CLAIMS', title: 'If no RP appointed by day 40: IRP continues as deemed RP', ref: 'reg. 17(3), s.16(5)', day: 40, norm: 'Model day T+40', owner: 'IRP' },
    { key: 'CLM_VALUERS', workstream: 'CLAIMS', title: 'Appoint two registered valuers', ref: 'reg. 27', day: 47, norm: 'Within 7 days of appointment of RP, not later than day 47', owner: 'RP' },
    { key: 'CLM_CLAIMS_90', workstream: 'CLAIMS', title: 'Last date for claims (up to the 90th day)', ref: 'reg. 12(2)', day: 90, norm: 'Up to the 90th day of commencement', owner: 'RP' },
    { key: 'CLM_VERIFY_90', workstream: 'CLAIMS', title: 'Verify claims received up to day 90', ref: 'reg. 13(1)', day: 97, norm: 'Within 7 days of the 90th day', owner: 'RP' },

    // ---- PUFE: reg. 35A ----
    { key: 'PUFE_AUDITOR', workstream: 'PUFE', title: 'Engage transaction / forensic auditor (CoC approval of cost)', ref: 'reg. 35A, s.28', day: 50, norm: 'Working target so the opinion can be formed by day 75', owner: 'RP' },
    { key: 'PUFE_OPINION', workstream: 'PUFE', title: 'Form opinion on preferential, undervalued, fraudulent and extortionate transactions', ref: 'reg. 35A(1)', day: 75, norm: 'By the 75th day of commencement', owner: 'RP' },
    { key: 'PUFE_DETERMINATION', workstream: 'PUFE', title: 'Make determination on those transactions', ref: 'reg. 35A(2)', day: 115, norm: 'By the 115th day of commencement', owner: 'RP' },
    { key: 'PUFE_APPLICATION', workstream: 'PUFE', title: 'File applications before the Adjudicating Authority for relief', ref: 'reg. 35A(3)', day: 135, norm: 'By the 135th day (IBBI circular on Form CIRP 8; the reg. 40A table says 130)', owner: 'RP' },
    { key: 'PUFE_FORM', workstream: 'PUFE', title: 'Report avoidance applications to IBBI (CP-4)', ref: 'reg. 40B', day: null, norm: 'By the 10th of the month after filing (see Filings)', owner: 'RP' },

    // ---- Resolution: reg. 36, 36A, 36B, 39 ----
    { key: 'RES_EOI_PUBLISH', workstream: 'RESOLUTION', title: 'Publish invitation for Expression of Interest (Form G)', ref: 'reg. 36A(1)', day: 60, norm: 'Within 60 days of commencement', owner: 'RP' },
    { key: 'RES_EOI_LAST', workstream: 'RESOLUTION', title: 'Last date for Expressions of Interest', ref: 'reg. 36A(3)', day: 75, norm: 'At least 15 days from the invitation', owner: 'RP' },
    { key: 'RES_PROVISIONAL_LIST', workstream: 'RESOLUTION', title: 'Provisional list of prospective resolution applicants', ref: 'reg. 36A(10)', day: 85, norm: 'Within 10 days of the last date for EoI', owner: 'RP' },
    { key: 'RES_OBJECTIONS', workstream: 'RESOLUTION', title: 'Objections to the provisional list', ref: 'reg. 36A(11)', day: 90, norm: '5 days from the provisional list', owner: 'RP' },
    { key: 'RES_IM', workstream: 'RESOLUTION', title: 'Information Memorandum to the CoC', ref: 'reg. 36(1)', day: 95, norm: 'Within 95 days of commencement (earlier table: day 54)', owner: 'RP' },
    { key: 'RES_FINAL_LIST', workstream: 'RESOLUTION', title: 'Final list of prospective resolution applicants', ref: 'reg. 36A(12)', day: 100, norm: 'Within 10 days of receiving objections', owner: 'RP' },
    { key: 'RES_RFRP', workstream: 'RESOLUTION', title: 'Issue RFRP with evaluation matrix and IM', ref: 'reg. 36B', day: 105, norm: 'Within 5 days of the final list', owner: 'RP' },
    { key: 'RES_PLANS_DUE', workstream: 'RESOLUTION', title: 'Last date for receipt of resolution plans', ref: 'reg. 36B(3)', day: 135, norm: 'At least 30 days from the RFRP', owner: 'RP' },
    { key: 'RES_COC_VOTE', workstream: 'RESOLUTION', title: 'CoC considers and votes on resolution plans (66%)', ref: 's.30(4), reg. 39(3)', day: 150, norm: 'Working target before submission to the AA', owner: 'CoC' },
    { key: 'RES_SUBMIT_AA', workstream: 'RESOLUTION', title: 'Submit the CoC-approved plan to the Adjudicating Authority', ref: 'reg. 39(4)', day: 150, norm: 'As soon as approved by the CoC (model day T+150; earlier table: 165)', owner: 'RP' },
    { key: 'RES_AA_APPROVAL', workstream: 'RESOLUTION', title: 'Approval of the resolution plan by the Adjudicating Authority', ref: 's.31(1)', day: 180, norm: 'Model day T+180', owner: 'AA' },
    { key: 'RES_HANDOVER', workstream: 'RESOLUTION', title: 'Hand over the company to the successful applicant / monitoring committee', ref: 's.31, plan terms', day: null, norm: 'On approval, as the plan provides', owner: 'RP' },

    // ---- Court and compliance ----
    { key: 'CRT_PROGRESS', workstream: 'COURT', title: 'Progress reports and applications before the Bench as directed', ref: 'AA directions', day: null, norm: 'As directed', owner: 'RP' },
    { key: 'CRT_EXTENSION', workstream: 'COURT', title: 'If needed: CoC decision (66%) and application to extend the CIRP', ref: 's.12(2)', day: 165, norm: 'Working target before day 180', owner: 'RP' },
  ],
};

export type MilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'NOT_APPLICABLE';

const DAY = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Model due date: T + day, pushed out by excluded days (an extension does not move model days). */
export function modelDueOn(commencement: string, def: MilestoneDef, excludedDays: number): string | null {
  return def.day === null ? null : addDays(commencement, def.day + excludedDays);
}

export interface MilestoneView extends MilestoneDef {
  dueOn: string | null;
  status: MilestoneStatus;
  doneOn: string | null;
  overdueDays: number;
  dueSoon: boolean;
}

/** Days overdue as at today (0 when done, not applicable, not due or no model day). */
export function overdue(dueOn: string | null, status: MilestoneStatus, today: string): number {
  if (!dueOn || status === 'DONE' || status === 'NOT_APPLICABLE') return 0;
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(dueOn)) / DAY));
}

export function dueSoon(dueOn: string | null, status: MilestoneStatus, today: string, withinDays = 14): boolean {
  if (!dueOn || status === 'DONE' || status === 'NOT_APPLICABLE') return false;
  const d = Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY);
  return d >= 0 && d <= withinDays;
}

export function summary(rows: MilestoneView[]) {
  return {
    total: rows.length,
    done: rows.filter((r) => r.status === 'DONE').length,
    overdue: rows.filter((r) => r.overdueDays > 0).length,
    dueSoon: rows.filter((r) => r.dueSoon).length,
    notApplicable: rows.filter((r) => r.status === 'NOT_APPLICABLE').length,
  };
}

/** Problems with a status change, in plain words. */
export function statusProblems(to: MilestoneStatus, b: { doneOn: string | null; evidence: string | null; note: string | null }): string[] {
  const out: string[] = [];
  if (to === 'DONE' && !b.doneOn) out.push('Record the date it was done.');
  if (to === 'DONE' && !(b.evidence && b.evidence.trim().length >= 3)) out.push('Record the evidence (order, filing, document title, email).');
  if (to === 'NOT_APPLICABLE' && !(b.note && b.note.trim().length >= 3)) out.push('Say why this step does not apply to this case.');
  return out;
}

// ---- Avoidance transactions (PUFE) ----

export const PUFE_KINDS = ['PREFERENTIAL', 'UNDERVALUED', 'FRAUDULENT', 'EXTORTIONATE'] as const;
export type PufeKind = (typeof PUFE_KINDS)[number];
export const PUFE_LABEL: Record<PufeKind, string> = {
  PREFERENTIAL: 'Preferential (s.43)',
  UNDERVALUED: 'Undervalued (s.45)',
  FRAUDULENT: 'Fraudulent / wrongful trading (s.66)',
  EXTORTIONATE: 'Extortionate credit (s.50)',
};
/** Look-back from commencement: 1 year (2 for related parties) for s.43 and s.45; s.50 2 years. TO VERIFY. */
export const LOOK_BACK_YEARS: Record<PufeKind, { normal: number; relatedParty: number }> = {
  PREFERENTIAL: { normal: 1, relatedParty: 2 },
  UNDERVALUED: { normal: 1, relatedParty: 2 },
  FRAUDULENT: { normal: 0, relatedParty: 0 },
  EXTORTIONATE: { normal: 2, relatedParty: 2 },
};

export const PUFE_STATUSES = ['SUSPECTED', 'UNDER_REVIEW', 'DETERMINED', 'APPLICATION_FILED', 'ORDERED', 'DROPPED'] as const;
export type PufeStatus = (typeof PUFE_STATUSES)[number];
const PUFE_NEXT: Record<PufeStatus, PufeStatus[]> = {
  SUSPECTED: ['UNDER_REVIEW', 'DROPPED'],
  UNDER_REVIEW: ['DETERMINED', 'DROPPED'],
  DETERMINED: ['APPLICATION_FILED', 'DROPPED'],
  APPLICATION_FILED: ['ORDERED'],
  ORDERED: [],
  DROPPED: [],
};
export const canMovePufe = (from: PufeStatus, to: PufeStatus) => PUFE_NEXT[from].includes(to);

export function pufeProblems(t: { kind: string; counterparty: string; description: string; amount: string | null; transactionOn: string | null; relatedParty: boolean }, commencement: string | null): string[] {
  const out: string[] = [];
  if (!(PUFE_KINDS as readonly string[]).includes(t.kind)) out.push('Choose the kind of transaction.');
  if (t.counterparty.trim().length < 2) out.push('Name the counterparty.');
  if (t.description.trim().length < 5) out.push('Describe the transaction.');
  if (t.amount !== null && !/^\d{1,13}(\.\d{1,2})?$/.test(t.amount)) out.push('Enter the amount in rupees, or leave it blank.');
  if (t.transactionOn && !/^\d{4}-\d{2}-\d{2}$/.test(t.transactionOn)) out.push('Enter the date of the transaction.');
  if (commencement && t.transactionOn && (PUFE_KINDS as readonly string[]).includes(t.kind)) {
    const lb = LOOK_BACK_YEARS[t.kind as PufeKind];
    const years = t.relatedParty ? lb.relatedParty : lb.normal;
    if (years > 0 && Date.parse(t.transactionOn) < Date.parse(addDays(commencement, -Math.round(years * 365.25)))) {
      out.push(`This transaction is more than ${years} year(s) before commencement, outside the look-back period for this kind (to verify). Record it as fraudulent (s.66) if that is the case, or drop it.`);
    }
  }
  return out;
}

export function pufeMoveProblems(to: PufeStatus, b: { determinationOn: string | null; applicationRef: string | null; applicationOn: string | null; orderRef: string | null; reason: string | null }): string[] {
  const out: string[] = [];
  if (to === 'DETERMINED' && !b.determinationOn) out.push('Record the date of the determination.');
  if (to === 'APPLICATION_FILED' && !(b.applicationRef && b.applicationOn)) out.push('Record the application (IA number) and the date it was filed.');
  if (to === 'ORDERED' && !b.orderRef) out.push("Record the Adjudicating Authority's order.");
  if (to === 'DROPPED' && !(b.reason && b.reason.trim().length >= 3)) out.push('Say why this transaction is dropped.');
  return out;
}

// ---- Resolution plans ----

export const PLAN_STATUSES = ['RECEIVED', 'COMPLIANT', 'NON_COMPLIANT', 'PUT_TO_VOTE', 'APPROVED_BY_COC', 'REJECTED_BY_COC', 'SUBMITTED_TO_AA', 'APPROVED_BY_AA', 'WITHDRAWN'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
const PLAN_NEXT: Record<PlanStatus, PlanStatus[]> = {
  RECEIVED: ['COMPLIANT', 'NON_COMPLIANT', 'WITHDRAWN'],
  COMPLIANT: ['PUT_TO_VOTE', 'WITHDRAWN'],
  NON_COMPLIANT: ['COMPLIANT', 'WITHDRAWN'],
  PUT_TO_VOTE: ['APPROVED_BY_COC', 'REJECTED_BY_COC'],
  APPROVED_BY_COC: ['SUBMITTED_TO_AA'],
  REJECTED_BY_COC: [],
  SUBMITTED_TO_AA: ['APPROVED_BY_AA'],
  APPROVED_BY_AA: [],
  WITHDRAWN: [],
};
export const canMovePlan = (from: PlanStatus, to: PlanStatus) => PLAN_NEXT[from].includes(to);

export function planMoveProblems(to: PlanStatus, b: { decisionConfirmed: boolean; orderRef: string | null; reason: string | null }): string[] {
  const out: string[] = [];
  if ((to === 'APPROVED_BY_COC' || to === 'REJECTED_BY_COC') && !b.decisionConfirmed) out.push('Link the confirmed CoC decision on this plan.');
  if (to === 'APPROVED_BY_AA' && !b.orderRef) out.push("Record the Adjudicating Authority's order approving the plan.");
  if (to === 'NON_COMPLIANT' && !(b.reason && b.reason.trim().length >= 3)) out.push('Say which requirement the plan does not meet.');
  return out;
}
