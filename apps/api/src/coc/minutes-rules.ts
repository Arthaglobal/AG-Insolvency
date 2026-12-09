/**
 * CoC minutes and follow-up (PKG-001 COC-07, REUSE-03/04). Pure: no database.
 *
 * Minutes: a draft built from what was recorded (attendance, items, outcomes) which the RP edits
 * into a fair record; then review, circulation and authentication in the order the rule pack's
 * route requires; authenticated text is pinned by its hash and never edited — a correction is a new
 * version with a reason, linked to the one it replaces. Pattern taken from AGCSCM's minutes and
 * DCAM modules; the CoC-specific timings belong to the rule pack.
 *
 * Actions: each confirmed decision can carry actions with an owner, a due date and the evidence
 * that will show completion. The Action Taken Report is an as-of snapshot for the next meeting's pack.
 */

export type MinutesStatus = 'DRAFT' | 'IN_REVIEW' | 'CIRCULATED' | 'AUTHENTICATED' | 'LOCKED' | 'SUPERSEDED';

export const MINUTES_NEXT: Record<MinutesStatus, MinutesStatus[]> = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['DRAFT', 'CIRCULATED'],
  CIRCULATED: ['AUTHENTICATED', 'DRAFT'],
  AUTHENTICATED: ['LOCKED'],
  LOCKED: [],
  SUPERSEDED: [],
};

export const canMoveMinutes = (from: MinutesStatus, to: MinutesStatus) => MINUTES_NEXT[from].includes(to);
/** Text can change only while a draft. */
export const minutesEditable = (s: MinutesStatus) => s === 'DRAFT';
/** Authenticated or locked minutes are corrected by a new version, never edited. */
export const needsCorrectionVersion = (s: MinutesStatus) => s === 'AUTHENTICATED' || s === 'LOCKED';

export interface DraftInput {
  caseName: string;
  meetingTitle: string;
  seq: number;
  scheduledAt: Date;
  heldMode: string;
  venue: string | null;
  chair: string;
  attendance: { name: string; forParty: string; votingShare: string | null; joinedAt: Date; leftAt: Date | null }[];
  items: { seq: number; title: string; wording: string; resolutionClass: string | null }[];
  outcomes: { itemSeq: number; outcome: string; for: string; against: string; abstained: string; notVoted: string; explanation: string }[];
  quorumAtStart: { ok: boolean; explanation: string } | null;
}

const ist = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
const istTime = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(d);
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** A first draft from the record. The RP edits it; nothing here is final until authenticated. */
export function minutesDraft(i: DraftInput): string {
  const people = new Map<string, { name: string; forParty: string; votingShare: string | null; spans: string[] }>();
  for (const a of i.attendance) {
    const k = `${a.name}|${a.forParty}`;
    const p = people.get(k) ?? { name: a.name, forParty: a.forParty, votingShare: a.votingShare, spans: [] };
    p.spans.push(`${istTime(a.joinedAt)}–${a.leftAt ? istTime(a.leftAt) : 'end'}`);
    people.set(k, p);
  }
  const lines: string[] = [];
  lines.push(`MINUTES OF THE ${ordinal(i.seq).toUpperCase()} MEETING OF THE COMMITTEE OF CREDITORS OF ${i.caseName.toUpperCase()}`);
  lines.push('');
  lines.push(`Held on ${ist(i.scheduledAt)} IST, ${i.heldMode.toLowerCase().replace('_', ' ')}${i.venue ? ` at ${i.venue}` : ''}.`);
  lines.push(`Chaired by: ${i.chair}.`);
  lines.push('');
  lines.push('PRESENT');
  if (people.size === 0) lines.push('[No attendance recorded]');
  for (const p of people.values()) lines.push(`- ${p.name}, for ${p.forParty}${p.votingShare ? ` (voting share ${p.votingShare}%)` : ''} — ${p.spans.join(', ')}`);
  lines.push('');
  lines.push('QUORUM');
  lines.push(i.quorumAtStart ? i.quorumAtStart.explanation : '[Quorum at the start not recorded]');
  lines.push('');
  for (const it of i.items) {
    lines.push(`ITEM ${it.seq}: ${it.title.toUpperCase()}`);
    lines.push(it.wording);
    const o = i.outcomes.find((x) => x.itemSeq === it.seq);
    if (it.resolutionClass) {
      lines.push(o
        ? `Result of voting: for ${o.for}%, against ${o.against}%, abstained ${o.abstained}%, not voted ${o.notVoted}%. ${o.explanation}`
        : '[Put to vote; result not yet confirmed]');
    } else {
      lines.push('[Discussion: record the deliberations here]');
    }
    lines.push('');
  }
  lines.push('[Record any other matter, the vote of thanks and the time the meeting concluded.]');
  return lines.join('\n');
}

// ---- Actions and the Action Taken Report ---------------------------------------------------

export type ActionStatus = 'OPEN' | 'DONE' | 'DROPPED';

export interface ActionRow {
  id: string;
  title: string;
  owner: string;
  dueOn: string; // ISO date
  status: ActionStatus;
  source: string; // e.g. "CoC meeting 3, item 2 (confirmed: PASSED)"
  evidence: string | null;
  completedOn: string | null;
}

export interface Atr {
  asOf: string;
  open: (ActionRow & { overdueDays: number })[];
  done: ActionRow[];
  dropped: ActionRow[];
  summary: string;
}

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Problems with completing an action, in plain words. */
export function completionProblems(a: { status: ActionStatus; evidenceRequired: boolean }, evidence: string | null): string[] {
  if (a.status !== 'OPEN') return ['Only an open action can be completed.'];
  if (a.evidenceRequired && !evidence?.trim()) return ['Record the evidence that the action is done.'];
  return [];
}

/** The Action Taken Report as on a date: what is open (and how late), done, or dropped. */
export function actionTakenReport(actions: ActionRow[], asOf: string): Atr {
  const open = actions.filter((a) => a.status === 'OPEN').map((a) => ({ ...a, overdueDays: Math.max(0, days(a.dueOn, asOf)) })).sort((a, b) => b.overdueDays - a.overdueDays || a.dueOn.localeCompare(b.dueOn));
  const done = actions.filter((a) => a.status === 'DONE' && (a.completedOn ?? '') <= asOf);
  const dropped = actions.filter((a) => a.status === 'DROPPED');
  const late = open.filter((a) => a.overdueDays > 0).length;
  return { asOf, open, done, dropped, summary: `${done.length} done, ${open.length} open (${late} overdue), ${dropped.length} dropped, as on ${asOf}.` };
}
