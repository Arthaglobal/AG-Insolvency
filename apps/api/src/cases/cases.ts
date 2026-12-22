import { Body, Controller, ForbiddenException, Get, Headers, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, PreconditionFailedException, UseGuards } from '@nestjs/common';
import { AppUser } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { APPOINTED, CAPACITY_LABEL, capabilitiesOf, Capacity, TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, CurrentUser, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { IA_STATUSES, iaProblems, RELIEF_SECTIONS } from '../directors/ia-rules';
import { debtorIdKind, normaliseDebtorId, normaliseDocket, processDay, versionMatches } from './case-rules';

const ROUTES = ['CIRP', 'PPIRP', 'LIQUIDATION', 'VOLUNTARY_LIQUIDATION', 'PRE_ADMISSION'] as const;
const OPENER_CAPACITIES = ['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR'] as const;

const OpenCase = z.object({
  ownerOrgId: Uuid,
  debtorName: z.string().trim().min(2).max(300),
  debtorCin: z.string().trim().max(30).optional().nullable(),
  internalRef: z.string().trim().min(1).max(60),
  route: z.enum(ROUTES),
  commencementDate: DateOnly.optional().nullable(),
  provenance: z.string().trim().max(500).optional().nullable(),
  /** The capacity in which the person opening the case acts. */
  myCapacity: z.enum(OPENER_CAPACITIES),
  /** What authorises it: for an IRP/RP, the appointment order. */
  authorityNote: z.string().trim().min(3).max(500),
  /** The IBBI look-up made during setup, to link it to the new case. */
  ibbiLookupId: Uuid.optional().nullable(),
}).strict();

const EditCase = z.object({
  debtorName: z.string().trim().min(2).max(300).optional(),
  debtorCin: z.string().trim().max(30).nullable().optional(),
  route: z.enum(ROUTES).optional(),
  commencementDate: DateOnly.nullable().optional(),
  provenance: z.string().trim().max(500).nullable().optional(),
  status: z.enum(['ACTIVE', 'CLOSED']).optional(),
}).strict();

const FORUMS = ['NCLT', 'NCLAT', 'SUPREME_COURT', 'HIGH_COURT', 'DRT', 'OTHER'] as const;
const NewProceeding = z.object({
  forum: z.enum(FORUMS),
  bench: z.string().trim().max(100).optional().nullable(),
  docketRaw: z.string().trim().min(3).max(200),
  kind: z.string().trim().min(2).max(100),
  filedOn: DateOnly.optional().nullable(),
  decidedOn: DateOnly.optional().nullable(),
  parentId: Uuid.optional().nullable(),
}).strict();

/** The IA register fields of a proceeding (directors/ia-rules.ts), entered by the team by hand. */
const IaFields = z.object({
  filedOn: DateOnly.nullable().optional(),
  decidedOn: DateOnly.nullable().optional(),
  filedByPartyId: Uuid.nullable().optional(),
  filedByName: z.string().trim().max(300).nullable().optional(),
  respondentPartyIds: z.array(Uuid).max(50).optional(),
  prayer: z.string().trim().max(5000).nullable().optional(),
  reliefSections: z.array(z.enum(RELIEF_SECTIONS)).max(5).optional(),
  status: z.enum(IA_STATUSES).optional(),
  nextHearingOn: DateOnly.nullable().optional(),
  nextItemNo: z.string().trim().max(20).nullable().optional(),
  replyDueOn: DateOnly.nullable().optional(),
}).strict();
const NewOrder = z.object({ on: DateOnly, summary: z.string().trim().min(3).max(2000), documentId: Uuid.nullable().optional(), status: z.enum(IA_STATUSES).optional() }).strict();
const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const PARTY_KINDS = ['CORPORATE_DEBTOR', 'FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'RESOLUTION_APPLICANT', 'OTHER'] as const;
const NewParty = z.object({
  kind: z.enum(PARTY_KINDS),
  name: z.string().trim().min(2).max(300),
  identifier: z.string().trim().max(40).optional().nullable(),
}).strict();

const day = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : s === null ? null : undefined);

function debtorIdOrNull(raw: string | null | undefined): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw.trim() === '') return null;
  refuseIf(debtorIdKind(raw) ? [] : ['Enter the CIN (21 characters, for example U17111TG2010PTC012345) or LLPIN (for example AAB-1234).']);
  return normaliseDebtorId(raw);
}

/**
 * Case setup and identity (SC-02): debtor, process route, appointment details, proceedings and
 * parties, with where each fact came from.
 */
@Controller()
@UseGuards(AuthGuard)
export class CasesController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Opens a case for an organisation. The person opening it must be an administrator of that
   * organisation; they act on it in the capacity they choose, on the authority they record.
   */
  @Post('cases')
  async open(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const b = parse(OpenCase, body);
    const member = await this.prisma.orgMember.findUnique({ where: { orgId_userId: { orgId: b.ownerOrgId, userId: user.id } }, include: { org: true } });
    if (!member?.isAdmin) throw new ForbiddenException({ code: 'NOT_ORG_ADMIN', message: "Only your organisation's administrators can open a case." });
    if (member.org.kind !== 'IP_PRACTICE') throw new ForbiddenException({ code: 'PRACTICE_ONLY', message: 'A CIRP case is opened by the insolvency practice of the appointed professional.' });
    const debtorCin = debtorIdOrNull(b.debtorCin) ?? null;
    const caseId = randomUUID();
    return this.prisma.withCase(caseId, async (tx) => {
      const c = await tx.insolvencyCase.create({
        data: {
          id: caseId, ownerOrgId: b.ownerOrgId, debtorName: b.debtorName, debtorCin, internalRef: b.internalRef, route: b.route,
          commencementDate: day(b.commencementDate) ?? null, provenance: b.provenance ?? null, createdById: user.id,
        },
      });
      const debtor = await tx.party.create({ data: { caseId, kind: 'CORPORATE_DEBTOR', name: b.debtorName, identifier: debtorCin } });
      const a = await tx.caseAssignment.create({
        data: {
          caseId, userId: user.id, capacity: b.myCapacity, authorityNote: b.authorityNote, state: 'ACTIVE',
          proposedById: user.id, approvedById: user.id, approvedAt: new Date(),
        },
      });
      if (b.ibbiLookupId) {
        await tx.ibbiLookup.updateMany({ where: { id: b.ibbiLookupId, requestedById: user.id, caseId: null }, data: { caseId } });
      }
      await writeAudit(tx, {
        caseId, actorId: user.id, capacity: b.myCapacity, action: 'CASE_OPENED', entityType: 'Case', entityId: caseId,
        details: { debtorName: b.debtorName, debtorCin, internalRef: b.internalRef, route: b.route, authorityNote: b.authorityNote, debtorPartyId: debtor.id, assignmentId: a.id },
      });
      return { caseId: c.id, assignmentId: a.id };
    });
  }

  @Get('cases/:caseId')
  async overview(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const now = new Date();
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, include: { ownerOrg: { select: { name: true } } } });
      const [proceedings, parties, myOther] = await Promise.all([
        tx.proceeding.findMany({ where: { caseId: actor.caseId }, orderBy: { createdAt: 'asc' } }),
        tx.party.findMany({ where: { caseId: actor.caseId }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] }),
        this.prisma.caseAssignment.findMany({ where: { caseId: actor.caseId, userId: actor.userId, state: 'ACTIVE' }, select: { id: true, capacity: true } }),
      ]);
      const team = TEAM.includes(actor.capacity);
      return {
        case: {
          id: c.id, debtorName: c.debtorName, debtorCin: c.debtorCin, internalRef: c.internalRef, ownerOrg: c.ownerOrg.name,
          route: c.route, status: c.status, commencementDate: c.commencementDate, provenance: c.provenance, version: c.version,
          processDay: c.commencementDate ? processDay(c.commencementDate, now) : null,
        },
        actingAs: {
          assignmentId: actor.assignmentId, capacity: actor.capacity, label: CAPACITY_LABEL[actor.capacity], partyId: actor.representedPartyId,
          party: actor.representedPartyId ? parties.find((p) => p.id === actor.representedPartyId)?.name ?? null : null,
          // The appointed professional approves; preparing is the team's work (maker/checker).
          capabilities: capabilitiesOf(actor.capacity).filter((c) => !(c === 'COC_PREPARE' && actor.isAppointed)),
          isAppointed: actor.isAppointed, rpMayCheck: actor.rpMayCheck, rights: actor.rights, duty: actor.duty, userId: actor.userId,
        },
        otherCapacities: myOther.filter((a) => a.id !== actor.assignmentId).map((a) => ({ assignmentId: a.id, capacity: a.capacity, label: CAPACITY_LABEL[a.capacity as Capacity] })),
        proceedings,
        // Outsiders see the parties' names (they are in the public record); identifiers only for the team.
        parties: parties.map((p) => ({ id: p.id, kind: p.kind, name: p.name, identifier: team ? p.identifier : null })),
      };
    });
  }

  @Patch('cases/:caseId')
  async edit(@CurrentActor() actor: CaseActor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(EditCase, body);
    if (b.status && !APPOINTED.includes(actor.capacity)) throw new ForbiddenException({ code: 'CAPACITY_CANNOT', message: 'Only the appointed professional can close or reopen the case.' });
    const debtorCin = debtorIdOrNull(b.debtorCin);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const before = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId } });
      if (!versionMatches(ifMatch, before.version)) {
        throw new PreconditionFailedException({ code: 'STALE_VERSION', message: 'Someone else changed this case after you opened it. Reload to see their changes, then try again.' });
      }
      const data = {
        ...(b.debtorName !== undefined ? { debtorName: b.debtorName } : {}),
        ...(debtorCin !== undefined ? { debtorCin } : {}),
        ...(b.route !== undefined ? { route: b.route } : {}),
        ...(b.commencementDate !== undefined ? { commencementDate: day(b.commencementDate) } : {}),
        ...(b.provenance !== undefined ? { provenance: b.provenance } : {}),
        ...(b.status !== undefined ? { status: b.status } : {}),
      };
      // The version check and the update are one statement, so two saves cannot both win.
      const updated = await tx.insolvencyCase.updateMany({ where: { id: actor.caseId, version: before.version }, data: { ...data, version: { increment: 1 } } });
      if (updated.count !== 1) throw new PreconditionFailedException({ code: 'STALE_VERSION', message: 'Someone else changed this case after you opened it. Reload and try again.' });
      const changed = Object.fromEntries(Object.keys(data).map((k) => [k, { from: (before as Record<string, unknown>)[k] ?? null, to: (data as Record<string, unknown>)[k] ?? null }]));
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CASE_EDITED', entityType: 'Case', entityId: actor.caseId, details: JSON.parse(JSON.stringify({ changed })), correlationId: actor.requestId });
      return { version: before.version + 1 };
    });
  }

  @Post('cases/:caseId/proceedings')
  async addProceeding(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(NewProceeding, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      if (b.parentId) await tx.proceeding.findFirstOrThrow({ where: { id: b.parentId, caseId: actor.caseId } });
      const p = await tx.proceeding.create({
        data: {
          caseId: actor.caseId, forum: b.forum, bench: b.bench ?? null, docketRaw: b.docketRaw, docketNormalised: normaliseDocket(b.docketRaw), kind: b.kind,
          filedOn: day(b.filedOn) ?? null, decidedOn: day(b.decidedOn) ?? null, parentId: b.parentId ?? null, createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PROCEEDING_ADDED', entityType: 'Proceeding', entityId: p.id, details: { forum: p.forum, bench: p.bench, docket: p.docketRaw, kind: p.kind }, correlationId: actor.requestId });
      return p;
    });
  }

  /** Updates a proceeding's IA register entry: filed by, against whom, prayer, relief, status, next date, reply date. */
  @Patch('cases/:caseId/proceedings/:id')
  async editProceeding(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(IaFields, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const before = await tx.proceeding.findFirst({ where: { id, caseId: actor.caseId } });
      if (!before) throw new NotFoundException('No such proceeding on this case.');
      const partyIds = new Set((await tx.party.findMany({ where: { caseId: actor.caseId }, select: { id: true } })).map((p) => p.id));
      if (b.filedByPartyId && !partyIds.has(b.filedByPartyId)) refuseIf(['The filing party must be a party on this case.']);
      refuseIf(iaProblems({ ...b, filedOn: b.filedOn !== undefined ? b.filedOn : isoDay(before.filedOn), orders: before.orders as { on: string; summary: string }[] }, partyIds));
      const data = {
        ...(b.filedOn !== undefined ? { filedOn: day(b.filedOn) } : {}),
        ...(b.decidedOn !== undefined ? { decidedOn: day(b.decidedOn) } : {}),
        ...(b.filedByPartyId !== undefined ? { filedByPartyId: b.filedByPartyId } : {}),
        ...(b.filedByName !== undefined ? { filedByName: b.filedByName } : {}),
        ...(b.respondentPartyIds !== undefined ? { respondentPartyIds: b.respondentPartyIds } : {}),
        ...(b.prayer !== undefined ? { prayer: b.prayer } : {}),
        ...(b.reliefSections !== undefined ? { reliefSections: b.reliefSections } : {}),
        ...(b.status !== undefined ? { status: b.status } : {}),
        ...(b.nextHearingOn !== undefined ? { nextHearingOn: day(b.nextHearingOn) } : {}),
        ...(b.nextItemNo !== undefined ? { nextItemNo: b.nextItemNo } : {}),
        ...(b.replyDueOn !== undefined ? { replyDueOn: day(b.replyDueOn) } : {}),
      };
      await tx.proceeding.update({ where: { id }, data });
      const changed = Object.fromEntries(Object.keys(data).map((k) => [k, { from: (before as Record<string, unknown>)[k] ?? null, to: (data as Record<string, unknown>)[k] ?? null }]));
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PROCEEDING_REGISTER_EDITED', entityType: 'Proceeding', entityId: id, details: JSON.parse(JSON.stringify({ docket: before.docketRaw, changed })), correlationId: actor.requestId });
      return { ok: true };
    });
  }

  /** Records an order passed on a proceeding (it starts the s.61 appeal period); optionally its new status. */
  @Post('cases/:caseId/proceedings/:id/orders')
  async addOrder(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(NewOrder, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const p = await tx.proceeding.findFirst({ where: { id, caseId: actor.caseId } });
      if (!p) throw new NotFoundException('No such proceeding on this case.');
      if (b.documentId) await tx.document.findFirstOrThrow({ where: { id: b.documentId, caseId: actor.caseId } });
      const orders = [...(p.orders as { on: string; summary: string; documentId?: string | null }[])];
      refuseIf(iaProblems({ filedOn: isoDay(p.filedOn), orders: [{ on: b.on, summary: b.summary }] }, new Set()));
      if (orders.some((o) => o.on === b.on && o.summary === b.summary)) refuseIf(['This order is already recorded.']);
      orders.push({ on: b.on, summary: b.summary, documentId: b.documentId ?? null });
      orders.sort((x, y) => x.on.localeCompare(y.on));
      await tx.proceeding.update({ where: { id }, data: { orders, ...(b.status ? { status: b.status } : {}) } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PROCEEDING_ORDER_RECORDED', entityType: 'Proceeding', entityId: id, details: { docket: p.docketRaw, on: b.on, summary: b.summary, documentId: b.documentId ?? null, status: b.status ?? null }, correlationId: actor.requestId });
      return { ok: true, orders: orders.length };
    });
  }

  @Post('cases/:caseId/parties')
  async addParty(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(NewParty, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const p = await tx.party.create({ data: { caseId: actor.caseId, kind: b.kind, name: b.name, identifier: b.identifier ?? null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PARTY_ADDED', entityType: 'Party', entityId: p.id, details: { kind: p.kind, name: p.name }, correlationId: actor.requestId });
      return p;
    });
  }
}

@Module({ controllers: [CasesController] })
export class CasesModule {}
