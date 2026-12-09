import { Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { DateOnly, parse, refuseIf } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { CASH_FIELDS, cashProjection, CashWeek, FinancialYear, flags, FY_FIELDS, mondayOf, ratios, reviewProblems, weekProblems, yearProblems } from './operations-rules';

const Money = z.string().trim().regex(/^-?\d{1,15}(\.\d{1,2})?$/).default('0');
const Year = z.object({ fy: z.string().trim(), source: z.string().trim().max(200).nullable().optional(), ...Object.fromEntries(FY_FIELDS.map((f) => [f.key, Money])) }).strict();
const Week = z.object({ weekStart: DateOnly, notes: z.string().trim().max(500).nullable().optional(), ...Object.fromEntries(CASH_FIELDS.map((f) => [f.key, Money])) }).strict();
const Opening = z.object({ openingCash: Money, asOn: DateOnly }).strict();
const Review = z.object({ weekEnding: DateOnly, production: z.string().trim().max(1000).nullable().optional(), sales: z.string().trim().max(1000).nullable().optional(), cashPosition: z.string().trim().max(500).nullable().optional(), headcount: z.number().int().min(0).max(1_000_000).nullable().optional(), issues: z.string().trim().max(2000).nullable().optional(), decisions: z.string().trim().max(2000).nullable().optional() }).strict();

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const team = (a: CaseActor) => a.isAppointed || a.capacity === 'COORDINATOR';
function requireOps(actor: CaseActor) {
  if (!(actor.isAppointed || actor.rights.maker.includes('CASE') || actor.rights.maker.includes('ACCOUNTS'))) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'You do not keep the operations figures on this case. The appointed professional sets this on the Team tab.' });
}

/**
 * Operations of the corporate debtor, for the RP as its de facto chief executive: five years of
 * financials read into ratios and the patterns behind the sickness, the 13-week cash flow with the
 * funding gap, and the weekly operations review. The team only.
 */
@Controller('cases/:caseId/operations')
@UseGuards(AuthGuard)
export class OperationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async page(@CurrentActor() actor: CaseActor) {
    if (!team(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "The operations page is for the professional's team." });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorName: true, openingCash: true, openingCashAsOn: true, commencementDate: true } });
      const yearsRaw = await tx.financialYearRecord.findMany({ where: { caseId: actor.caseId }, orderBy: { fy: 'asc' } });
      const years: (FinancialYear & { source: string | null })[] = yearsRaw.map((y) => ({ fy: y.fy, source: y.source, ...Object.fromEntries(FY_FIELDS.map((f) => [f.key, (y[f.key as keyof typeof y] as { toString(): string }).toString()])) } as FinancialYear & { source: string | null }));
      const weeksRaw = await tx.cashflowWeek.findMany({ where: { caseId: actor.caseId }, orderBy: { weekStart: 'asc' } });
      const weeks: CashWeek[] = weeksRaw.map((w) => ({ weekStart: iso(w.weekStart)!, notes: w.notes, ...Object.fromEntries(CASH_FIELDS.map((f) => [f.key, (w[f.key as keyof typeof w] as { toString(): string }).toString()])) } as CashWeek));
      const reviews = await tx.operationsReview.findMany({ where: { caseId: actor.caseId }, orderBy: { weekEnding: 'desc' }, take: 26 });
      const sections = await tx.corporateSection.findMany({ where: { caseId: actor.caseId, key: { in: ['INDUSTRY', 'DIAGNOSIS'] } } });
      const sec = (k: string) => { const s = sections.find((x) => x.key === k); return s ? { body: s.body, table: s.table, updatedAt: s.updatedAt } : { body: '', table: null, updatedAt: null }; };
      return {
        debtorName: c.debtorName, commencement: iso(c.commencementDate),
        financials: { fields: FY_FIELDS, years, ratios: ratios(years), flags: flags(years) },
        cashflow: { fields: CASH_FIELDS, openingCash: c.openingCash?.toString() ?? null, openingCashAsOn: iso(c.openingCashAsOn), weeks, projection: c.openingCash ? cashProjection(c.openingCash.toString(), weeks) : null, suggestedStart: mondayOf(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)) },
        reviews: reviews.map((r) => ({ ...r, weekEnding: iso(r.weekEnding) })),
        industry: sec('INDUSTRY'), diagnosis: sec('DIAGNOSIS'),
        canEdit: actor.isAppointed || actor.rights.maker.includes('CASE') || actor.rights.maker.includes('ACCOUNTS'),
        note: 'Ratios and flags are rules of thumb for the RP to read against the facts, not conclusions. Thresholds to be confirmed by the reviewer.',
      };
    });
  }

  @Post('years')
  async saveYear(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireOps(actor);
    const b = parse(Year, body) as unknown as FinancialYear & { source?: string | null };
    refuseIf(yearProblems(b));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const data = { ...Object.fromEntries(FY_FIELDS.map((f) => [f.key, b[f.key]])), source: b.source ?? null, updatedById: actor.userId };
      const r = await tx.financialYearRecord.upsert({ where: { caseId_fy: { caseId: actor.caseId, fy: b.fy } }, update: data, create: { caseId: actor.caseId, fy: b.fy, ...data } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'FINANCIALS_SAVED', entityType: 'FinancialYearRecord', entityId: r.id, details: { fy: b.fy, revenue: b.revenue, ebitda: b.ebitda, source: b.source ?? null }, correlationId: actor.requestId });
      return { id: r.id };
    });
  }

  @Post('opening-cash')
  async opening(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireOps(actor);
    const b = parse(Opening, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.insolvencyCase.update({ where: { id: actor.caseId }, data: { openingCash: b.openingCash, openingCashAsOn: day(b.asOn) } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'OPENING_CASH_SET', entityType: 'InsolvencyCase', entityId: actor.caseId, details: { openingCash: b.openingCash, asOn: b.asOn }, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  @Post('weeks')
  async saveWeek(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireOps(actor);
    const b = parse(Week, body) as unknown as CashWeek;
    refuseIf(weekProblems(b));
    const weekStart = mondayOf(b.weekStart);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const data = { ...Object.fromEntries(CASH_FIELDS.map((f) => [f.key, b[f.key]])), notes: b.notes ?? null, updatedById: actor.userId };
      const r = await tx.cashflowWeek.upsert({ where: { caseId_weekStart: { caseId: actor.caseId, weekStart: day(weekStart) } }, update: data, create: { caseId: actor.caseId, weekStart: day(weekStart), ...data } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CASHFLOW_WEEK_SAVED', entityType: 'CashflowWeek', entityId: r.id, details: { weekStart, receipts: b.receipts }, correlationId: actor.requestId });
      return { id: r.id, weekStart };
    });
  }

  @Post('reviews')
  async review(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireOps(actor);
    const b = parse(Review, body);
    refuseIf(reviewProblems({ weekEnding: b.weekEnding, production: b.production ?? null, sales: b.sales ?? null, cashPosition: b.cashPosition ?? null, headcount: b.headcount ?? null, issues: b.issues ?? null }));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const data = { production: b.production ?? null, sales: b.sales ?? null, cashPosition: b.cashPosition ?? null, headcount: b.headcount ?? null, issues: b.issues ?? null, decisions: b.decisions ?? null, authorId: actor.userId, authorName: actor.name };
      const r = await tx.operationsReview.upsert({ where: { caseId_weekEnding: { caseId: actor.caseId, weekEnding: day(b.weekEnding) } }, update: data, create: { caseId: actor.caseId, weekEnding: day(b.weekEnding), ...data } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'OPERATIONS_REVIEW_SAVED', entityType: 'OperationsReview', entityId: r.id, details: { weekEnding: b.weekEnding }, correlationId: actor.requestId });
      return { id: r.id };
    });
  }

  /** Industry review and the sickness diagnosis are free-text sections (with a comparables table) kept with the corporate profile. */
  @Post('sections/:key')
  async section(@CurrentActor() actor: CaseActor, @Param('key') key: string, @Body() body: unknown) {
    requireOps(actor);
    if (key !== 'INDUSTRY' && key !== 'DIAGNOSIS') throw new NotFoundException('No such section.');
    const b = parse(z.object({ body: z.string().max(50_000), table: z.object({ columns: z.array(z.string().trim().max(60)).min(1).max(12), rows: z.array(z.array(z.string().trim().max(300)).max(12)).max(200) }).nullable().optional() }).strict(), body);
    const title = key === 'INDUSTRY' ? 'Industry review' : 'Why the company is sick (diagnosis)';
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.corporateSection.upsert({ where: { caseId_key: { caseId: actor.caseId, key } }, update: { body: b.body, table: b.table ?? undefined, updatedById: actor.userId }, create: { caseId: actor.caseId, key, title, seq: key === 'INDUSTRY' ? 50 : 60, audience: 'TEAM', body: b.body, table: b.table ?? (key === 'INDUSTRY' ? { columns: ['Company', 'Segment', 'Revenue (₹ cr)', 'EBITDA %', 'Status / outcome', 'Source'], rows: [] } : undefined), updatedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'OPERATIONS_SECTION_SAVED', entityType: 'CorporateSection', entityId: r.id, details: { key, bodyLength: b.body.length }, correlationId: actor.requestId });
      return { ok: true };
    });
  }
}

@Module({ controllers: [OperationsController] })
export class OperationsModule {}
