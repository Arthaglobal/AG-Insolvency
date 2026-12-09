/**
 * What each capacity may do on a case, and who may see what. Pure: no database.
 *
 * SSD PKG-001 §3 access matrix: the appointed professional (IRP/RP/liquidator) acts within verified
 * authority and approves; a coordinator prepares drafts and records delivery; creditors, suspended
 * directors and applicants see what they are entitled to; counsel sees the appointing party's
 * workspace; support access is time-limited and audited. Paying for a subscription gives no
 * authority on a case.
 */

export const CAPACITIES = [
  'IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR', 'FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR',
  'SUSPENDED_DIRECTOR', 'COUNSEL', 'RESOLUTION_APPLICANT', 'SUPPORT',
] as const;
export type Capacity = (typeof CAPACITIES)[number];

export const CAPACITY_LABEL: Record<Capacity, string> = {
  IRP: 'Interim Resolution Professional',
  RP: 'Resolution Professional',
  LIQUIDATOR: 'Liquidator',
  COORDINATOR: 'Case coordinator',
  FINANCIAL_CREDITOR: 'Financial creditor',
  OPERATIONAL_CREDITOR: 'Operational creditor',
  SUSPENDED_DIRECTOR: 'Suspended director',
  COUNSEL: 'Counsel',
  RESOLUTION_APPLICANT: 'Resolution applicant',
  SUPPORT: 'Product support',
};

/** The professional appointed to run the process. */
export const APPOINTED: readonly Capacity[] = ['IRP', 'RP', 'LIQUIDATOR'];
/** People who act for one party and need that party named on their assignment. */
export const PARTY_BOUND: readonly Capacity[] = ['FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'COUNSEL', 'RESOLUTION_APPLICANT'];
/** The professional's own team: sees TEAM documents. */
export const TEAM: readonly Capacity[] = ['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR', 'SUPPORT'];

export const CAPABILITIES = [
  'CASE_VIEW',
  'CASE_EDIT',
  'ACCESS_PROPOSE',
  'ACCESS_APPROVE',
  'DOC_UPLOAD',
  'CALENDAR_EDIT',
  'HEARING_VERIFY',
  'IBBI_FETCH',
  'AUDIT_VIEW',
  /** Prepare CoC registers, meetings, agenda, notices, attendance and recorded ballots. */
  'COC_PREPARE',
  /** Approve the creditor register and notices, and confirm outcomes (the appointed professional). */
  'COC_APPROVE',
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const ALL: Capability[] = [...CAPABILITIES];

const MATRIX: Record<Capacity, Capability[]> = {
  IRP: ALL,
  RP: ALL,
  LIQUIDATOR: ALL,
  COORDINATOR: ['CASE_VIEW', 'CASE_EDIT', 'ACCESS_PROPOSE', 'DOC_UPLOAD', 'CALENDAR_EDIT', 'HEARING_VERIFY', 'IBBI_FETCH', 'COC_PREPARE'],
  FINANCIAL_CREDITOR: ['CASE_VIEW'],
  OPERATIONAL_CREDITOR: ['CASE_VIEW'],
  SUSPENDED_DIRECTOR: ['CASE_VIEW'],
  // Counsel files papers into the appointing party's workspace (audience PARTY only; see canUploadTo).
  COUNSEL: ['CASE_VIEW', 'DOC_UPLOAD'],
  RESOLUTION_APPLICANT: ['CASE_VIEW'],
  SUPPORT: ['CASE_VIEW', 'AUDIT_VIEW'],
};

export const capabilitiesOf = (c: Capacity): Capability[] => [...MATRIX[c]];
export const can = (c: Capacity, cap: Capability) => MATRIX[c].includes(cap);

export type Audience = 'TEAM' | 'PARTICIPANTS' | 'PARTY' | 'DIRECTORS' | 'APPLICANTS' | 'PRIVATE';

/** The part of an acting person that visibility depends on. */
export interface Viewer {
  capacity: Capacity;
  representedPartyId: string | null;
}

/** Whether a person acting in this capacity may see an item with this audience. */
export function canSee(v: Viewer, item: { audience: Audience; partyId: string | null }): boolean {
  // Directors' room items are decided per person (DocumentShare), never by capacity, and not for the team.
  if (item.audience === 'DIRECTORS') return false;
  // A party's private papers (an applicant's drafts, valuation, guarantees): that party only, never the team.
  if (item.audience === 'PRIVATE') return !TEAM.includes(v.capacity) && item.partyId !== null && v.representedPartyId === item.partyId;
  if (TEAM.includes(v.capacity)) return true;
  if (item.audience === 'APPLICANTS') return v.capacity === 'RESOLUTION_APPLICANT';
  switch (item.audience) {
    case 'TEAM':
      return false;
    case 'PARTICIPANTS':
      return true;
    case 'PARTY':
      return item.partyId !== null && v.representedPartyId === item.partyId;
    default:
      return false;
  }
}

/** Counsel and other outsiders may only file into their own party's workspace. */
export function canUploadTo(v: Viewer, target: { audience: Audience; partyId: string | null }): boolean {
  if (target.audience === 'DIRECTORS') return false; // the directors' room has its own rule (documents.ts)
  if (target.audience === 'PRIVATE') return !TEAM.includes(v.capacity) && target.partyId !== null && target.partyId === v.representedPartyId;
  if (target.audience === 'APPLICANTS') return TEAM.includes(v.capacity) && can(v.capacity, 'DOC_UPLOAD');
  if (!can(v.capacity, 'DOC_UPLOAD')) return false;
  if (TEAM.includes(v.capacity)) return target.audience !== 'PARTY' || target.partyId !== null;
  return target.audience === 'PARTY' && target.partyId !== null && target.partyId === v.representedPartyId;
}

/** Problems with a proposed grant, in plain words; empty when it can be made. */
export function grantProblems(g: { capacity: Capacity; representedPartyId: string | null; authorityNote: string }): string[] {
  const out: string[] = [];
  if (PARTY_BOUND.includes(g.capacity) && !g.representedPartyId) {
    out.push(`A ${CAPACITY_LABEL[g.capacity].toLowerCase()} acts for a party: choose which party.`);
  }
  if (!PARTY_BOUND.includes(g.capacity) && g.representedPartyId) {
    out.push(`A ${CAPACITY_LABEL[g.capacity].toLowerCase()} does not act for a party.`);
  }
  if (g.authorityNote.trim().length < 3) out.push('Record what authorises this access (appointment order, board resolution, vakalatnama …).');
  return out;
}

/**
 * A grant proposed by the appointed professional takes effect at once; one proposed by a
 * coordinator waits for the professional's approval. Nobody approves their own proposal.
 */
export function needsApproval(proposer: Capacity): boolean {
  return !APPOINTED.includes(proposer);
}

export function mayApprove(approver: { userId: string; capacity: Capacity }, proposal: { proposedById: string }): { ok: true } | { ok: false; reason: string } {
  if (!can(approver.capacity, 'ACCESS_APPROVE')) return { ok: false, reason: 'Only the appointed professional approves access to the case.' };
  if (approver.userId === proposal.proposedById) return { ok: false, reason: 'Someone else must approve access that you proposed.' };
  return { ok: true };
}

export interface ActiveAssignment {
  id: string;
  capacity: Capacity;
  representedPartyId: string | null;
}

/**
 * Which assignment a request acts under. A person with one active assignment on the case uses it;
 * one with several must say which (by assignment id or capacity name), so they never act in the
 * wrong capacity by accident (SSD: "deny access where authorisation is ambiguous").
 */
export function chooseAssignment(active: ActiveAssignment[], requested: string | undefined):
  | { ok: true; assignment: ActiveAssignment }
  | { ok: false; code: 'NO_ACCESS' | 'CAPACITY_REQUIRED' | 'CAPACITY_NOT_HELD'; options: ActiveAssignment[] } {
  if (active.length === 0) return { ok: false, code: 'NO_ACCESS', options: [] };
  const want = requested?.trim();
  if (want) {
    const byId = active.find((a) => a.id === want);
    if (byId) return { ok: true, assignment: byId };
    const byCap = active.filter((a) => a.capacity === want.toUpperCase());
    if (byCap.length === 1) return { ok: true, assignment: byCap[0] };
    return { ok: false, code: byCap.length > 1 ? 'CAPACITY_REQUIRED' : 'CAPACITY_NOT_HELD', options: byCap.length > 1 ? byCap : active };
  }
  if (active.length === 1) return { ok: true, assignment: active[0] };
  return { ok: false, code: 'CAPACITY_REQUIRED', options: active };
}

/** Whether an assignment is in force at a moment. */
export function inForce(a: { state: string; effectiveFrom: Date; effectiveTo: Date | null }, at: Date): boolean {
  return a.state === 'ACTIVE' && a.effectiveFrom.getTime() <= at.getTime() && (a.effectiveTo === null || a.effectiveTo.getTime() > at.getTime());
}
