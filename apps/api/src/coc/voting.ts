import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { CocBankController, issuedNotice, MeetingsController, meetingVisible, packOf } from './meetings';
import { tally } from './meeting-rules';
import { confirmable, toEntitlements } from './packs';
import { RegisterController } from './register';
import { ActionsController, MinutesController } from './minutes';
import { DocumentsModule } from '../documents/documents';

const When = z.string().datetime({ offset: true });
const NewResolution = z.object({ agendaItemId: Uuid, opensAt: When, closesAt: When }).strict();
const NewBallot = z.object({
  entitlementId: Uuid,
  choice: z.enum(['FOR', 'AGAINST', 'ABSTAIN']),
  replacesId: Uuid.optional().nullable(),
  /** Any unique string from the client (e.g. a UUID made when the form opened): a retry records one ballot. */
  idempotencyKey: z.string().min(8).max(100),
  /** For a ballot recorded by the RP's team from an external route: the evidence, and when it was cast. */
  evidence: z.string().trim().min(5).max(500).optional(),
  castAt: When.optional(),
}).strict();

/**
 * Voting (COC-06): the resolution's wording, register version, threshold class and window are
 * pinned when it is put to vote. A creditor's representative votes for their own entitlement; the
 * RP's team may record a ballot received by another approved route, with its evidence. Outcomes are
 * computed from the pinned data and confirmed by the appointed professional under an approved pack.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class VotingController {
  constructor(private readonly prisma: PrismaService) {}

  private async resolution(tx: Tx, actor: CaseActor, id: string) {
    const r = await tx.cocResolution.findFirst({ where: { id, caseId: actor.caseId }, include: { meeting: { select: { status: true, title: true, seq: true } } } });
    if (!r || !meetingVisible(actor.capacity, r.meeting.status)) throw new NotFoundException('No such resolution on this case.');
    return r;
  }

  private async compute(tx: Tx, r: { id: string; registerVersionId: string; resolutionClass: string; rulePackId: string; rulePackVersion: number; opensAt: Date; closesAt: Date }, now: Date) {
    const pack = packOf(r);
    const [ents, ballots] = await Promise.all([
      tx.creditorEntitlement.findMany({ where: { registerVersionId: r.registerVersionId }, select: { id: true, votingShare: true, votes: true, partyName: true, partyRef: true, email: true } }),
      tx.ballot.findMany({ where: { resolutionId: r.id }, orderBy: { castAt: 'asc' } }),
    ]);
    // A synthetic pack may be confirmed on a developer's PC (COC_ALLOW_TEST_CONFIRM); it is then treated as approved for the count.
    const effectivePack = confirmable(pack) ? { ...pack, status: 'APPROVED' as const } : pack;
    const t = tally(toEntitlements(ents), ballots.map((b) => ({ id: b.id, entitlementId: b.entitlementId, choice: b.choice, castAt: b.castAt, replacesId: b.replacesId })), r.resolutionClass, effectivePack, { opensAt: r.opensAt, closesAt: r.closesAt }, now);
    return { t, ents, ballots, pack };
  }

  /** Puts an agenda item to vote, pinning its wording from the issued notice and that notice's register. */
  @Post('meetings/:meetingId/resolutions')
  async open(@CurrentActor() actor: CaseActor, @Param('meetingId', ParseUUIDPipe) meetingId: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(NewResolution, body);
    const opensAt = new Date(b.opensAt);
    const closesAt = new Date(b.closesAt);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await tx.cocMeeting.findFirst({ where: { id: meetingId, caseId: actor.caseId } });
      if (!m) throw new NotFoundException('No such meeting on this case.');
      if (!['ISSUED', 'IN_SESSION', 'HELD'].includes(m.status)) throw new ConflictException({ code: 'MEETING_STATE', message: 'A resolution is put to vote only for a meeting whose notice has been issued.' });
      const n = await issuedNotice(tx, meetingId);
      if (!n) throw new ConflictException({ code: 'NO_ISSUED_NOTICE', message: 'No issued notice for this meeting.' });
      const item = await tx.cocAgendaItem.findFirst({ where: { id: b.agendaItemId, meetingId } });
      if (!item) throw new NotFoundException('No such agenda item.');
      const noticed = (n.items as { seq: number; title: string; wording: string; resolutionClass: string | null }[]).find((i) => i.seq === item.seq);
      if (!noticed) throw new ConflictException({ code: 'ITEM_NOT_IN_NOTICE', message: 'This item is not in the issued notice. Issue a new notice version first.' });
      if (!noticed.resolutionClass) throw new BadRequestException({ code: 'NOT_FOR_VOTE', message: 'The issued notice gives this item no resolution class, so it is not put to vote.' });
      const pack = packOf(n);
      const hours = (closesAt.getTime() - opensAt.getTime()) / 3_600_000;
      refuseIf([
        ...(hours <= 0 ? ['The voting window must close after it opens.'] : []),
        ...(hours > 0 && hours < pack.voting.windowMinHours ? [`The voting window must be at least ${pack.voting.windowMinHours} hours under the rule pack.`] : []),
        ...(hours > pack.voting.windowMaxHours ? [`The voting window may be at most ${pack.voting.windowMaxHours} hours under the rule pack.`] : []),
      ]);
      const r = await tx.cocResolution.create({
        data: {
          meetingId, caseId: actor.caseId, agendaItemId: item.id, wording: noticed.wording, resolutionClass: noticed.resolutionClass, registerVersionId: n.registerVersionId,
          rulePackId: pack.id, rulePackVersion: pack.version, opensAt, closesAt, status: 'OPEN', createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'VOTE_OPENED', entityType: 'CocResolution', entityId: r.id, details: { meetingId, itemSeq: item.seq, resolutionClass: r.resolutionClass, opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString(), registerVersionId: r.registerVersionId, rulePack: `${pack.id} v${pack.version}`, noticePackHash: n.packHash }, correlationId: actor.requestId });
      return r;
    });
  }

  @Post('resolutions/:id/ballots')
  async cast(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(NewBallot, body);
    const now = new Date();
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await this.resolution(tx, actor, id);
      const replay = await tx.ballot.findUnique({ where: { resolutionId_idempotencyKey: { resolutionId: id, idempotencyKey: b.idempotencyKey } } });
      if (replay) return { ...replay, replay: true };
      if (r.status === 'CONFIRMED') throw new ConflictException({ code: 'RESOLUTION_CONFIRMED', message: 'The outcome has been confirmed; no more ballots.' });
      const e = await tx.creditorEntitlement.findFirst({ where: { id: b.entitlementId, registerVersionId: r.registerVersionId } });
      if (!e) throw new BadRequestException({ code: 'NOT_IN_REGISTER', message: 'That entry is not in the register used for this vote.' });
      if (!e.votes) throw new ForbiddenException({ code: 'NOT_ELIGIBLE', message: `${e.partyName} has no vote on this resolution.` });

      const recorded = Boolean(b.evidence);
      let castAt = now;
      if (recorded) {
        requireCap(actor, 'COC_PREPARE', 'MEETINGS');
        if (!b.castAt) refuseIf(['Give the time the vote was cast, from the evidence.']);
        castAt = new Date(b.castAt!);
        if (castAt.getTime() > now.getTime()) refuseIf(['The time of the vote cannot be in the future.']);
      } else {
        // Direct vote: only the creditor's own representative, acting as a financial creditor.
        if (actor.capacity !== 'FINANCIAL_CREDITOR' || e.email.toLowerCase() !== actor.email.toLowerCase()) {
          throw new ForbiddenException({ code: 'NOT_YOUR_VOTE', message: TEAM.includes(actor.capacity) ? 'To enter a vote received by email or another route, record it with its evidence.' : 'You can vote only for the creditor you represent.' });
        }
      }
      if (castAt.getTime() < r.opensAt.getTime() || castAt.getTime() > r.closesAt.getTime()) throw new ConflictException({ code: 'OUTSIDE_WINDOW', message: 'The vote is outside the voting window.' });

      const current = await tx.ballot.findFirst({ where: { resolutionId: id, entitlementId: e.id }, orderBy: { castAt: 'desc' } });
      if (current && b.replacesId !== current.id) throw new ConflictException({ code: 'ALREADY_VOTED', message: 'A vote is already recorded for this creditor. To correct it, replace that vote.' });
      if (!current && b.replacesId) throw new ConflictException({ code: 'NOTHING_TO_REPLACE', message: 'There is no earlier vote to replace.' });

      const ballot = await tx.ballot.create({
        data: { resolutionId: id, caseId: actor.caseId, entitlementId: e.id, choice: b.choice, castAt, replacesId: b.replacesId ?? null, source: recorded ? 'RECORDED' : 'DIRECT', evidence: b.evidence ?? null, idempotencyKey: b.idempotencyKey, castById: actor.userId },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: b.replacesId ? 'BALLOT_CORRECTED' : 'BALLOT_CAST', entityType: 'Ballot', entityId: ballot.id, details: { resolutionId: id, partyRef: e.partyRef, choice: b.choice, castAt: castAt.toISOString(), source: ballot.source, evidence: b.evidence ?? null, replaces: b.replacesId ?? null }, correlationId: actor.requestId });
      return ballot;
    });
  }

  /** The count so far. Creditors see the totals only after the window closes, and always their own ballot. */
  @Get('resolutions/:id')
  async view(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'CASE_VIEW');
    const now = new Date();
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await this.resolution(tx, actor, id);
      const { t, ents, ballots, pack } = await this.compute(tx, r, now);
      const mine = ents.filter((e) => e.email.toLowerCase() === actor.email.toLowerCase()).map((e) => e.id);
      const closed = now.getTime() > r.closesAt.getTime();
      return {
        resolution: { id: r.id, wording: r.wording, resolutionClass: r.resolutionClass, threshold: pack.thresholds[r.resolutionClass] ?? null, opensAt: r.opensAt, closesAt: r.closesAt, status: r.status, meeting: r.meeting, rulePack: `${pack.id} v${pack.version} (${pack.status.toLowerCase()})` },
        tally: team || closed || r.status === 'CONFIRMED' ? t : null,
        confirmed: r.outcome,
        ballots: ballots.filter((b) => team || mine.includes(b.entitlementId)).map((b) => ({ id: b.id, entitlementId: b.entitlementId, party: ents.find((e) => e.id === b.entitlementId)?.partyName, choice: b.choice, castAt: b.castAt, source: b.source, evidence: team ? b.evidence : null, replacesId: b.replacesId })),
        myEntitlements: ents.filter((e) => mine.includes(e.id)).map((e) => ({ id: e.id, partyName: e.partyName, votingShare: e.votingShare.toString(), votes: e.votes })),
        voters: team ? ents.filter((e) => e.votes).map((e) => ({ id: e.id, partyName: e.partyName, votingShare: e.votingShare.toString() })) : undefined,
      };
    });
  }

  /** The appointed professional confirms the outcome after the window closes, under a pack that permits it. */
  @Post('resolutions/:id/confirm')
  async confirm(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'COC_APPROVE');
    const now = new Date();
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await this.resolution(tx, actor, id);
      if (r.status === 'CONFIRMED') return { status: 'CONFIRMED', outcome: r.outcome, alreadyConfirmed: true };
      const { t, pack } = await this.compute(tx, r, now);
      if (!confirmable(pack)) throw new ConflictException({ code: 'RULE_PACK_NOT_APPROVED', message: 'The CoC rule pack has not been approved by the legal reviewer, so this outcome cannot be confirmed yet.' });
      if (t.outcome === 'REVIEW_REQUIRED') throw new ConflictException({ code: 'OUTCOME_NEEDS_REVIEW', message: t.explanation, findings: t.review.map((m) => ({ rule: t.ruleRef, severity: 'ERROR', message: m })) });
      const outcome = JSON.parse(JSON.stringify({ ...t, confirmedAt: now.toISOString() }));
      await tx.cocResolution.update({ where: { id }, data: { status: 'CONFIRMED', outcome, confirmedById: actor.userId, confirmedAt: now } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COC_DECISION_RECORDED', entityType: 'CocResolution', entityId: id, details: { outcome: t.outcome, for: t.for, against: t.against, abstained: t.abstained, notVoted: t.notVoted, denominator: t.denominator, threshold: t.threshold, ruleRef: t.ruleRef, rejected: t.rejected.length }, correlationId: actor.requestId });
      return { status: 'CONFIRMED', outcome };
    });
  }
}

@Module({ imports: [DocumentsModule], controllers: [RegisterController, MeetingsController, CocBankController, VotingController, MinutesController, ActionsController] })
export class CocModule {}
