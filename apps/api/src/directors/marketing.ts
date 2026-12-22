import { Body, ConflictException, Controller, ForbiddenException, Get, InternalServerErrorException, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { indiaDate } from '../cases/timeline-rules';
import { DateOnly, parse, refuseIf } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { directorParty, isTeam, requireTeamWriter } from './director-access';
import { confidentialKeys, LEGAL_REVIEW, marketingView, RoundIn, roundProblems } from './marketing-rules';

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : s === null ? null : undefined);
const RES_KEYS = ['RES_EOI_PUBLISH', 'RES_EOI_LAST', 'RES_PROVISIONAL_LIST', 'RES_FINAL_LIST', 'RES_RFRP', 'RES_PLANS_DUE', 'RES_COC_VOTE'];

const RoundFields = z.object({
  formGIssuedOn: DateOnly,
  eoiLastDate: DateOnly.nullable().optional(),
  eoiCount: z.number().int().min(0).max(10_000).nullable().optional(),
  provisionalListOn: DateOnly.nullable().optional(),
  finalListOn: DateOnly.nullable().optional(),
  rfrpIssuedOn: DateOnly.nullable().optional(),
  plansDueOn: DateOnly.nullable().optional(),
  reason: z.string().trim().max(1000).nullable().optional(),
}).strict();
const RoundEdit = RoundFields.partial().extend({ plansDueReason: z.string().trim().max(500).nullable().optional() }).strict();

const roundIn = (r: { id: string; seq: number; formGIssuedOn: Date; eoiLastDate: Date | null; eoiCount: number | null; provisionalListOn: Date | null; finalListOn: Date | null; rfrpIssuedOn: Date | null; plansDueOn: Date | null; plansDueHistory: unknown; reason: string | null }): RoundIn => ({
  id: r.id, seq: r.seq, formGIssuedOn: iso(r.formGIssuedOn)!, eoiLastDate: iso(r.eoiLastDate), eoiCount: r.eoiCount, provisionalListOn: iso(r.provisionalListOn), finalListOn: iso(r.finalListOn), rfrpIssuedOn: iso(r.rfrpIssuedOn), plansDueOn: iso(r.plansDueOn),
  plansDueHistory: (r.plansDueHistory as RoundIn['plansDueHistory']) ?? [], reason: r.reason,
});

/** The marketing milestones from rounds, plans received (dates only), CoC votes on plans and the process plan. */
export async function marketingFor(tx: Tx, caseId: string) {
  const [c, rounds, plans, votes, milestones] = await Promise.all([
    tx.insolvencyCase.findUniqueOrThrow({ where: { id: caseId }, select: { commencementDate: true } }),
    tx.marketingRound.findMany({ where: { caseId }, orderBy: { seq: 'asc' } }),
    tx.resolutionPlan.findMany({ where: { caseId }, select: { receivedOn: true } }),
    tx.cocResolution.findMany({ where: { caseId, resolutionClass: 'RESOLUTION_PLAN', status: { in: ['OPEN', 'CLOSED', 'CONFIRMED'] } }, select: { opensAt: true, closesAt: true, status: true, meeting: { select: { seq: true } } } }),
    tx.caseMilestone.findMany({ where: { caseId, key: { in: RES_KEYS }, status: 'DONE' }, select: { key: true, doneOn: true } }),
  ]);
  return marketingView({
    commencement: iso(c.commencementDate), today: indiaDate(new Date()),
    rounds: rounds.map(roundIn),
    plansReceivedOn: plans.map((p) => iso(p.receivedOn)!),
    votes: votes.map((v) => ({ opensAt: v.opensAt.toISOString(), closesAt: v.closesAt.toISOString(), status: v.status, meetingSeq: v.meeting.seq })),
    milestones: Object.fromEntries(milestones.map((m) => [m.key, iso(m.doneOn)])),
  });
}

/**
 * Marketing milestones (need 4 in case study section 6.1): the sale process as dates and counts a
 * director may see, never values, plan contents or bid terms. The team records each Form G round.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class DirectorMarketingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('director/marketing')
  async view(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await directorParty(tx, actor);
      const v = await marketingFor(tx, actor.caseId);
      // A last check that nothing confidential is in what goes to a director.
      const leaks = confidentialKeys(v);
      if (leaks.length) throw new InternalServerErrorException({ code: 'CONFIDENTIAL_FIELD', message: 'This view was stopped because it would show a confidential field.' });
      return {
        ...v,
        note: `Dates and counts only. Fair value, liquidation value, the contents and value of plans and bid terms are confidential to the CoC and are not shown to directors (reg. 35(2) of the CIRP Regulations). ${LEGAL_REVIEW}`,
      };
    });
  }

  /** The team: the rounds as recorded (same content, with ids for editing). */
  @Get('marketing-rounds')
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    if (!isTeam(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "This list is for the professional's team." });
    return this.prisma.withCase(actor.caseId, async (tx) => ({ rounds: (await tx.marketingRound.findMany({ where: { caseId: actor.caseId }, orderBy: { seq: 'asc' } })).map(roundIn), view: await marketingFor(tx, actor.caseId) }));
  }

  /** Records a Form G issue (the first, or a re-issue with its reason). */
  @Post('marketing-rounds')
  async add(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireTeamWriter(actor);
    const b = parse(RoundFields, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const last = await tx.marketingRound.findFirst({ where: { caseId: actor.caseId }, orderBy: { seq: 'desc' } });
      const seq = (last?.seq ?? 0) + 1;
      refuseIf(roundProblems({ ...b, seq }));
      if (last && b.formGIssuedOn < iso(last.formGIssuedOn)!) refuseIf(['A re-issue cannot be dated before the previous Form G.']);
      const r = await tx.marketingRound.create({
        data: {
          caseId: actor.caseId, seq, formGIssuedOn: day(b.formGIssuedOn)!, eoiLastDate: day(b.eoiLastDate) ?? null, eoiCount: b.eoiCount ?? null, provisionalListOn: day(b.provisionalListOn) ?? null, finalListOn: day(b.finalListOn) ?? null,
          rfrpIssuedOn: day(b.rfrpIssuedOn) ?? null, plansDueOn: day(b.plansDueOn) ?? null, plansDueHistory: b.plansDueOn ? [{ from: null, to: b.plansDueOn, changedOn: indiaDate(new Date()), reason: null }] : [], reason: b.reason ?? null, createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'MARKETING_ROUND_RECORDED', entityType: 'MarketingRound', entityId: r.id, details: JSON.parse(JSON.stringify({ seq, ...b })), correlationId: actor.requestId });
      return { id: r.id, seq };
    });
  }

  /** Updates a round's dates and counts. A change of the last date for plans is kept in its history, with the reason. */
  @Patch('marketing-rounds/:id')
  async edit(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireTeamWriter(actor);
    const b = parse(RoundEdit, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const before = await tx.marketingRound.findFirst({ where: { id, caseId: actor.caseId } });
      if (!before) throw new NotFoundException('No such round.');
      const merged = { ...roundIn(before), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) } as RoundIn;
      refuseIf(roundProblems(merged));
      const history = [...(before.plansDueHistory as RoundIn['plansDueHistory'])];
      const oldDue = iso(before.plansDueOn);
      if (b.plansDueOn !== undefined && b.plansDueOn !== oldDue) {
        if (!b.plansDueOn) throw new ConflictException({ code: 'PLANS_DUE_REQUIRED', message: 'A last date for plans, once set, is changed to a new date, not removed.' });
        if (oldDue) refuseIf(b.plansDueReason && b.plansDueReason.length >= 5 ? [] : ['Say why the last date for plans is changing (for example, the CoC decision).']);
        history.push({ from: oldDue, to: b.plansDueOn, changedOn: indiaDate(new Date()), reason: b.plansDueReason ?? null });
      }
      const data = {
        ...(b.formGIssuedOn !== undefined ? { formGIssuedOn: day(b.formGIssuedOn)! } : {}),
        ...(b.eoiLastDate !== undefined ? { eoiLastDate: day(b.eoiLastDate) } : {}),
        ...(b.eoiCount !== undefined ? { eoiCount: b.eoiCount } : {}),
        ...(b.provisionalListOn !== undefined ? { provisionalListOn: day(b.provisionalListOn) } : {}),
        ...(b.finalListOn !== undefined ? { finalListOn: day(b.finalListOn) } : {}),
        ...(b.rfrpIssuedOn !== undefined ? { rfrpIssuedOn: day(b.rfrpIssuedOn) } : {}),
        ...(b.plansDueOn !== undefined ? { plansDueOn: day(b.plansDueOn), plansDueHistory: history } : {}),
        ...(b.reason !== undefined ? { reason: b.reason } : {}),
      };
      await tx.marketingRound.update({ where: { id }, data });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'MARKETING_ROUND_EDITED', entityType: 'MarketingRound', entityId: id, details: JSON.parse(JSON.stringify({ seq: before.seq, changes: b })), correlationId: actor.requestId });
      return { ok: true };
    });
  }
}
