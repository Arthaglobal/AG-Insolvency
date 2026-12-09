import { Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { DEPOSIT_KINDS, DEPOSIT_STATUS, MODEL_PLAN, missingChapters, REVISION_REASONS } from './model-plan';

const Uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date.').nullable().optional().or(z.literal('').transform(() => null));
const money = z.string().trim().regex(/^\d{1,14}(\.\d{1,2})?$/, 'Enter the amount in rupees, digits only.');
const NewPlan = z.object({ title: z.string().trim().min(2).max(200), fromModel: z.boolean().optional() }).strict();
const SavePlan = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  sections: z.record(z.string().max(60), z.string().max(200_000)).optional(),
  planValue: money.nullable().optional().or(z.literal('').transform(() => null)),
}).strict();
const Revise = z.object({ reason: z.enum(['RP_ASKED', 'IMPROVE_BID', 'OTHER']), note: z.string().trim().max(2000).optional() }).strict();
const Submitted = z.object({ submittedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date.') }).strict();
const Deposit = z.object({
  kind: z.enum(['APPLICATION_FEE', 'EMD', 'PERFORMANCE_BG', 'OTHER']), amount: money, dueOn: day, paidOn: day, validTill: day,
  reference: z.string().trim().max(120).nullable().optional(), bank: z.string().trim().max(120).nullable().optional(),
  status: z.enum(['DUE', 'PAID', 'BG_ISSUED', 'RETURNED', 'INVOKED', 'FORFEITED']).default('DUE'),
  notes: z.string().trim().max(2000).nullable().optional(), documentId: Uuid.nullable().optional(),
}).strict();
const Help = z.object({ kind: z.enum(['DRAFT_PLAN', 'REVISE_PLAN', 'VALUATION', 'OTHER']), message: z.string().trim().min(5).max(4000) }).strict();

const d = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
const iso = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : null);

/**
 * The resolution applicant's own workspace: drafting and revising its plan, its deposits and
 * guarantees, its valuation papers, and requests to VRC for help. Private to the applicant (and
 * counsel acting for it): never the RP's team, never a rival applicant. The audit trail records
 * that something was saved, without content.
 */
@Controller('cases/:caseId/applicant')
@UseGuards(AuthGuard)
export class ApplicantController {
  constructor(private readonly prisma: PrismaService) {}

  private async party(actor: CaseActor, tx: Prisma.TransactionClient) {
    requireCap(actor, 'CASE_VIEW');
    const ok = actor.representedPartyId && (actor.capacity === 'RESOLUTION_APPLICANT'
      || (actor.capacity === 'COUNSEL' && (await tx.party.findFirst({ where: { id: actor.representedPartyId, caseId: actor.caseId } }))?.kind === 'RESOLUTION_APPLICANT'));
    if (!ok) throw new ForbiddenException({ code: 'APPLICANT_ONLY', message: "This is a resolution applicant's own workspace." });
    return actor.representedPartyId!;
  }

  @Get()
  async overview(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const plans = await tx.raPlan.findMany({ where: { caseId: actor.caseId, partyId }, orderBy: { updatedAt: 'desc' } });
      const deposits = await tx.raDeposit.findMany({ where: { caseId: actor.caseId, partyId }, orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }] });
      const help = await this.prisma.serviceRequest.findMany({ where: { userId: actor.userId, caseId: actor.caseId }, orderBy: { createdAt: 'desc' }, take: 20 });
      return {
        plans: plans.map((p) => ({ id: p.id, title: p.title, version: p.version, status: p.status, planValue: p.planValue, submittedOn: iso(p.submittedOn), updatedAt: p.updatedAt, missing: missingChapters(p.sections as Record<string, string>).length })),
        deposits: deposits.map((x) => ({ id: x.id, kind: x.kind, kindLabel: DEPOSIT_KINDS[x.kind as keyof typeof DEPOSIT_KINDS] ?? x.kind, amount: x.amount.toString(), dueOn: iso(x.dueOn), paidOn: iso(x.paidOn), validTill: iso(x.validTill), reference: x.reference, bank: x.bank, status: x.status, statusLabel: DEPOSIT_STATUS[x.status as keyof typeof DEPOSIT_STATUS] ?? x.status, notes: x.notes, documentId: x.documentId })),
        help: help.map((h) => ({ id: h.id, kind: h.kind, message: h.message, status: h.status, createdAt: h.createdAt })),
        model: MODEL_PLAN, reasons: REVISION_REASONS, depositKinds: DEPOSIT_KINDS, depositStatus: DEPOSIT_STATUS,
        modelPlanNote: "VRC's model plan (prepared for an earlier bid) will be added here. Until then, the chapters below show what a plan usually contains.",
        privacy: 'Seen only by you and counsel acting for you on this case — not by the RP, the creditors or other applicants.',
      };
    });
  }

  @Post('plans')
  async newPlan(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(NewPlan, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const sections: Record<string, string> = {};
      const p = await tx.raPlan.create({ data: { caseId: actor.caseId, partyId, title: b.title, sections, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'APPLICANT_WORKSPACE_SAVED', entityType: 'RaPlan', entityId: p.id, details: {}, correlationId: actor.requestId });
      return { id: p.id };
    });
  }

  @Get('plans/:id')
  async plan(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const p = await tx.raPlan.findFirst({ where: { id, caseId: actor.caseId, partyId }, include: { versions: { orderBy: { version: 'desc' }, select: { version: true, reason: true, reasonNote: true, planValue: true, createdAt: true } } } });
      if (!p) throw new NotFoundException('No such plan.');
      const sections = p.sections as Record<string, string>;
      return {
        id: p.id, title: p.title, version: p.version, status: p.status, planValue: p.planValue, submittedOn: iso(p.submittedOn), updatedAt: p.updatedAt, sections,
        missing: missingChapters(sections),
        words: Object.values(sections).join(' ').split(/\s+/).filter(Boolean).length,
        versions: p.versions.map((v) => ({ ...v, reasonLabel: REVISION_REASONS[v.reason as keyof typeof REVISION_REASONS] ?? v.reason })),
      };
    });
  }

  @Get('plans/:id/versions/:v')
  async version(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('v', ParseIntPipe) v: number) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const p = await tx.raPlan.findFirst({ where: { id, caseId: actor.caseId, partyId }, select: { id: true } });
      if (!p) throw new NotFoundException('No such plan.');
      const r = await tx.raPlanVersion.findUnique({ where: { planId_version: { planId: id, version: v } } });
      if (!r) throw new NotFoundException('No such version.');
      return { version: r.version, sections: r.sections, planValue: r.planValue, reason: r.reason, reasonNote: r.reasonNote, createdAt: r.createdAt };
    });
  }

  @Post('plans/:id')
  async save(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(SavePlan, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const p = await tx.raPlan.findFirst({ where: { id, caseId: actor.caseId, partyId } });
      if (!p) throw new NotFoundException('No such plan.');
      const keys = new Set(MODEL_PLAN.map((c) => c.key));
      const sections = b.sections ? Object.fromEntries(Object.entries({ ...(p.sections as Record<string, string>), ...b.sections }).filter(([k]) => keys.has(k))) : undefined;
      const u = await tx.raPlan.update({ where: { id }, data: { title: b.title, planValue: b.planValue === undefined ? undefined : b.planValue, sections: sections as Prisma.InputJsonValue | undefined } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'APPLICANT_WORKSPACE_SAVED', entityType: 'RaPlan', entityId: id, details: {}, correlationId: actor.requestId });
      return { updatedAt: u.updatedAt, missing: missingChapters(u.sections as Record<string, string>) };
    });
  }

  /** Freezes the current text as version N with the reason, and carries on editing as version N+1. */
  @Post('plans/:id/revise')
  async revise(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Revise, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const p = await tx.raPlan.findFirst({ where: { id, caseId: actor.caseId, partyId } });
      if (!p) throw new NotFoundException('No such plan.');
      await tx.raPlanVersion.create({ data: { caseId: actor.caseId, planId: id, version: p.version, sections: p.sections as Prisma.InputJsonValue, planValue: p.planValue, reason: b.reason, reasonNote: b.note ?? null, createdById: actor.userId } });
      const u = await tx.raPlan.update({ where: { id }, data: { version: p.version + 1, status: 'DRAFT', submittedOn: null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'APPLICANT_WORKSPACE_SAVED', entityType: 'RaPlan', entityId: id, details: {}, correlationId: actor.requestId });
      return { version: u.version };
    });
  }

  @Post('plans/:id/submitted')
  async submitted(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Submitted, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      const r = await tx.raPlan.updateMany({ where: { id, caseId: actor.caseId, partyId }, data: { status: 'SUBMITTED', submittedOn: d(b.submittedOn) } });
      if (r.count !== 1) throw new NotFoundException('No such plan.');
      return { ok: true };
    });
  }

  @Post('deposits')
  async addDeposit(@CurrentActor() actor: CaseActor, @Body() body: unknown) { return this.saveDeposit(actor, null, body); }

  @Post('deposits/:id')
  async editDeposit(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.saveDeposit(actor, id, body); }

  private async saveDeposit(actor: CaseActor, id: string | null, body: unknown) {
    const b = parse(Deposit, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const partyId = await this.party(actor, tx);
      if (b.documentId && !(await tx.document.findFirst({ where: { id: b.documentId, caseId: actor.caseId, audience: 'PRIVATE', partyId } }))) throw new NotFoundException('Attach one of your own private papers.');
      const data = { kind: b.kind, amount: b.amount, dueOn: d(b.dueOn), paidOn: d(b.paidOn), validTill: d(b.validTill), reference: b.reference ?? null, bank: b.bank ?? null, status: b.status, notes: b.notes ?? null, documentId: b.documentId ?? null };
      let rowId = id;
      if (id) {
        const r = await tx.raDeposit.updateMany({ where: { id, caseId: actor.caseId, partyId }, data });
        if (r.count !== 1) throw new NotFoundException('No such entry.');
      } else {
        rowId = (await tx.raDeposit.create({ data: { ...data, caseId: actor.caseId, partyId, createdById: actor.userId } })).id;
      }
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'APPLICANT_WORKSPACE_SAVED', entityType: 'RaDeposit', entityId: rowId!, details: {}, correlationId: actor.requestId });
      return { id: rowId };
    });
  }

  /** Ask VRC to draft or revise the plan, or arrange a valuation. */
  @Post('help')
  async help(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(Help, body);
    const partyId = await this.prisma.withCase(actor.caseId, (tx) => this.party(actor, tx));
    const r = await this.prisma.serviceRequest.create({ data: { caseId: actor.caseId, partyId, userId: actor.userId, kind: b.kind, message: b.message } });
    return { id: r.id };
  }
}

@Module({ controllers: [ApplicantController] })
export class ApplicantModule {}
