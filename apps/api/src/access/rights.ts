/**
 * Maker, checker and approver on a case — AGCSCM's pattern (apps/api/src/auth/rights.ts) applied to
 * insolvency work. Pure: no database.
 *
 * - The practice (IP practice or IPE) gives each staff member a seat: MAKER, CHECKER, BOTH or NONE.
 * - On each case the appointed professional (IRP/RP/liquidator) picks the team and ticks, person by
 *   person and area by area, who makes and who checks. Until then a team member has the rights of
 *   their seat. Rights never go beyond the seat.
 * - The appointed professional does not prepare CoC registers, agenda, notices, minutes, actions or
 *   accounts: a maker prepares, a checker checks, and the appointed professional approves.
 *   A one-person practice may let the appointed professional also check on a case (rpMayCheck).
 * - Nobody checks or approves their own entry, and nothing is sent for checking if nobody else can
 *   check it.
 */

export const AREAS = ['CASE', 'PEOPLE', 'CALENDAR', 'DOCUMENTS', 'REGISTER', 'MEETINGS', 'MINUTES', 'ACTIONS', 'FILINGS', 'ACCOUNTS'] as const;
export type Area = (typeof AREAS)[number];
/** Documents are made (uploaded) but not checked, as in AGCSCM. */
export const CHECK_AREAS = ['CASE', 'PEOPLE', 'CALENDAR', 'REGISTER', 'MEETINGS', 'MINUTES', 'ACTIONS', 'FILINGS', 'ACCOUNTS'] as const;
export type CheckArea = (typeof CHECK_AREAS)[number];
/** Areas the appointed professional never makes in: the papers they approve. */
export const RP_DOES_NOT_MAKE: readonly Area[] = ['REGISTER', 'MEETINGS', 'MINUTES', 'ACTIONS', 'FILINGS', 'ACCOUNTS'];

export const AREA_LABEL: Record<Area, string> = {
  CASE: 'case records (details, proceedings, parties, IBBI)',
  PEOPLE: 'people (invitations)',
  CALENDAR: 'calendar (hearings, deadlines)',
  DOCUMENTS: 'documents',
  REGISTER: 'creditor register',
  MEETINGS: 'CoC meetings (agenda, notice, attendance, recorded votes)',
  MINUTES: 'minutes',
  ACTIONS: 'actions and Action Taken Report',
  FILINGS: 'statutory forms (IBBI CP forms, Form III)',
  ACCOUNTS: 'accounts (CIRP costs, fees, reimbursements)',
};

export type Duty = 'MAKER' | 'CHECKER' | 'BOTH' | 'NONE';

export interface Rights {
  maker: Area[];
  checker: CheckArea[];
  /** Download originals (otherwise view only). */
  download: boolean;
}

const uniq = <T>(xs: T[]) => [...new Set(xs)];
const isArea = (x: unknown): x is Area => (AREAS as readonly string[]).includes(x as string);
const isCheckArea = (x: unknown): x is CheckArea => (CHECK_AREAS as readonly string[]).includes(x as string);

/** Reads stored rights safely; anything unexpected is dropped. Null when nothing valid is stored. */
export function readRights(stored: unknown): Rights | null {
  if (!stored || typeof stored !== 'object') return null;
  const s = stored as Record<string, unknown>;
  if (!Array.isArray(s.maker) || !Array.isArray(s.checker)) return null;
  return { maker: uniq(s.maker.filter(isArea)), checker: uniq(s.checker.filter(isCheckArea)), download: s.download === true };
}

/** Rights that go with a seat, used until the appointed professional sets a person's rights for the case. */
export function defaultRights(duty: Duty | null): Rights {
  switch (duty) {
    case 'MAKER': return { maker: [...AREAS], checker: [], download: true };
    case 'CHECKER': return { maker: [], checker: [...CHECK_AREAS], download: true };
    case 'BOTH': return { maker: [...AREAS], checker: [...CHECK_AREAS], download: true };
    case 'NONE': return { maker: [], checker: [], download: true };
    // No seat recorded (older entries): make, not check — the safer default.
    default: return { maker: [...AREAS], checker: [], download: true };
  }
}

/** Cuts rights down to what the seat allows. */
export function withinDuty(r: Rights, duty: Duty | null): Rights {
  if (duty === 'MAKER') return { ...r, checker: [] };
  if (duty === 'CHECKER') return { ...r, maker: [] };
  if (duty === 'NONE') return { ...r, maker: [], checker: [] };
  return r;
}

/** A team member's rights on a case: stored (within the seat) or the seat's defaults. */
export function teamRights(stored: unknown, duty: Duty | null): Rights {
  const r = readRights(stored);
  return r ? withinDuty(r, duty) : defaultRights(duty);
}

/** The appointed professional's rights: approves; makes only case set-up items; checks only if the case allows it. */
export function appointedRights(rpMayCheck: boolean): Rights {
  return {
    maker: AREAS.filter((a) => !RP_DOES_NOT_MAKE.includes(a)),
    checker: rpMayCheck ? [...CHECK_AREAS] : [],
    download: true,
  };
}

export const canMake = (r: Rights, a: Area) => r.maker.includes(a);
export const canCheck = (r: Rights, a: CheckArea) => r.checker.includes(a);

/** Problems with rights the appointed professional is about to set, in plain words. */
export function rightsProblems(r: Rights, duty: Duty | null): string[] {
  const out: string[] = [];
  if (duty === 'MAKER' && r.checker.length) out.push('This person holds a maker seat in the practice, so they cannot be a checker.');
  if (duty === 'CHECKER' && r.maker.length) out.push('This person holds a checker seat in the practice, so they cannot be a maker.');
  if (duty === 'NONE' && (r.maker.length || r.checker.length)) out.push('This person holds a view-only seat in the practice.');
  // As AGCSCM: with no seat recorded, one person is either a maker or a checker, never both.
  if (duty === null && r.maker.length && r.checker.length) out.push('One person is either a maker or a checker, not both. Choose one side, or have the practice administrator give them a "both" seat.');
  return out;
}

/**
 * Who may check an entry: someone other than its maker with checker rights in the area. Returns the
 * reason when the check is refused.
 */
export function mayCheck(checker: { userId: string; rights: Rights }, entry: { makerId: string; area: CheckArea }): { ok: true } | { ok: false; reason: string } {
  if (!canCheck(checker.rights, entry.area)) return { ok: false, reason: `You do not check ${AREA_LABEL[entry.area]} on this case.` };
  if (checker.userId === entry.makerId) return { ok: false, reason: 'Someone other than the person who prepared this must check it.' };
  return { ok: true };
}

/**
 * Whether an entry can go to the appointed professional for approval: it must have been checked by
 * someone other than its maker (a one-person practice may let the professional check and approve).
 */
export function mayApproveEntry(approver: { userId: string; isAppointed: boolean; rpMayCheck: boolean }, entry: { makerId: string; checkedById: string | null }): { ok: true } | { ok: false; reason: string } {
  if (!approver.isAppointed) return { ok: false, reason: 'Only the appointed professional approves this.' };
  if (approver.userId === entry.makerId) return { ok: false, reason: 'You prepared this, so you cannot approve it.' };
  if (!entry.checkedById) return { ok: false, reason: 'This has not been checked yet. A checker must check it before you approve it.' };
  if (entry.checkedById === approver.userId && !approver.rpMayCheck) return { ok: false, reason: 'The person who checked this cannot also approve it.' };
  return { ok: true };
}

/** Is there anyone other than the maker who can check in this area? (Otherwise the entry would wait for ever.) */
export function someoneCanCheck(team: { userId: string; rights: Rights }[], makerId: string, area: CheckArea): boolean {
  return team.some((m) => m.userId !== makerId && canCheck(m.rights, area));
}
