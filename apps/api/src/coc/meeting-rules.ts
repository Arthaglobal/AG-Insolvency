import { fromScaled, percentOf, SCALE, sum, toScaled } from '../common/decimal';
import { CocRulePack, Threshold } from './rulepack';

/**
 * CoC meeting rules (PKG-001 COC-02 … COC-06): notice, attendance intervals, quorum and the vote.
 * Pure functions; every result names the rule pack version it used. Voting shares are exact
 * decimals (scaled bigint). Participation, eligibility, weight and outcome are kept separate.
 */

// ---- Notice ---------------------------------------------------------------------------

export interface NoticeCheck {
  ok: boolean;
  /** NORMAL: the full notice period; SHORT: within the short-notice allowance (needs the recorded approval); TOO_SHORT: below even that. */
  kind: 'NORMAL' | 'SHORT' | 'TOO_SHORT';
  clearDays: number;
  hours: number;
  explanation: string;
}

/** Clear days between issue and meeting, counted on IST calendar dates (neither day counted). */
export function clearDaysBetween(issuedAt: Date, meetingAt: Date): number {
  const d = (x: Date) => {
    const t = new Date(x.getTime() + 330 * 60_000);
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  };
  return Math.round((d(meetingAt) - d(issuedAt)) / 86_400_000) - 1;
}

export function noticeCheck(issuedAt: Date, meetingAt: Date, pack: Pick<CocRulePack, 'notice' | 'id' | 'version'>, shortNoticeApproved: boolean): NoticeCheck {
  const clearDays = clearDaysBetween(issuedAt, meetingAt);
  const hours = Math.floor((meetingAt.getTime() - issuedAt.getTime()) / 3_600_000);
  const ref = `rule pack ${pack.id} v${pack.version}`;
  if (meetingAt.getTime() <= issuedAt.getTime()) return { ok: false, kind: 'TOO_SHORT', clearDays, hours, explanation: 'The meeting is not after the notice.' };
  if (clearDays >= pack.notice.minDays) return { ok: true, kind: 'NORMAL', clearDays, hours, explanation: `${clearDays} clear days; at least ${pack.notice.minDays} required (${ref}).` };
  if (pack.notice.shortNoticeMinHours !== null && hours >= pack.notice.shortNoticeMinHours) {
    return {
      ok: shortNoticeApproved,
      kind: 'SHORT',
      clearDays,
      hours,
      explanation: shortNoticeApproved
        ? `Shorter notice (${hours} hours) relying on the recorded approval for short notice (${ref}).`
        : `Only ${clearDays} clear days. Shorter notice of at least ${pack.notice.shortNoticeMinHours} hours is possible only with the approval the rules require; record it first (${ref}).`,
    };
  }
  return { ok: false, kind: 'TOO_SHORT', clearDays, hours, explanation: `Only ${hours} hours' notice: below the minimum the rules allow (${ref}).` };
}

export interface Recipient { partyRef: string; email: string; category: string }

/** Entitled recipients missing from a dispatch list (by party and email). */
export function missingRecipients(register: Recipient[], dispatch: { email: string; partyRef: string }[], pack: Pick<CocRulePack, 'notice'>): Recipient[] {
  const sent = new Set(dispatch.map((d) => `${d.partyRef}|${d.email.toLowerCase()}`));
  return register.filter((r) => (pack.notice.recipients as string[]).includes(r.category) && !sent.has(`${r.partyRef}|${r.email.toLowerCase()}`));
}

// ---- Attendance ----------------------------------------------------------------------

export interface Interval {
  /** The entitlement (register line) the person attends for. */
  entitlementId: string;
  joinedAt: Date;
  leftAt: Date | null;
}

/** Entitlements present at a moment. A reconnection is another interval for the same entitlement, never another attendee. */
export function presentAt(intervals: Interval[], at: Date): Set<string> {
  return new Set(intervals.filter((i) => i.joinedAt.getTime() <= at.getTime() && (i.leftAt === null || i.leftAt.getTime() > at.getTime())).map((i) => i.entitlementId));
}

/** Overlapping intervals for one entitlement usually mean a duplicate record; flagged for review. */
export function overlappingIntervals(intervals: Interval[]): string[] {
  const by = new Map<string, Interval[]>();
  for (const i of intervals) by.set(i.entitlementId, [...(by.get(i.entitlementId) ?? []), i]);
  const out: string[] = [];
  for (const [id, list] of by) {
    const s = [...list].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
    for (let k = 1; k < s.length; k++) {
      const prevEnd = s[k - 1].leftAt?.getTime() ?? Infinity;
      if (s[k].joinedAt.getTime() < prevEnd) { out.push(id); break; }
    }
  }
  return out;
}

// ---- Quorum ----------------------------------------------------------------------------

export interface Entitlement {
  id: string;
  /** Scaled percentage. */
  votingShare: bigint;
  votes: boolean;
}

export interface QuorumCheck {
  ok: boolean;
  presentShare: string;
  requiredShare: string;
  present: string[];
  explanation: string;
}

/** Quorum at a moment: voting share of those entitled to vote who are present (rule pack). */
export function quorumAt(entitlements: Entitlement[], intervals: Interval[], at: Date, pack: Pick<CocRulePack, 'quorum' | 'id' | 'version'>, recused: Set<string> = new Set()): QuorumCheck {
  const here = presentAt(intervals, at);
  const counted = entitlements.filter((e) => e.votes && here.has(e.id) && !recused.has(e.id));
  const share = sum(counted.map((e) => e.votingShare));
  const required = toScaled(pack.quorum.percent);
  const ok = share >= required;
  return {
    ok,
    presentShare: fromScaled(share),
    requiredShare: pack.quorum.percent,
    present: counted.map((e) => e.id),
    explanation: `${fromScaled(share)}% of voting share present; ${pack.quorum.percent}% required (rule pack ${pack.id} v${pack.version}).${ok ? '' : ' No quorum.'}`,
  };
}

// ---- Voting ---------------------------------------------------------------------------

export type Choice = 'FOR' | 'AGAINST' | 'ABSTAIN';

export interface Ballot {
  id: string;
  entitlementId: string;
  choice: Choice;
  castAt: Date;
  /** A ballot that replaces an earlier one (corrections permitted within the window). */
  replacesId: string | null;
}

export interface Tally {
  outcome: 'PASSED' | 'NOT_PASSED' | 'REVIEW_REQUIRED';
  for: string;
  against: string;
  abstained: string;
  notVoted: string;
  denominator: string;
  threshold: string;
  comparison: Threshold['comparison'];
  /** Ballots not counted, with the reason. */
  rejected: { ballotId: string; reason: string }[];
  /** Why the outcome needs review, if it does. */
  review: string[];
  ruleRef: string;
  explanation: string;
}

/**
 * Counts one resolution. Denominator: the total voting share of everyone entitled to vote (not
 * just those who voted). One effective ballot per entitlement: the latest valid one cast before the
 * cutoff; ballots from those without a vote, or after the cutoff, are rejected and listed.
 */
export function tally(
  entitlements: Entitlement[],
  ballots: Ballot[],
  resolutionClass: string,
  pack: Pick<CocRulePack, 'thresholds' | 'rounding' | 'id' | 'version' | 'status'>,
  window: { opensAt: Date; closesAt: Date },
  now: Date,
): Tally {
  const ruleRef = `rule pack ${pack.id} v${pack.version}`;
  const review: string[] = [];
  const rejected: { ballotId: string; reason: string }[] = [];
  const t = pack.thresholds[resolutionClass];
  const byId = new Map(entitlements.map((e) => [e.id, e]));
  const voters = entitlements.filter((e) => e.votes);
  const denominator = sum(voters.map((e) => e.votingShare));

  if (!t) review.push(`The rule pack has no threshold for "${resolutionClass}".`);
  if (denominator <= 0n) review.push('No one is entitled to vote: the denominator is not resolved.');
  const tol = toScaled(pack.rounding.totalTolerancePercent);
  if (denominator > 0n && (denominator - 100n * SCALE > tol || 100n * SCALE - denominator > tol)) review.push(`Voting shares of those entitled add to ${fromScaled(denominator)}%, not 100%.`);
  if (now.getTime() < window.closesAt.getTime()) review.push('The voting window is still open.');
  if (pack.status !== 'APPROVED') review.push(pack.status === 'DRAFT' ? 'The rule pack is a draft awaiting the legal reviewer.' : 'Test rule pack.');

  const effective = new Map<string, Ballot>();
  const ordered = [...ballots].sort((a, b) => a.castAt.getTime() - b.castAt.getTime());
  for (const b of ordered) {
    const e = byId.get(b.entitlementId);
    if (!e) { rejected.push({ ballotId: b.id, reason: 'Not in the approved register used for this vote.' }); continue; }
    if (!e.votes) { rejected.push({ ballotId: b.id, reason: 'Not entitled to vote (no voting share, or related party).' }); continue; }
    if (b.castAt.getTime() < window.opensAt.getTime() || b.castAt.getTime() > window.closesAt.getTime()) { rejected.push({ ballotId: b.id, reason: 'Cast outside the voting window.' }); continue; }
    const prev = effective.get(b.entitlementId);
    if (prev && b.replacesId !== prev.id) { rejected.push({ ballotId: b.id, reason: 'A second ballot that does not correct the first; the first stands.' }); continue; }
    effective.set(b.entitlementId, b);
  }

  const shareOf = (c: Choice) => sum([...effective.values()].filter((b) => b.choice === c).map((b) => byId.get(b.entitlementId)!.votingShare));
  const forS = shareOf('FOR');
  const againstS = shareOf('AGAINST');
  const abstainS = shareOf('ABSTAIN');
  const notVoted = denominator - forS - againstS - abstainS;

  let outcome: Tally['outcome'] = 'REVIEW_REQUIRED';
  let explanation = review.join(' ');
  if (t && denominator > 0n) {
    const forPct = percentOf(forS, denominator);
    const need = toScaled(t.percent);
    const passes = t.comparison === 'AT_LEAST' ? forPct >= need : forPct > need;
    const result = passes ? 'PASSED' : 'NOT_PASSED';
    explanation = `${fromScaled(forPct)}% of the voting share voted for; ${t.comparison === 'AT_LEAST' ? 'at least' : 'more than'} ${t.percent}% needed (${t.label}, ${ruleRef}). ${passes ? 'Passed' : 'Not passed'}.`;
    outcome = review.length ? 'REVIEW_REQUIRED' : result;
    if (review.length) explanation += ` Held for review: ${review.join(' ')}`;
  }

  return {
    outcome,
    for: fromScaled(forS),
    against: fromScaled(againstS),
    abstained: fromScaled(abstainS),
    notVoted: fromScaled(notVoted),
    denominator: fromScaled(denominator),
    threshold: t?.percent ?? '—',
    comparison: t?.comparison ?? 'AT_LEAST',
    rejected,
    review,
    ruleRef,
    explanation,
  };
}

// ---- Meeting and minutes states (PKG-001 §6) ------------------------------------------

export const MEETING_NEXT: Record<string, string[]> = {
  DRAFT: ['IN_REVIEW', 'CANCELLED'],
  IN_REVIEW: ['DRAFT', 'APPROVED_FOR_NOTICE', 'CANCELLED'],
  APPROVED_FOR_NOTICE: ['ISSUED', 'DRAFT', 'CANCELLED'],
  ISSUED: ['IN_SESSION', 'CANCELLED', 'ADJOURNED'],
  IN_SESSION: ['HELD', 'ADJOURNED'],
  HELD: [],
  ADJOURNED: [],
  CANCELLED: [],
};

export function canMove(from: string, to: string): boolean {
  return (MEETING_NEXT[from] ?? []).includes(to);
}
