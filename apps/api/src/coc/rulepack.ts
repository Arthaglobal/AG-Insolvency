/**
 * The CoC rule pack (PKG-001 COC-05): every legal parameter the meeting workflow relies on — notice,
 * recipients, quorum, voting window, thresholds, related-party voting, rounding — held as data with
 * its source and effective dates, never written into code. A decision records the pack version it
 * was evaluated under. Pure: no database.
 *
 * Status:
 *   SYNTHETIC — made-up numbers for automated tests only. Never usable on a live case.
 *   DRAFT     — prepared for the legal reviewer; results are shown but cannot be finalised.
 *   APPROVED  — signed off by the legal reviewer; required to finalise any decision.
 */

export type PackStatus = 'SYNTHETIC' | 'DRAFT' | 'APPROVED';
export type Route = 'CIRP' | 'PPIRP' | 'LIQUIDATION' | 'VOLUNTARY_LIQUIDATION' | 'PRE_ADMISSION';

export interface Source {
  instrument: string;
  provision: string;
  note?: string;
}

export interface Threshold {
  /** Minimum affirmative voting share, as a percentage of the total voting share of all creditors entitled to vote ("66" = 66%). */
  percent: string;
  /** "Strictly more than" (e.g. a simple majority) or "at least". */
  comparison: 'AT_LEAST' | 'MORE_THAN';
  label: string;
  source: Source;
}

export interface CocRulePack {
  id: string;
  version: number;
  route: Route;
  /** Inclusive, ISO date. A meeting is governed by the pack in force on its date. */
  effectiveFrom: string;
  effectiveTo: string | null;
  status: PackStatus;
  approvedBy: string | null;
  approvedOn: string | null;
  notice: {
    /** Minimum clear days between issue of notice and the meeting. */
    minDays: number;
    /** A shorter notice the rules allow (e.g. with the members' consent), in hours; null if none. */
    shortNoticeMinHours: number | null;
    /** Who must receive notice. */
    recipients: ('FINANCIAL_CREDITOR' | 'OPERATIONAL_CREDITOR_REPRESENTATIVE' | 'SUSPENDED_DIRECTOR' | 'AUTHORISED_REPRESENTATIVE')[];
    source: Source;
  };
  quorum: { percent: string; source: Source };
  voting: {
    /** Electronic voting window after the meeting, in hours. */
    windowMinHours: number;
    windowMaxHours: number;
    /** Whether a related-party financial creditor may vote (Code s.21(2) first proviso says no). */
    relatedPartyVotes: boolean;
    source: Source;
  };
  /** Resolution classes and their thresholds. A class not listed here cannot be decided. */
  thresholds: Record<string, Threshold>;
  rounding: {
    /** Voting shares in an approved register must add to 100% within this tolerance. */
    totalTolerancePercent: string;
  };
  sources: Source[];
}

const CODE = 'Insolvency and Bankruptcy Code, 2016';
const REGS = 'IBBI (Insolvency Resolution Process for Corporate Persons) Regulations, 2016';

/** Made-up parameters for automated tests (PKG-001 §7: "explicitly synthetic rule parameters"). */
export const SYNTHETIC_PACK: CocRulePack = {
  id: 'synthetic-coc',
  version: 1,
  route: 'CIRP',
  effectiveFrom: '2000-01-01',
  effectiveTo: null,
  status: 'SYNTHETIC',
  approvedBy: null,
  approvedOn: null,
  notice: { minDays: 3, shortNoticeMinHours: 12, recipients: ['FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'SUSPENDED_DIRECTOR'], source: { instrument: 'TEST', provision: 'synthetic' } },
  quorum: { percent: '50', source: { instrument: 'TEST', provision: 'synthetic' } },
  voting: { windowMinHours: 12, windowMaxHours: 72, relatedPartyVotes: false, source: { instrument: 'TEST', provision: 'synthetic' } },
  thresholds: {
    ROUTINE: { percent: '50', comparison: 'MORE_THAN', label: 'Routine decision (test)', source: { instrument: 'TEST', provision: 'synthetic' } },
    SPECIAL: { percent: '70', comparison: 'AT_LEAST', label: 'Special decision (test)', source: { instrument: 'TEST', provision: 'synthetic' } },
  },
  rounding: { totalTolerancePercent: '0.01' },
  sources: [{ instrument: 'TEST', provision: 'synthetic', note: 'Test data only' }],
};

/**
 * DRAFT for the legal reviewer (Venkat). Prepared from general knowledge of the Code and the CIRP
 * Regulations without checking the current consolidated text, amendments or commencement dates.
 * Every figure and provision below must be verified against the official instruments (IBBI legal
 * framework, India Code) and the effective date set before the status is changed to APPROVED.
 */
export const DRAFT_CIRP_PACK: CocRulePack = {
  id: 'cirp-coc',
  version: 1,
  route: 'CIRP',
  effectiveFrom: '2016-12-01',
  effectiveTo: null,
  status: 'DRAFT',
  approvedBy: null,
  approvedOn: null,
  notice: {
    minDays: 5,
    shortNoticeMinHours: 24,
    recipients: ['FINANCIAL_CREDITOR', 'AUTHORISED_REPRESENTATIVE', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'SUSPENDED_DIRECTOR'],
    source: { instrument: `${CODE}; ${REGS}`, provision: 's.24(3); reg. 19', note: 'TO VERIFY: five days; shorter notice with the CoC’s approval, not less than 24 hours' },
  },
  quorum: { percent: '33', source: { instrument: REGS, provision: 'reg. 22', note: 'TO VERIFY: members representing at least 33% of voting rights, present in person or by video' } },
  voting: {
    windowMinHours: 24,
    windowMaxHours: 168,
    relatedPartyVotes: false,
    source: { instrument: `${CODE}; ${REGS}`, provision: 's.21(2) proviso; reg. 25, 26', note: 'TO VERIFY: e-voting window and its limits' },
  },
  thresholds: {
    ROUTINE: { percent: '51', comparison: 'AT_LEAST', label: 'Decision of the CoC (general)', source: { instrument: CODE, provision: 's.21(8)', note: 'TO VERIFY' } },
    SECTION_28: { percent: '66', comparison: 'AT_LEAST', label: 'Prior approval under section 28', source: { instrument: CODE, provision: 's.28(3)', note: 'TO VERIFY' } },
    RP_APPOINT_OR_REPLACE: { percent: '66', comparison: 'AT_LEAST', label: 'Appoint or replace the resolution professional', source: { instrument: CODE, provision: 's.22, s.27', note: 'TO VERIFY' } },
    EXTEND_CIRP: { percent: '66', comparison: 'AT_LEAST', label: 'Extension of the CIRP period', source: { instrument: CODE, provision: 's.12(2)', note: 'TO VERIFY' } },
    RESOLUTION_PLAN: { percent: '66', comparison: 'AT_LEAST', label: 'Approval of a resolution plan', source: { instrument: CODE, provision: 's.30(4)', note: 'TO VERIFY' } },
    LIQUIDATION: { percent: '66', comparison: 'AT_LEAST', label: 'Decision to liquidate', source: { instrument: CODE, provision: 's.33(2)', note: 'TO VERIFY' } },
    WITHDRAWAL_12A: { percent: '90', comparison: 'AT_LEAST', label: 'Withdrawal of the application (section 12A)', source: { instrument: CODE, provision: 's.12A', note: 'TO VERIFY' } },
  },
  rounding: { totalTolerancePercent: '0.01' },
  sources: [
    { instrument: CODE, provision: 'ss. 12, 12A, 21, 22, 24, 27, 28, 30, 33' },
    { instrument: REGS, provision: 'regs. 18–26' },
  ],
};

export const PACKS: CocRulePack[] = [SYNTHETIC_PACK, DRAFT_CIRP_PACK];

export type PackChoice =
  | { ok: true; pack: CocRulePack; finalisable: boolean; note: string | null }
  | { ok: false; reason: 'UNSUPPORTED_ROUTE' | 'NO_PACK_FOR_DATE' | 'AMBIGUOUS'; message: string };

/**
 * The pack that governs a meeting: by process route and meeting date. Synthetic packs are used only
 * when asked for (tests and demonstration). Only an APPROVED pack lets a decision be finalised.
 */
export function selectPack(packs: CocRulePack[], route: Route, onDate: string, opts: { synthetic?: boolean } = {}): PackChoice {
  const pool = packs.filter((p) => (opts.synthetic ? p.status === 'SYNTHETIC' : p.status !== 'SYNTHETIC') && p.route === route);
  if (!pool.length) return { ok: false, reason: 'UNSUPPORTED_ROUTE', message: `No CoC rule pack exists for ${route}. Decisions stay "review required".` };
  const live = pool.filter((p) => p.effectiveFrom <= onDate && (p.effectiveTo === null || onDate <= p.effectiveTo));
  if (!live.length) return { ok: false, reason: 'NO_PACK_FOR_DATE', message: `No CoC rule pack covers ${onDate}.` };
  if (live.length > 1) {
    const approved = live.filter((p) => p.status === 'APPROVED');
    if (approved.length !== 1) return { ok: false, reason: 'AMBIGUOUS', message: `More than one CoC rule pack covers ${onDate}; the legal reviewer must retire one.` };
    return { ok: true, pack: approved[0], finalisable: true, note: null };
  }
  const pack = live[0];
  return {
    ok: true,
    pack,
    finalisable: pack.status === 'APPROVED',
    note: pack.status === 'APPROVED' ? null : pack.status === 'DRAFT' ? 'Rule pack not yet approved by the legal reviewer: results are provisional and cannot be finalised.' : 'Test rules: not for a live case.',
  };
}

/** Problems with a pack's own data (used when the legal reviewer edits it). */
export function packProblems(p: CocRulePack): string[] {
  const out: string[] = [];
  const pct = (s: string) => /^\d{1,3}(\.\d{1,4})?$/.test(s) && Number(s) > 0 && Number(s) <= 100;
  if (!pct(p.quorum.percent)) out.push('Quorum must be a percentage between 0 and 100.');
  for (const [k, t] of Object.entries(p.thresholds)) if (!pct(t.percent)) out.push(`Threshold ${k} must be a percentage between 0 and 100.`);
  if (p.notice.minDays < 0) out.push('Notice days cannot be negative.');
  if (p.voting.windowMinHours > p.voting.windowMaxHours) out.push('The voting window minimum is longer than its maximum.');
  if (p.effectiveTo && p.effectiveTo < p.effectiveFrom) out.push('The pack ends before it starts.');
  if (p.status === 'APPROVED' && (!p.approvedBy || !p.approvedOn)) out.push('An approved pack must name who approved it and when.');
  return out;
}
