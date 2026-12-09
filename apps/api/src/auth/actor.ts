import { createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AppUser } from '@prisma/client';
import { Capability, Capacity, CAPACITY_LABEL, can } from '../access/capacities';
import { Area, AREA_LABEL, CheckArea, Duty, Rights, someoneCanCheck } from '../access/rights';

/** The signed-in person acting on one case in one capacity (PLT-01: "active case context"). */
export interface CaseActor {
  userId: string;
  name: string;
  email: string;
  caseId: string;
  assignmentId: string;
  capacity: Capacity;
  representedPartyId: string | null;
  /** Correlation id of the request, recorded in audit events. */
  requestId: string;
  /** Holds the appointment (IRP, RP or liquidator): approves, does not prepare CoC papers or accounts. */
  isAppointed: boolean;
  /** One-person setting on this case: the appointed professional may also check. */
  rpMayCheck: boolean;
  /** What this person makes and checks on this case. */
  rights: Rights;
  /** Practice seat of a team member (null for others). */
  duty: Duty | null;
}

/** Areas a capability works in, for team members whose rights are set per area. */
const CAP_AREA: Partial<Record<Capability, Area>> = {
  CASE_EDIT: 'CASE', ACCESS_PROPOSE: 'PEOPLE', DOC_UPLOAD: 'DOCUMENTS', CALENDAR_EDIT: 'CALENDAR', HEARING_VERIFY: 'CALENDAR', IBBI_FETCH: 'CASE',
};

const CAPABILITY_TEXT: Record<Capability, string> = {
  CASE_VIEW: 'view this case',
  CASE_EDIT: "change the case's details",
  ACCESS_PROPOSE: 'invite people to this case',
  ACCESS_APPROVE: 'approve or remove access to this case',
  DOC_UPLOAD: 'add documents to this case',
  CALENDAR_EDIT: "change the case's calendar",
  HEARING_VERIFY: 'verify hearing and meeting details',
  IBBI_FETCH: 'fetch documents from IBBI for this case',
  AUDIT_VIEW: "see this case's audit trail",
  COC_PREPARE: 'prepare CoC registers, meetings and notices',
  COC_APPROVE: 'approve the creditor register or notices, or confirm outcomes',
};

/**
 * Refuses an action the acting capacity cannot take. For preparing CoC papers (COC_PREPARE) name the
 * area: only someone with maker rights in it may prepare, and the appointed professional never does.
 */
export function requireCap(actor: CaseActor, cap: Capability, area?: Area) {
  if (!can(actor.capacity, cap)) {
    throw new ForbiddenException({
      code: 'CAPACITY_CANNOT',
      message: `Acting as ${CAPACITY_LABEL[actor.capacity].toLowerCase()}, you cannot ${CAPABILITY_TEXT[cap]}.`,
    });
  }
  const a = area ?? CAP_AREA[cap];
  if (!a || !actor.rights) return;
  if (cap === 'COC_PREPARE' && actor.isAppointed) {
    throw new ForbiddenException({ code: 'APPROVER_DOES_NOT_PREPARE', message: `Your team prepares the ${AREA_LABEL[a]}; you approve it. Assign a maker for this area on the Team tab.` });
  }
  if (actor.capacity === 'COORDINATOR' && !actor.rights.maker.includes(a)) {
    throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: `You do not prepare ${AREA_LABEL[a]} on this case. The appointed professional sets this on the Team tab.` });
  }
}

/** Refuses checking in an area the person does not check, or an entry they prepared. */
export function requireCheck(actor: CaseActor, area: CheckArea, makerId: string) {
  if (!actor.rights.checker.includes(area)) throw new ForbiddenException({ code: 'NO_CHECKER_RIGHT', message: `You do not check ${AREA_LABEL[area]} on this case.` });
  if (makerId === actor.userId) throw new ForbiddenException({ code: 'SELF_CHECK', message: 'Someone other than the person who prepared this must check it.' });
}

/**
 * The appointed professional approves only what someone else prepared and someone checked (one-person
 * setting: the professional may have checked it).
 */
export function requireApproval(actor: CaseActor, entry: { makerId: string; checkedById: string | null }) {
  if (!actor.isAppointed) throw new ForbiddenException({ code: 'APPROVER_ONLY', message: 'Only the appointed professional approves this.' });
  if (entry.makerId === actor.userId) throw new ForbiddenException({ code: 'SELF_APPROVAL', message: 'You prepared this, so you cannot approve it.' });
  if (!entry.checkedById) throw new ForbiddenException({ code: 'NOT_CHECKED', message: 'This has not been checked yet. A checker must check it before you approve it.' });
  if (entry.checkedById === actor.userId && !actor.rpMayCheck) throw new ForbiddenException({ code: 'CHECKER_APPROVES', message: 'The person who checked this cannot also approve it.' });
}

/** Refuses sending something for checking when nobody else on the case could check it (AGCSCM AREA_NO_CHECKER). */
export function assertAreaHasChecker(team: { userId: string; rights: Rights }[], makerId: string, area: CheckArea) {
  if (!someoneCanCheck(team, makerId, area)) {
    throw new ForbiddenException({ code: 'AREA_NO_CHECKER', message: `Nobody else on this case checks ${AREA_LABEL[area]}. Ask the appointed professional to give someone checker rights on the Team tab.` });
  }
}

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): CaseActor => ctx.switchToHttp().getRequest().actor);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AppUser => ctx.switchToHttp().getRequest().user);
