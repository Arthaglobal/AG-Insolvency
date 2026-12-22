/**
 * The director's compliance view (case study VRC, section 6.1, need 3): each statutory step of the
 * CIRP with its due date, the date it was done and the evidence, and deviations in plain words. Built
 * from the RP's process plan (reg. 40A model timeline), the CIRP clock (s.12) and the IBBI forms
 * (reg. 40B). Pure: no database. Every date here is computed by this code; none comes from a model.
 *
 * TO BE CONFIRMED BY THE LEGAL REVIEWER: the model days of reg. 40A are a model timeline, not each a
 * statutory deadline; a step later than its model day is flagged as a deviation to ask about, not as
 * a breach. The 180-day period, one extension of up to 90 days and the 330-day outer limit are from
 * s.12 and its proviso; form due dates from reg. 40B.
 */

export const LEGAL_REVIEW = 'To be confirmed by the legal reviewer.';

export type StepState = 'DONE' | 'DONE_LATE' | 'OVERDUE' | 'DUE_SOON' | 'PENDING' | 'NOT_APPLICABLE' | 'NO_DATE';
export type StepSource = 'PROCESS_PLAN' | 'CIRP_CLOCK' | 'IBBI_FORM';

export interface ComplianceStep {
  key: string;
  source: StepSource;
  group: string;
  title: string;
  ref: string;
  dueOn: string | null;
  doneOn: string | null;
  evidence: string | null;
  state: StepState;
  /** Days late (done late or overdue), else 0. */
  lateDays: number;
  deviation: string | null;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const days = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export interface MilestoneIn {
  key: string; workstream: string; title: string; ref: string; norm: string; modelDueOn: string | null; caseDueOn: string | null;
  status: string; doneOn: string | null; evidence: string | null; note: string | null;
}

export function milestoneStep(m: MilestoneIn, groupLabel: string, today: string): ComplianceStep {
  const due = m.caseDueOn ?? m.modelDueOn;
  const base = { key: `M:${m.key}`, source: 'PROCESS_PLAN' as const, group: groupLabel, title: m.title, ref: m.ref, dueOn: due, doneOn: m.doneOn, evidence: m.evidence };
  const moved = m.caseDueOn && m.modelDueOn && m.caseDueOn !== m.modelDueOn ? ` The team set a case date of ${m.caseDueOn}; the model date is ${m.modelDueOn}.` : '';
  if (m.status === 'NOT_APPLICABLE') return { ...base, state: 'NOT_APPLICABLE', lateDays: 0, deviation: `Recorded as not applicable${m.note ? `: ${m.note}` : ''}.` };
  if (m.status === 'DONE') {
    if (!m.doneOn) return { ...base, state: 'DONE', lateDays: 0, deviation: 'Recorded as done, but the date is not recorded.' };
    const late = due ? days(due, m.doneOn) : 0;
    if (late > 0) return { ...base, state: 'DONE_LATE', lateDays: late, deviation: `Done on ${m.doneOn}, ${plural(late, 'day')} after ${m.caseDueOn ? 'the case date' : 'the model date'} of ${due} (${m.norm}).${moved}` };
    return { ...base, state: 'DONE', lateDays: 0, deviation: m.evidence ? (moved.trim() || null) : 'Recorded as done, without evidence.' };
  }
  if (!due) return { ...base, state: 'NO_DATE', lateDays: 0, deviation: null };
  const over = days(due, today);
  if (over > 0) return { ...base, state: 'OVERDUE', lateDays: over, deviation: `Not recorded as done. It was due by ${due} (${m.norm}), ${plural(over, 'day')} ago.${moved}` };
  if (over >= -14) return { ...base, state: 'DUE_SOON', lateDays: 0, deviation: moved.trim() || null };
  return { ...base, state: 'PENDING', lateDays: 0, deviation: moved.trim() || null };
}

export interface ClockIn {
  commencement: string;
  endsOn: string;
  outerLimitOn: string;
  dayNo: number;
  warnings: string[];
  entries: { kind: 'EXTENSION' | 'EXCLUSION'; days: number; orderRef: string; orderDate: string }[];
}

/** The s.12 clock as steps: the 180 days, each extension and exclusion by order, and the outer limit. */
export function clockSteps(c: ClockIn, today: string): ComplianceStep[] {
  const out: ComplianceStep[] = [];
  const group = 'CIRP period (s.12)';
  const ext = c.entries.filter((e) => e.kind === 'EXTENSION');
  const excluded = c.entries.filter((e) => e.kind === 'EXCLUSION').reduce((n, e) => n + e.days, 0);
  const past = (d: string) => days(d, today) > 0;
  out.push({
    key: 'CLOCK:180', source: 'CIRP_CLOCK', group, title: 'CIRP to be completed within 180 days', ref: 's.12(1)', dueOn: addDays(c.commencement, 180 + excluded), doneOn: null, evidence: null,
    state: ext.length === 0 && past(c.endsOn) ? 'OVERDUE' : 'NO_DATE', lateDays: ext.length === 0 && past(c.endsOn) ? days(c.endsOn, today) : 0,
    deviation: ext.length === 0 && past(c.endsOn) ? `Today is day ${c.dayNo}. The process has passed its last day (${c.endsOn}) and no extension order is on record.` : null,
  });
  for (const [i, e] of c.entries.entries()) {
    out.push({
      key: `CLOCK:E${i + 1}`, source: 'CIRP_CLOCK', group, title: e.kind === 'EXTENSION' ? `Extension of ${plural(e.days, 'day')}` : `${plural(e.days, 'day')} excluded from the period`, ref: e.kind === 'EXTENSION' ? 's.12(2)-(3)' : 'order of the Adjudicating Authority',
      dueOn: null, doneOn: e.orderDate, evidence: e.orderRef, state: 'DONE', lateDays: 0, deviation: e.kind === 'EXTENSION' && e.days > 90 ? `The extension is ${e.days} days; the Code allows up to 90.` : null,
    });
  }
  const beyondOuter = past(c.outerLimitOn);
  out.push({
    key: 'CLOCK:330', source: 'CIRP_CLOCK', group, title: 'Outer limit of 330 days, including time in legal proceedings', ref: 's.12(3), proviso', dueOn: c.outerLimitOn, doneOn: null, evidence: null,
    state: beyondOuter ? 'OVERDUE' : 'NO_DATE', lateDays: beyondOuter ? days(c.outerLimitOn, today) : 0,
    deviation: beyondOuter ? `Today is day ${c.dayNo}, past the 330-day outer limit (${c.outerLimitOn}). Ask the RP which order allows the process to continue.` : null,
  });
  if (ext.length > 1) out[out.length - 1].deviation = [out[out.length - 1].deviation, 'More than one extension is recorded; the Code provides for one.'].filter(Boolean).join(' ');
  if (past(c.endsOn) && ext.length > 0 && !beyondOuter) {
    out.push({ key: 'CLOCK:END', source: 'CIRP_CLOCK', group, title: 'Last day of the extended period', ref: 's.12', dueOn: c.endsOn, doneOn: null, evidence: null, state: 'OVERDUE', lateDays: days(c.endsOn, today), deviation: `The extended period ended on ${c.endsOn} and no further order is on record.` });
  }
  return out;
}

export interface FilingIn { formCode: string; title: string; period: string; dueOn: string; filedOn: string | null; status: string; hasAck: boolean }

/** IBBI forms (reg. 40B): filed in time, filed late, or not filed. The late fee is the regulation's. */
export function filingStep(f: FilingIn, today: string): ComplianceStep {
  const base = { key: `F:${f.formCode}:${f.period}`, source: 'IBBI_FORM' as const, group: 'Forms filed with IBBI (reg. 40B)', title: `${f.formCode}: ${f.title} (${f.period})`, ref: 'reg. 40B', dueOn: f.dueOn, doneOn: f.filedOn };
  if (f.status === 'FILED' && f.filedOn) {
    const late = days(f.dueOn, f.filedOn);
    return { ...base, evidence: f.hasAck ? 'IBBI acknowledgement recorded' : null, state: late > 0 ? 'DONE_LATE' : 'DONE', lateDays: Math.max(0, late), deviation: late > 0 ? `Filed on ${f.filedOn}, ${plural(late, 'day')} after the due date of ${f.dueOn}.` : f.hasAck ? null : 'Recorded as filed, without the IBBI acknowledgement.' };
  }
  const over = days(f.dueOn, today);
  return { ...base, evidence: null, state: over > 0 ? 'OVERDUE' : over >= -14 ? 'DUE_SOON' : 'PENDING', lateDays: Math.max(0, over), deviation: over > 0 ? `Not filed. It was due by ${f.dueOn}, ${plural(over, 'day')} ago.` : null };
}

const addDays = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);

export function complianceSummary(steps: ComplianceStep[]) {
  return {
    steps: steps.length,
    done: steps.filter((s) => s.state === 'DONE' || s.state === 'DONE_LATE').length,
    doneLate: steps.filter((s) => s.state === 'DONE_LATE').length,
    overdue: steps.filter((s) => s.state === 'OVERDUE').length,
    deviations: steps.filter((s) => s.deviation && s.state !== 'NOT_APPLICABLE').length,
  };
}

// ---- A director's view or objection for the minutes ----

export type ViewStatus = 'LODGED' | 'MINUTED' | 'NOT_MINUTED';

export function viewProblems(v: { body: string; meetingVisible: boolean; meetingStatus: string | null }): string[] {
  const out: string[] = [];
  if (!v.meetingVisible) out.push('Choose a CoC meeting you received notice of.');
  if (v.body.trim().length < 10) out.push('Write your view or objection (at least a sentence).');
  return out;
}

/** What the director should know about one lodged view, in plain words. */
export function viewState(v: { status: ViewStatus; lodgedAt: string; rpNote: string | null }, minutes: { versionNo: number; status: string; circulatedAt: string | null; authenticatedAt: string | null }[]): string {
  if (v.status === 'MINUTED') return `The RP has recorded that your view is in the minutes${v.rpNote ? `: ${v.rpNote}` : '.'}`;
  if (v.status === 'NOT_MINUTED') return `The RP has recorded that your view is not in the minutes${v.rpNote ? `: ${v.rpNote}` : '.'} You may ask for it to be recorded, and keep your copy.`;
  const after = minutes.filter((m) => m.authenticatedAt && m.authenticatedAt >= v.lodgedAt);
  if (after.length) return `The minutes (version ${after[after.length - 1].versionNo}) were authenticated after you lodged this, and the RP has not yet recorded whether your view is in them. Check them and ask the RP.`;
  const circ = minutes.filter((m) => m.status === 'CIRCULATED' || (m.circulatedAt && m.circulatedAt >= v.lodgedAt));
  if (circ.length) return 'Draft minutes have been circulated. Check whether your view is in them and comment before they are authenticated.';
  return 'Lodged with the RP. Waiting for the minutes.';
}
