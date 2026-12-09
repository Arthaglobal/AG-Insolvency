import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { caseTeam } from '../access/team';
import { writeAudit } from '../audit/audit';
import { assertAreaHasChecker, CaseActor, CurrentActor, requireApproval, requireCap, requireCheck } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { CATEGORY_LABEL, COST_CATEGORIES, costProblems, CostCategory, ratificationWording, summarise } from './cost-rules';

const NewCost = z.object({
  category: z.enum(COST_CATEGORIES),
  description: z.string().trim().max(500),
  payee: z.string().trim().max(200),
  period: z.string().trim().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  spentOn: DateOnly,
  amount: z.string().trim(),
  gstAmount: z.string().trim().default('0'),
  voucherDocId: Uuid.nullable().optional(),
  voucherRef: z.string().trim().max(120).nullable().optional(),
  paidByCd: z.boolean().default(true),
  agBooksRef: z.string().trim().max(120).nullable().optional(),
}).strict();
const Reject = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
const Ratify = z.object({ decisionId: Uuid, ids: z.array(Uuid).min(1).max(500) }).strict();
const Statement = z.object({ upTo: DateOnly }).strict();

const team = (a: CaseActor) => a.isAppointed || a.capacity === 'COORDINATOR';

/**
 * The CIRP cost register (D22): the accountant (a maker in ACCOUNTS) records what is spent for the
 * corporate debtor and what the professional charges; a checker checks; the RP approves; approved
 * costs are placed before the CoC and marked ratified against the confirmed decision. Creditors see
 * the ratified statement. AG Books holds the CD's books; its reference is kept on each entry.
 */
@Controller('cases/:caseId/costs')
@UseGuards(AuthGuard)
export class CostsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentActor() actor: CaseActor, @Query('period') period?: string) {
    requireCap(actor, 'CASE_VIEW');
    const all = team(actor);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const rows = await tx.costEntry.findMany({ where: { caseId: actor.caseId, ...(all ? {} : { status: 'RATIFIED' }), ...(period ? { period } : {}) }, orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }] });
      const lines = rows.map((r) => ({ category: r.category as CostCategory, amount: r.amount.toString(), gstAmount: r.gstAmount.toString(), status: r.status, paidByCd: r.paidByCd }));
      return {
        categories: COST_CATEGORIES.map((c) => ({ code: c, label: CATEGORY_LABEL[c] })),
        summary: summarise(lines),
        entries: rows.map((r) => ({
          id: r.id, category: r.category, categoryLabel: CATEGORY_LABEL[r.category as CostCategory], description: r.description, payee: r.payee, period: r.period, spentOn: r.spentOn.toISOString().slice(0, 10),
          amount: r.amount.toString(), gstAmount: r.gstAmount.toString(), voucherDocId: r.voucherDocId, voucherRef: all ? r.voucherRef : null, paidByCd: r.paidByCd, status: r.status,
          preparedById: all ? r.preparedById : null, checkedById: all ? r.checkedById : null, approvedById: all ? r.approvedById : null, decisionId: r.decisionId, rejectedReason: all ? r.rejectedReason : null, agBooksRef: all ? r.agBooksRef : null,
        })),
        note: 'Costs become insolvency resolution process costs on approval by the appointed professional and, for the professional’s own fees and charges, on ratification by the CoC. To be confirmed by the legal reviewer.',
      };
    });
  }

  @Post()
  async create(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'ACCOUNTS');
    const b = parse(NewCost, body);
    refuseIf(costProblems({ ...b, period: b.period ?? null, voucherRef: b.voucherRef ?? null, voucherDocId: b.voucherDocId ?? null }));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      assertAreaHasChecker(await caseTeam(tx, actor.caseId), actor.userId, 'ACCOUNTS');
      if (b.voucherDocId) {
        const d = await tx.document.findFirst({ where: { id: b.voucherDocId, caseId: actor.caseId } });
        if (!d) throw new NotFoundException('The voucher document is not on this case.');
      }
      const r = await tx.costEntry.create({ data: {
        caseId: actor.caseId, category: b.category, description: b.description, payee: b.payee, period: b.period ?? null, spentOn: new Date(`${b.spentOn}T00:00:00Z`),
        amount: b.amount, gstAmount: b.gstAmount, voucherDocId: b.voucherDocId ?? null, voucherRef: b.voucherRef ?? null, paidByCd: b.paidByCd, agBooksRef: b.agBooksRef ?? null, preparedById: actor.userId,
      } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COST_PREPARED', entityType: 'CostEntry', entityId: r.id, details: { category: b.category, amount: b.amount, gstAmount: b.gstAmount, payee: b.payee, period: b.period ?? null, paidByCd: b.paidByCd }, correlationId: actor.requestId });
      return { id: r.id };
    });
  }

  @Post(':id/check')
  async check(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.costEntry.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such cost entry.');
      if (r.status !== 'PREPARED') throw new ConflictException({ code: 'COST_STATE', message: 'This entry is not waiting to be checked.' });
      requireCheck(actor, 'ACCOUNTS', r.preparedById);
      await tx.costEntry.update({ where: { id }, data: { status: 'CHECKED', checkedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COST_CHECKED', entityType: 'CostEntry', entityId: id, details: { amount: r.amount.toString() }, correlationId: actor.requestId });
      return { status: 'CHECKED' };
    });
  }

  @Post(':id/approve')
  async approve(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.costEntry.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such cost entry.');
      if (r.status !== 'CHECKED') throw new ConflictException({ code: 'COST_STATE', message: 'This entry must be checked before you approve it.' });
      requireApproval(actor, { makerId: r.preparedById, checkedById: r.checkedById });
      await tx.costEntry.update({ where: { id }, data: { status: 'APPROVED', approvedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COST_APPROVED', entityType: 'CostEntry', entityId: id, details: { category: r.category, amount: r.amount.toString() }, correlationId: actor.requestId });
      return { status: 'APPROVED' };
    });
  }

  /** A checker or the RP sends an entry back with a reason; the maker prepares a fresh one. */
  @Post(':id/reject')
  async reject(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Reject, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.costEntry.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such cost entry.');
      if (!['PREPARED', 'CHECKED', 'APPROVED'].includes(r.status)) throw new ConflictException({ code: 'COST_STATE', message: 'This entry can no longer be rejected.' });
      const mayReject = actor.isAppointed || (actor.rights.checker.includes('ACCOUNTS') && r.status === 'PREPARED');
      if (!mayReject || r.preparedById === actor.userId) throw new ForbiddenException({ code: 'COST_REJECT', message: 'A checker or the appointed professional rejects an entry prepared by someone else.' });
      await tx.costEntry.update({ where: { id }, data: { status: 'REJECTED', rejectedReason: b.reason } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COST_REJECTED', entityType: 'CostEntry', entityId: id, details: { reason: b.reason, from: r.status }, correlationId: actor.requestId });
      return { status: 'REJECTED' };
    });
  }

  /** Statement of approved costs up to a date, with the agenda wording for the next CoC meeting. */
  @Get('statement')
  async statement(@CurrentActor() actor: CaseActor, @Query() q: unknown) {
    if (!team(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "The statement is prepared by the professional's team." });
    const { upTo } = parse(Statement, q);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const rows = await tx.costEntry.findMany({ where: { caseId: actor.caseId, status: 'APPROVED', spentOn: { lte: new Date(`${upTo}T00:00:00Z`) } }, orderBy: { spentOn: 'asc' } });
      const s = summarise(rows.map((r) => ({ category: r.category as CostCategory, amount: r.amount.toString(), gstAmount: r.gstAmount.toString(), status: r.status, paidByCd: r.paidByCd })));
      const d = new Date(`${upTo}T00:00:00Z`);
      const upToText = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      return { upTo, ids: rows.map((r) => r.id), summary: s, wording: ratificationWording(upToText, s), count: rows.length };
    });
  }

  /** Marks approved entries ratified against a confirmed CoC decision (the RP). */
  @Post('ratify')
  async ratify(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_APPROVE');
    const b = parse(Ratify, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const dec = await tx.cocResolution.findFirst({ where: { id: b.decisionId, caseId: actor.caseId } });
      if (!dec || dec.status !== 'CONFIRMED' || (dec.outcome as { outcome?: string } | null)?.outcome !== 'PASSED') throw new ConflictException({ code: 'DECISION_NOT_PASSED', message: 'Link a confirmed CoC decision that passed.' });
      const r = await tx.costEntry.updateMany({ where: { id: { in: b.ids }, caseId: actor.caseId, status: 'APPROVED' }, data: { status: 'RATIFIED', decisionId: b.decisionId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COSTS_RATIFIED', entityType: 'CocResolution', entityId: b.decisionId, details: { entries: r.count }, correlationId: actor.requestId });
      return { ratified: r.count };
    });
  }
}

@Module({ controllers: [CostsController] })
export class AccountsModule {}
