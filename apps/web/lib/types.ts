// Shapes returned by the AG Insolvency API (apps/api). Kept by hand, small on purpose.

export interface Me {
  id: string;
  email: string;
  name: string;
  ibbiRegNo: string | null;
  platformRole: string | null;
  organisations: { id: string; name: string; kind: string; isAdmin: boolean }[];
}

export interface CapacityRef {
  assignmentId: string;
  capacity: string;
  label: string;
  party?: string | null;
}

export interface Join {
  kind: 'OPEN' | 'NONE';
  url?: string;
  official?: boolean;
  reason?: string;
}

export interface MyCase {
  caseId: string;
  debtorName: string;
  debtorCin: string | null;
  internalRef: string;
  ownerOrg: string;
  route: string;
  status: string;
  commencementDate: string | null;
  processDay: number | null;
  capacities: CapacityRef[];
  nextEvent: { id: string; type: string; title: string; startsAt: string; state: string; stateLabel: string } | null;
  pendingApprovals: number;
}

export interface UpcomingItem {
  id: string;
  caseId: string;
  debtorName: string;
  internalRef: string;
  type: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  state: string;
  stateLabel: string;
  join: Join;
}

export interface Party { id: string; kind: string; name: string; identifier: string | null }
export interface Proceeding {
  id: string; forum: string; bench: string | null; docketRaw: string; kind: string; filedOn: string | null; decidedOn: string | null;
  /** IA register (directors/ia-rules.ts). */
  filedByPartyId?: string | null; filedByName?: string | null; respondentPartyIds?: string[]; prayer?: string | null; reliefSections?: string[]; status?: string;
  nextHearingOn?: string | null; nextItemNo?: string | null; replyDueOn?: string | null; orders?: { on: string; summary: string; documentId?: string | null }[];
}

export interface CaseOverview {
  case: {
    id: string; debtorName: string; debtorCin: string | null; internalRef: string; ownerOrg: string; route: string; status: string;
    commencementDate: string | null; provenance: string | null; version: number; processDay: number | null;
  };
  actingAs: CapacityRef & { capabilities: string[]; partyId: string | null; isAppointed: boolean; rpMayCheck: boolean; rights: { maker: string[]; checker: string[]; download: boolean }; duty: string | null; userId: string };
  otherCapacities: CapacityRef[];
  proceedings: Proceeding[];
  parties: Party[];
}

export interface CalendarItem {
  id: string; type: string; title: string; startsAt: string; endsAt: string | null; timezone: string; audience: string;
  state: string; stateLabel: string; itemNo: string | null; proceeding: { forum: string; bench: string | null; docketRaw: string } | null;
  officialUrl: string | null; source: string | null; checkedAt: string | null; supersedesId: string | null; join: Join;
}

export interface DocItem {
  id: string; title: string; category: string; audience: string; partyId: string | null; source: string; sourceUrl: string | null; createdAt: string; versions: number;
  latest: { versionNo: number; fileName: string; size: number; sha256: string; scanVerdict: string; verification: string; sourceFetchedAt: string | null; createdAt: string } | null;
  /** Directors' room documents only. */
  room?: { sharedBy: string; byMe: boolean; with: { name: string; reviewed: boolean }[]; pending: boolean; message: string | null } | null;
}

export interface People {
  assignments: { id: string; name: string; email: string | null; ibbiRegNo: string | null; capacity: string; label: string; party: string | null; state: string; inForce: boolean; authorityNote: string | null; effectiveFrom: string; effectiveTo: string | null; endedReason: string | null; isMe: boolean }[];
  invitations: { id: string; email: string; capacity: string; label: string; party: string | null; expiresAt: string; preApproved: boolean }[];
}

export interface IbbiView {
  lookupId: string; fetchedAt: string; url: string; cached: boolean; disclaimer: string;
  sections: { key: string; label: string; url: string }[];
  result: {
    cin: string | null; debtorName: string | null; totalRecords: number | null; warnings: string[];
    claims: { debtor: string; professional: string; version: number; asOn: string; viewUrl: string | null }[];
    documents: { text: string; url: string }[];
  };
}

export const CAPACITY_OPTIONS: [string, string][] = [
  ['IRP', 'Interim Resolution Professional'], ['RP', 'Resolution Professional'], ['LIQUIDATOR', 'Liquidator'], ['COORDINATOR', 'Case coordinator'],
  ['FINANCIAL_CREDITOR', 'Financial creditor'], ['OPERATIONAL_CREDITOR', 'Operational creditor'], ['SUSPENDED_DIRECTOR', 'Suspended director'],
  ['COUNSEL', 'Counsel'], ['RESOLUTION_APPLICANT', 'Resolution applicant'], ['SUPPORT', 'Product support'],
];
export const PARTY_BOUND = ['FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'COUNSEL', 'RESOLUTION_APPLICANT'];

export const ROUTE_LABEL: Record<string, string> = {
  CIRP: 'CIRP', PPIRP: 'Pre-packaged (PPIRP)', LIQUIDATION: 'Liquidation', VOLUNTARY_LIQUIDATION: 'Voluntary liquidation', PRE_ADMISSION: 'Before admission',
};
export const EVENT_TYPE_LABEL: Record<string, string> = { COC_MEETING: 'CoC meeting', TRIBUNAL_HEARING: 'Tribunal hearing', DEADLINE: 'Deadline', OTHER: 'Other' };
export const AUDIENCE_LABEL: Record<string, string> = { TEAM: "RP's team only", PARTICIPANTS: 'Everyone on the case', PARTY: 'One party (and the team)', APPLICANTS: 'Data room (resolution applicants and the team)' };
export const PRIVATE_LABEL = 'Private to the party';
export const ROOM_LABEL = "Directors' room";
export const VERIFICATION_LABEL: Record<string, string> = { UNVERIFIED: 'Uploaded', IBBI_COPY: 'IBBI copy – not checked with the court', ISSUER_MATCHED: 'Matched with the issuing court' };
