import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { timeline, indiaDate } from '../cases/timeline-rules';
import { dueOn, formByCode } from '../cases/filing-rules';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import {
  canMovePlan, canMovePufe, DRAFT_CIRP_MILESTONES, dueSoon, MilestoneStatus, MilestoneView, modelDueOn, overdue, PLAN_STATUSES, planMoveProblems, PUFE_KINDS, PUFE_LABEL, PUFE_STATUSES,
  pufeMoveProblems, pufeProblems, PufeKind, statusProblems, summary, WORKSTREAM_LABEL, Workstream,
} from './process-rules';
import { playbookFor, SECTOR_LABEL, SECTORS } from './playbooks';

const PACK = DRAFT_CIRP_MILESTONES;
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string) => new Date(`${s}T00:00:00Z`);

const MoveMilestone = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE', 'NOT_APPLICABLE']),
  doneOn: DateOnly.nullable().optional(),
  evidence: z.string().trim().max(1000).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  dueOn: DateOnly.nullable().optional(),
  ownerUserId: Uuid.nullable().optional(),
  ownerName: z.string().trim().max(200).nullable().optional(),
}).strict();

const NewPufe = z.object({
  kind: z.enum(PUFE_KINDS), counterparty: z.string().trim().max(200), relatedParty: z.boolean().default(false), description: z.string().trim().max(2000),
  amount: z.string().trim().nullable().optional(), transactionOn: DateOnly.nullable().optional(), auditorName: z.string().trim().max(200).nullable().optional(),
  concernsPartyIds: z.array(Uuid).max(20).optional(), sharedWithConcerned: z.boolean().optional(),
}).strict();
const Rupees = z.string().trim().regex(/^\d{1,13}(\.\d{1,2})?$/, 'Rupees, e.g. 1250000.00');
const Distribution = z.object({ rows: z.array(z.object({ cls: z.string().trim().min(2).max(120), admitted: Rupees, payable: Rupees }).strict()).max(20) }).strict();
/** Order of priority in liquidation (s.53), which also sets the floor for operational and dissenting financial creditors under a plan (s.30(2)(b)). TO VERIFY. */
const WATERFALL = {
  order: [
    'Insolvency resolution process costs and liquidation costs, paid in full',
    'Workmen\'s dues for 24 months before the liquidation commencement date, and debts of secured creditors who relinquish their security (equally)',
    'Wages and unpaid dues of employees other than workmen, for 12 months',
    'Financial debts owed to unsecured creditors',
    'Amounts due to the Central and State Governments (for two years) and debts of secured creditors for any unpaid amount after enforcing security (equally)',
    'Any remaining debts and dues',
    'Preference shareholders',
    'Equity shareholders or partners',
  ],
  ref: 's.53',
  floor: 'Under a resolution plan, operational creditors, and financial creditors who did not vote for the plan, must receive at least what they would get in liquidation under s.53, or what they would get if the plan amount were distributed in the s.53 order, whichever is higher.',
  floorRef: 's.30(2)(b)',
};
const Concerns = z.object({ concernsPartyIds: z.array(Uuid).max(20), sharedWithConcerned: z.boolean() }).strict();
const MovePufe = z.object({
  status: z.enum(PUFE_STATUSES), opinionOn: DateOnly.nullable().optional(), determinationOn: DateOnly.nullable().optional(), applicationRef: z.string().trim().max(300).nullable().optional(),
  applicationOn: DateOnly.nullable().optional(), orderRef: z.string().trim().max(300).nullable().optional(), orderOn: DateOnly.nullable().optional(), reason: z.string().trim().max(1000).nullable().optional(),
  evidenceDocIds: z.array(Uuid).max(50).optional(),
}).strict();

const NewPlan = z.object({ applicantName: z.string().trim().min(2).max(200), applicantPartyId: Uuid.nullable().optional(), receivedOn: DateOnly, planValue: z.string().trim().regex(/^\d{1,13}(\.\d{1,2})?$/).nullable().optional(), documentId: Uuid.nullable().optional(), notes: z.string().trim().max(2000).nullable().optional() }).strict();
const MovePlan = z.object({ status: z.enum(PLAN_STATUSES), decisionId: Uuid.nullable().optional(), orderRef: z.string().trim().max(300).nullable().optional(), orderOn: DateOnly.nullable().optional(), reason: z.string().trim().max(1000).nullable().optional() }).strict();

const team = (a: CaseActor) => a.isAppointed || a.capacity === 'COORDINATOR';
/** The appointed professional and team members with maker rights in case records keep the plan. */
function requirePlanner(actor: CaseActor) {
  if (!(actor.isAppointed || actor.rights.maker.includes('CASE'))) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'You do not keep the process plan on this case. The appointed professional sets this on the Team tab.' });
}

/**
 * The RP's process plan: milestones from the model timeline (reg. 40A) with their due dates moving
 * with the CIRP clock, the register of avoidance transactions (reg. 35A), and the resolution-plan
 * track. The team keeps it; creditors see the milestones' status and the plans put to vote.
 */
@Controller('cases/:caseId/process')
@UseGuards(AuthGuard)
export class ProcessController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async plan(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const all = team(actor);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true, route: true, sector: true, msme: true } });
      const playbook = playbookFor(c.sector);
      const defs = [...PACK.milestones, ...(playbook?.steps ?? [])];
      const commencement = iso(c.commencementDate);
      const today = indiaDate(new Date());
      const entries = await tx.cirpTimelineEntry.findMany({ where: { caseId: actor.caseId } });
      const excluded = commencement ? timeline(commencement, entries.map((e) => ({ kind: e.kind, days: e.days, orderRef: e.orderRef, orderDate: iso(e.orderDate) })), today).excludedDays : 0;
      const stored = new Map((await tx.caseMilestone.findMany({ where: { caseId: actor.caseId } })).map((m) => [m.key, m]));
      // Outsiders see the public shape of the process: creditors the claims, resolution and court
      // steps; a resolution applicant only the resolution dates; never the avoidance review.
      const allowed: Workstream[] = all ? ['OPERATIONS', 'CLAIMS', 'PUFE', 'RESOLUTION', 'COURT'] : actor.capacity === 'RESOLUTION_APPLICANT' ? ['RESOLUTION'] : ['CLAIMS', 'RESOLUTION', 'COURT'];
      const rows: MilestoneView[] = defs.filter((def) => allowed.includes(def.workstream)).map((def) => {
        const m = stored.get(def.key);
        const status = (m?.status ?? 'PENDING') as MilestoneStatus;
        const dueOn = iso(m?.dueOn) ?? (commencement ? modelDueOn(commencement, def, excluded) : null);
        return { ...def, dueOn, status, doneOn: iso(m?.doneOn), overdueDays: overdue(dueOn, status, today), dueSoon: dueSoon(dueOn, status, today),
          ...(all ? { ownerName: m?.ownerName ?? null, evidence: m?.evidence ?? null, note: m?.note ?? null, customDue: Boolean(m?.dueOn) } : {}) } as MilestoneView;
      });
      const pufe = all ? await tx.avoidanceTransaction.findMany({ where: { caseId: actor.caseId }, orderBy: { createdAt: 'asc' } }) : [];
      // Rival plans are confidential to the CoC until one is approved: others see how many were received
      // and the stage; after the CoC approves a plan, its applicant, value and distribution (Venkat, 7 Dec 2026).
      const allPlans = await tx.resolutionPlan.findMany({ where: { caseId: actor.caseId }, orderBy: { receivedOn: 'asc' } });
      const APPROVED = ['APPROVED_BY_COC', 'SUBMITTED_TO_AA', 'APPROVED_BY_AA'];
      const plans = all ? allPlans : allPlans.filter((p) => APPROVED.includes(p.status));
      const planSummary = { received: allPlans.length, putToVote: allPlans.filter((p) => ['PUT_TO_VOTE', 'APPROVED_BY_COC', 'REJECTED_BY_COC', 'SUBMITTED_TO_AA', 'APPROVED_BY_AA'].includes(p.status)).length, approved: allPlans.some((p) => APPROVED.includes(p.status)) };
      return {
        pack: { id: PACK.id, version: PACK.version, status: PACK.status, note: PACK.status === 'APPROVED' ? null : 'Model days are from reg. 40A as published and are marked for the legal reviewer to confirm.' },
        msme: c.msme, sector: c.sector, sectorLabel: c.sector ? SECTOR_LABEL[c.sector as keyof typeof SECTOR_LABEL] ?? c.sector : null, sectors: SECTORS.map((k) => ({ code: k, label: SECTOR_LABEL[k] })), playbook: playbook ? { sector: playbook.sector, version: playbook.version, status: playbook.status, steps: playbook.steps.length } : null,
        commencement, today, excludedDays: excluded, route: c.route,
        workstreams: allowed.map((w) => ({ key: w, label: WORKSTREAM_LABEL[w], summary: summary(rows.filter((r) => r.workstream === w)) })),
        summary: summary(rows),
        milestones: rows,
        pufe: pufe.map((t) => ({ id: t.id, kind: t.kind, kindLabel: PUFE_LABEL[t.kind as PufeKind], counterparty: t.counterparty, relatedParty: t.relatedParty, description: t.description, amount: t.amount?.toString() ?? null, transactionOn: iso(t.transactionOn), status: t.status, auditorName: t.auditorName, opinionOn: iso(t.opinionOn), determinationOn: iso(t.determinationOn), applicationRef: t.applicationRef, applicationOn: iso(t.applicationOn), orderRef: t.orderRef, orderOn: iso(t.orderOn), droppedReason: t.droppedReason, evidenceDocIds: t.evidenceDocIds, concernsPartyIds: t.concernsPartyIds, sharedWithConcerned: t.sharedWithConcerned })),
        pufeKinds: PUFE_KINDS.map((k) => ({ code: k, label: PUFE_LABEL[k] })),
        plans: plans.map((p) => ({ id: p.id, applicantName: p.applicantName, receivedOn: iso(p.receivedOn), planValue: all || APPROVED.includes(p.status) ? p.planValue?.toString() ?? null : null, status: p.status, complianceNote: all ? p.complianceNote : null, decisionId: p.decisionId, orderRef: p.orderRef, orderOn: iso(p.orderOn), documentId: p.documentId, notes: all ? p.notes : null, distribution: all || APPROVED.includes(p.status) ? p.distribution : null })),
        planSummary,
        waterfall: WATERFALL,
      };
    });
  }

  /** Sets the kind of business, which brings the sector playbook's first-30-days steps into the plan. */
  @Post('sector')
  async setSector(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requirePlanner(actor);
    const { sector } = parse(z.object({ sector: z.enum(SECTORS) }).strict(), body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.insolvencyCase.update({ where: { id: actor.caseId }, data: { sector } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'SECTOR_SET', entityType: 'InsolvencyCase', entityId: actor.caseId, details: { sector }, correlationId: actor.requestId });
      return { sector, playbook: playbookFor(sector)?.steps.length ?? 0 };
    });
  }

  /** The distribution under a plan by class (entered by the RP; shown to creditors once the CoC approves the plan). */
  @Post('plans/:id/distribution')
  async distribution(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(Distribution, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.resolutionPlan.updateMany({ where: { id, caseId: actor.caseId }, data: { distribution: b.rows } });
      if (r.count !== 1) throw new NotFoundException('No such plan.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PLAN_DISTRIBUTION_SET', entityType: 'ResolutionPlan', entityId: id, details: { rows: b.rows.length }, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  /** Whether the corporate debtor is an MSME (s.240A relaxes s.29A for its promoters). */
  @Post('msme')
  async setMsme(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requirePlanner(actor);
    const { msme } = parse(z.object({ msme: z.boolean() }).strict(), body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.insolvencyCase.update({ where: { id: actor.caseId }, data: { msme } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'MSME_SET', entityType: 'InsolvencyCase', entityId: actor.caseId, details: { msme }, correlationId: actor.requestId });
      return { msme };
    });
  }

  /** Which suspended directors a transaction concerns, and whether they see it before an application is filed. */
  @Post('pufe/:id/concerns')
  async pufeConcerns(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(Concerns, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const parties = await tx.party.findMany({ where: { caseId: actor.caseId, id: { in: b.concernsPartyIds } }, select: { id: true } });
      if (parties.length !== b.concernsPartyIds.length) refuseIf(['Choose parties recorded on this case.']);
      const r = await tx.avoidanceTransaction.updateMany({ where: { id, caseId: actor.caseId }, data: { concernsPartyIds: b.concernsPartyIds, sharedWithConcerned: b.sharedWithConcerned } });
      if (r.count !== 1) throw new NotFoundException('No such transaction.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PUFE_CONCERNS_SET', entityType: 'AvoidanceTransaction', entityId: id, details: b, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  @Post('milestones/:key')
  async move(@CurrentActor() actor: CaseActor, @Param('key') key: string, @Body() body: unknown) {
    requirePlanner(actor);
    const def = [...PACK.milestones, ...(await this.prisma.withCase(actor.caseId, async (tx) => playbookFor((await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { sector: true } })).sector)?.steps ?? []))].find((m) => m.key === key);
    if (!def) throw new NotFoundException('No such step in the model timeline.');
    const b = parse(MoveMilestone, body);
    refuseIf(statusProblems(b.status, { doneOn: b.doneOn ?? null, evidence: b.evidence ?? null, note: b.note ?? null }));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const data = { status: b.status, doneOn: b.status === 'DONE' ? day(b.doneOn!) : null, evidence: b.evidence ?? undefined, note: b.note ?? undefined, dueOn: b.dueOn === undefined ? undefined : b.dueOn ? day(b.dueOn) : null, ownerUserId: b.ownerUserId ?? undefined, ownerName: b.ownerName ?? undefined, updatedById: actor.userId };
      const m = await tx.caseMilestone.upsert({ where: { caseId_key: { caseId: actor.caseId, key } }, update: data, create: { caseId: actor.caseId, key, packId: PACK.id, packVersion: PACK.version, ...data } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `MILESTONE_${b.status}`, entityType: 'CaseMilestone', entityId: m.id, details: JSON.parse(JSON.stringify({ key, title: def.title, doneOn: b.doneOn ?? null, evidence: b.evidence ?? null, note: b.note ?? null, dueOn: b.dueOn ?? null })), correlationId: actor.requestId });
      return { id: m.id, status: m.status };
    });
  }

  // ---- Avoidance transactions ----

  @Post('pufe')
  async addPufe(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(NewPufe, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true } });
      refuseIf(pufeProblems({ ...b, amount: b.amount ?? null, transactionOn: b.transactionOn ?? null }, iso(c.commencementDate)));
      const t = await tx.avoidanceTransaction.create({ data: { caseId: actor.caseId, kind: b.kind, counterparty: b.counterparty, relatedParty: b.relatedParty, description: b.description, amount: b.amount ?? null, transactionOn: b.transactionOn ? day(b.transactionOn) : null, auditorName: b.auditorName ?? null, concernsPartyIds: b.concernsPartyIds ?? [], sharedWithConcerned: b.sharedWithConcerned ?? false, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PUFE_RECORDED', entityType: 'AvoidanceTransaction', entityId: t.id, details: { kind: b.kind, counterparty: b.counterparty, amount: b.amount ?? null, relatedParty: b.relatedParty }, correlationId: actor.requestId });
      return { id: t.id };
    });
  }

  @Post('pufe/:id')
  async movePufe(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(MovePufe, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const t = await tx.avoidanceTransaction.findFirst({ where: { id, caseId: actor.caseId } });
      if (!t) throw new NotFoundException('No such transaction on this case.');
      if (!canMovePufe(t.status, b.status)) throw new ConflictException({ code: 'PUFE_STATE', message: `A transaction that is ${t.status.toLowerCase().replace('_', ' ')} cannot become ${b.status.toLowerCase().replace('_', ' ')}.` });
      refuseIf(pufeMoveProblems(b.status, { determinationOn: b.determinationOn ?? t.determinationOn?.toISOString() ?? null, applicationRef: b.applicationRef ?? t.applicationRef, applicationOn: b.applicationOn ?? (t.applicationOn ? iso(t.applicationOn) : null), orderRef: b.orderRef ?? t.orderRef, reason: b.reason ?? null }));
      // Applications filed before the Bench must also be reported to IBBI (CP-4): a filing is opened as due.
      if (b.status === 'APPLICATION_FILED' && b.applicationOn) {
        const period = `Avoidance application ${b.applicationRef ?? ''} filed ${b.applicationOn}`.trim();
        const exists = await tx.statutoryFiling.findUnique({ where: { caseId_formCode_period: { caseId: actor.caseId, formCode: 'CP-4', period } } });
        if (!exists) {
          await tx.statutoryFiling.create({ data: { caseId: actor.caseId, formCode: 'CP-4', period, eventOn: day(b.applicationOn), dueOn: day(dueOn(formByCode('CP-4')!, b.applicationOn)), preparedById: actor.userId, notes: 'Opened from the avoidance-transaction register.' } });
        }
      }
      const u = await tx.avoidanceTransaction.update({ where: { id }, data: {
        status: b.status, opinionOn: b.opinionOn ? day(b.opinionOn) : undefined, determinationOn: b.determinationOn ? day(b.determinationOn) : undefined, applicationRef: b.applicationRef ?? undefined, applicationOn: b.applicationOn ? day(b.applicationOn) : undefined,
        orderRef: b.orderRef ?? undefined, orderOn: b.orderOn ? day(b.orderOn) : undefined, droppedReason: b.status === 'DROPPED' ? b.reason ?? null : undefined, evidenceDocIds: b.evidenceDocIds as unknown as Prisma.InputJsonValue | undefined,
      } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `PUFE_${b.status}`, entityType: 'AvoidanceTransaction', entityId: id, details: JSON.parse(JSON.stringify({ from: t.status, applicationRef: b.applicationRef ?? null, orderRef: b.orderRef ?? null, reason: b.reason ?? null })), correlationId: actor.requestId });
      return { status: u.status };
    });
  }

  // ---- Resolution plans ----

  @Post('plans')
  async addPlan(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(NewPlan, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const p = await tx.resolutionPlan.create({ data: { caseId: actor.caseId, applicantName: b.applicantName, applicantPartyId: b.applicantPartyId ?? null, receivedOn: day(b.receivedOn), planValue: b.planValue ?? null, documentId: b.documentId ?? null, notes: b.notes ?? null, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'PLAN_RECEIVED', entityType: 'ResolutionPlan', entityId: p.id, details: { applicantName: b.applicantName, receivedOn: b.receivedOn }, correlationId: actor.requestId });
      return { id: p.id };
    });
  }

  @Post('plans/:id')
  async movePlan(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requirePlanner(actor);
    const b = parse(MovePlan, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const p = await tx.resolutionPlan.findFirst({ where: { id, caseId: actor.caseId } });
      if (!p) throw new NotFoundException('No such plan on this case.');
      if (!canMovePlan(p.status, b.status)) throw new ConflictException({ code: 'PLAN_STATE', message: `A plan that is ${p.status.toLowerCase().replace(/_/g, ' ')} cannot become ${b.status.toLowerCase().replace(/_/g, ' ')}.` });
      let decisionConfirmed = false;
      if (b.decisionId) { const d = await tx.cocResolution.findFirst({ where: { id: b.decisionId, caseId: actor.caseId } }); decisionConfirmed = d?.status === 'CONFIRMED'; }
      refuseIf(planMoveProblems(b.status, { decisionConfirmed, orderRef: b.orderRef ?? null, reason: b.reason ?? null }));
      const u = await tx.resolutionPlan.update({ where: { id }, data: { status: b.status, decisionId: b.decisionId ?? undefined, orderRef: b.orderRef ?? undefined, orderOn: b.orderOn ? day(b.orderOn) : undefined, complianceNote: b.status === 'NON_COMPLIANT' ? b.reason ?? null : undefined, notes: b.status === 'WITHDRAWN' && b.reason ? b.reason : undefined } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `PLAN_${b.status}`, entityType: 'ResolutionPlan', entityId: id, details: JSON.parse(JSON.stringify({ from: p.status, decisionId: b.decisionId ?? null, orderRef: b.orderRef ?? null, reason: b.reason ?? null })), correlationId: actor.requestId });
      return { status: u.status };
    });
  }
}

@Module({ controllers: [ProcessController] })
export class ProcessModule {}
