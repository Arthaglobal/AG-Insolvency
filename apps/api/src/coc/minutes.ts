import { BadRequestException, Body, ConflictException, Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { assertAreaHasChecker, CaseActor, CurrentActor, requireApproval, requireCap, requireCheck } from '../auth/actor';
import { caseTeam } from '../access/team';
import { AuthGuard } from '../auth/auth.guard';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { DOCUMENT_STORAGE, DocumentStorage } from '../documents/storage';
import { storeVersion } from '../documents/vault';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { issuedNotice, packOf } from './meetings';
import { quorumAt } from './meeting-rules';
import { actionTakenReport, ActionRow, canMoveMinutes, completionProblems, minutesDraft, MinutesStatus } from './minutes-rules';
import { toEntitlements } from './packs';

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const NewMinutes = z.object({ correctionReason: z.string().trim().min(5).max(500).optional() }).strict();
const EditMinutes = z.object({ body: z.string().min(20).max(200_000) }).strict();
const MoveMinutes = z.object({ to: z.enum(['DRAFT', 'IN_REVIEW', 'CIRCULATED', 'AUTHENTICATED', 'LOCKED']), evidence: z.string().trim().max(500).optional() }).strict();

const NewAction = z.object({
  sourceType: z.enum(['RESOLUTION', 'MEETING', 'ORDER', 'OTHER']),
  sourceId: Uuid.optional().nullable(),
  sourceLabel: z.string().trim().max(200).optional(),
  title: z.string().trim().min(3).max(200),
  detail: z.string().trim().max(2000).optional().nullable(),
  ownerName: z.string().trim().min(2).max(200),
  ownerUserId: Uuid.optional().nullable(),
  dueOn: DateOnly,
  evidenceRequired: z.boolean().default(true),
}).strict();
const Complete = z.object({ evidence: z.string().trim().max(1000).optional().nullable(), completedOn: DateOnly.optional() }).strict();
const Drop = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
const Atr = z.object({ asOf: DateOnly }).strict();

const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const VISIBLE_MINUTES: MinutesStatus[] = ['CIRCULATED', 'AUTHENTICATED', 'LOCKED'];

/**
 * Minutes (COC-07): a draft built from the record, edited by the RP's team, reviewed, circulated and
 * authenticated with its evidence, then locked. Corrections are new versions with a reason.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class MinutesController {
  constructor(private readonly prisma: PrismaService) {}

  private async draftText(tx: Tx, actor: CaseActor, meetingId: string) {
    const m = await tx.cocMeeting.findFirstOrThrow({ where: { id: meetingId, caseId: actor.caseId } });
    const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorName: true } });
    const n = await issuedNotice(tx, meetingId);
    const [ents, intervals, resolutions] = await Promise.all([
      n ? tx.creditorEntitlement.findMany({ where: { registerVersionId: n.registerVersionId } }) : Promise.resolve([]),
      tx.attendanceInterval.findMany({ where: { meetingId }, orderBy: { joinedAt: 'asc' } }),
      tx.cocResolution.findMany({ where: { meetingId } }),
    ]);
    const items = n ? (n.items as { seq: number; title: string; wording: string; resolutionClass: string | null }[]) : [];
    const ent = new Map(ents.map((e) => [e.id, e]));
    const itemSeq = new Map((await tx.cocAgendaItem.findMany({ where: { meetingId }, select: { id: true, seq: true } })).map((i) => [i.id, i.seq]));
    const firstJoin = intervals[0]?.joinedAt ?? m.scheduledAt;
    return minutesDraft({
      caseName: c.debtorName, meetingTitle: m.title, seq: m.seq, scheduledAt: m.scheduledAt, heldMode: m.mode, venue: m.venue, chair: actor.name,
      attendance: intervals.map((a) => ({ name: a.attendeeName, forParty: ent.get(a.entitlementId)?.partyName ?? '—', votingShare: ent.get(a.entitlementId)?.votes ? ent.get(a.entitlementId)!.votingShare.toString() : null, joinedAt: a.joinedAt, leftAt: a.leftAt })),
      items,
      outcomes: resolutions.filter((r) => r.status === 'CONFIRMED' && r.outcome).map((r) => {
        const o = r.outcome as { outcome: string; for: string; against: string; abstained: string; notVoted: string; explanation: string };
        return { itemSeq: itemSeq.get(r.agendaItemId) ?? 0, ...o };
      }),
      quorumAtStart: n ? quorumAt(toEntitlements(ents), intervals, new Date(firstJoin.getTime() + 60_000), packOf(n)) : null,
    });
  }

  @Post('meetings/:meetingId/minutes')
  async create(@CurrentActor() actor: CaseActor, @Param('meetingId', ParseUUIDPipe) meetingId: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MINUTES');
    const b = parse(NewMinutes, body ?? {});
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await tx.cocMeeting.findFirst({ where: { id: meetingId, caseId: actor.caseId } });
      if (!m) throw new NotFoundException('No such meeting on this case.');
      if (!['HELD', 'ADJOURNED', 'IN_SESSION'].includes(m.status)) throw new ConflictException({ code: 'MEETING_STATE', message: 'Minutes are prepared once the meeting has been held (or is in session).' });
      const versions = await tx.minutesVersion.findMany({ where: { meetingId }, orderBy: { versionNo: 'desc' } });
      const live = versions.find((v) => v.status !== 'SUPERSEDED');
      if (live && !['AUTHENTICATED', 'LOCKED'].includes(live.status)) throw new ConflictException({ code: 'MINUTES_IN_PROGRESS', message: `Version ${live.versionNo} is still ${live.status.toLowerCase().replace('_', ' ')}. Work on it instead.` });
      if (live && !b.correctionReason) refuseIf(['These minutes are authenticated. Give the reason for the correction.']);
      const text = live ? live.body : await this.draftText(tx, actor, meetingId);
      const v = await tx.minutesVersion.create({
        data: { meetingId, caseId: actor.caseId, versionNo: (versions[0]?.versionNo ?? 0) + 1, body: text, supersedesId: live?.id ?? null, correctionReason: live ? b.correctionReason! : null, preparedById: actor.userId },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: live ? 'MINUTES_CORRECTION_STARTED' : 'MINUTES_DRAFTED', entityType: 'MinutesVersion', entityId: v.id, details: { meetingId, versionNo: v.versionNo, supersedes: live?.id ?? null, reason: b.correctionReason ?? null }, correlationId: actor.requestId });
      return v;
    });
  }

  @Get('meetings/:meetingId/minutes')
  async list(@CurrentActor() actor: CaseActor, @Param('meetingId', ParseUUIDPipe) meetingId: string) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, (tx) => tx.minutesVersion.findMany({
      where: { meetingId, caseId: actor.caseId, ...(team ? {} : { status: { in: VISIBLE_MINUTES } }) },
      orderBy: { versionNo: 'desc' },
    }));
  }

  @Post('minutes/:id/edit')
  async edit(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MINUTES');
    const b = parse(EditMinutes, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.minutesVersion.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such minutes.');
      if (v.status !== 'DRAFT') throw new ConflictException({ code: 'MINUTES_FIXED', message: 'Only draft minutes can be edited.' });
      const u = await tx.minutesVersion.update({ where: { id }, data: { body: b.body } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'MINUTES_EDITED', entityType: 'MinutesVersion', entityId: id, details: { versionNo: v.versionNo, bodyHash: sha(b.body) }, correlationId: actor.requestId });
      return u;
    });
  }

  /** A checker (not the preparer) checks minutes sent for review; the appointed professional then approves circulation. */
  @Post('minutes/:id/check')
  async check(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.minutesVersion.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such minutes.');
      if (v.status !== 'IN_REVIEW' || v.reviewedById) throw new ConflictException({ code: 'MINUTES_NOT_AWAITING_CHECK', message: 'These minutes are not waiting to be checked.' });
      requireCheck(actor, 'MINUTES', v.preparedById);
      await tx.minutesVersion.update({ where: { id }, data: { reviewedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'MINUTES_CHECKED', entityType: 'MinutesVersion', entityId: id, details: { versionNo: v.versionNo, bodyHash: sha(v.body) }, correlationId: actor.requestId });
      return { checked: true };
    });
  }

  /**
   * Moves minutes along: to review (team), back to draft, circulated (the appointed professional, not
   * the preparer; fixes the text hash), authenticated (with evidence; binds to that hash), locked.
   */
  @Post('minutes/:id/status')
  async move(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(MoveMinutes, body);
    if (b.to === 'IN_REVIEW' || b.to === 'DRAFT') requireCap(actor, 'COC_PREPARE', 'MINUTES');
    else requireCap(actor, 'COC_APPROVE');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.minutesVersion.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such minutes.');
      if (!canMoveMinutes(v.status, b.to)) throw new ConflictException({ code: 'MINUTES_STATE', message: `Minutes that are ${v.status.toLowerCase().replace('_', ' ')} cannot become ${b.to.toLowerCase().replace('_', ' ')}.` });
      const now = new Date();
      const data: Prisma.MinutesVersionUpdateInput = { status: b.to };
      // Maker sends for checking (only if someone else can check); back to draft clears the check.
      if (b.to === 'IN_REVIEW') assertAreaHasChecker(await caseTeam(tx, actor.caseId), v.preparedById, 'MINUTES');
      if (b.to === 'DRAFT') Object.assign(data, { reviewedById: null });
      if (b.to === 'CIRCULATED') {
        requireApproval(actor, { makerId: v.preparedById, checkedById: v.reviewedById });
        Object.assign(data, { bodyHash: sha(v.body), circulatedAt: now });
      }
      if (b.to === 'AUTHENTICATED') {
        refuseIf(b.evidence && b.evidence.length >= 5 ? [] : ['Record how the minutes were authenticated (signed by the chair on …, digital signature reference …).']);
        if (v.bodyHash !== sha(v.body)) throw new ConflictException({ code: 'MINUTES_HASH', message: 'The text no longer matches what was circulated.' });
        Object.assign(data, { authenticatedById: actor.userId, authenticatedAt: now, authenticationEvidence: b.evidence });
      }
      if (b.to === 'LOCKED') Object.assign(data, { lockedAt: now });
      const u = await tx.minutesVersion.update({ where: { id }, data });
      // An authenticated correction supersedes the version it corrects.
      if (b.to === 'AUTHENTICATED' && v.supersedesId) await tx.minutesVersion.update({ where: { id: v.supersedesId }, data: { status: 'SUPERSEDED' } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `MINUTES_${b.to}`, entityType: 'MinutesVersion', entityId: id, details: { from: v.status, versionNo: v.versionNo, bodyHash: (data.bodyHash as string | undefined) ?? v.bodyHash, evidence: b.evidence ?? null }, correlationId: actor.requestId });
      return u;
    });
  }
}

/**
 * Actions from decisions and orders, and the Action Taken Report (REUSE-04): AGCSCM's DCAM pattern
 * with case visibility. The report is saved as a document shared with everyone on the case, so it
 * can be sent with the next meeting's notice.
 */
@Controller('cases/:caseId/actions')
@UseGuards(AuthGuard)
export class ActionsController {
  constructor(private readonly prisma: PrismaService, @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage) {}

  @Post()
  async create(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'ACTIONS');
    const b = parse(NewAction, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      let sourceLabel = b.sourceLabel ?? '';
      if (b.sourceType === 'RESOLUTION') {
        if (!b.sourceId) throw new BadRequestException('Choose the decision this action follows from.');
        const r = await tx.cocResolution.findFirst({ where: { id: b.sourceId, caseId: actor.caseId }, include: { meeting: { select: { seq: true } } } });
        if (!r) throw new NotFoundException('No such decision on this case.');
        if (r.status !== 'CONFIRMED') throw new ConflictException({ code: 'DECISION_NOT_CONFIRMED', message: 'Actions follow a confirmed decision.' });
        const item = await tx.cocAgendaItem.findUnique({ where: { id: r.agendaItemId }, select: { seq: true } });
        sourceLabel = `CoC meeting ${r.meeting.seq}, item ${item?.seq ?? '?'} (${String((r.outcome as { outcome?: string } | null)?.outcome ?? '').toLowerCase().replace('_', ' ')})`;
      }
      refuseIf(sourceLabel ? [] : ['Say where this action comes from (meeting, order …).']);
      if (b.ownerUserId) {
        const a = await this.prisma.caseAssignment.findFirst({ where: { caseId: actor.caseId, userId: b.ownerUserId, state: 'ACTIVE' } });
        if (!a) throw new BadRequestException('The owner must be someone with access to this case.');
      }
      const row = await tx.caseAction.create({
        data: {
          caseId: actor.caseId, sourceType: b.sourceType, sourceId: b.sourceId ?? null, sourceLabel, title: b.title, detail: b.detail ?? null,
          ownerName: b.ownerName, ownerUserId: b.ownerUserId ?? null, dueOn: new Date(`${b.dueOn}T00:00:00Z`), evidenceRequired: b.evidenceRequired, createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ACTION_ASSIGNED', entityType: 'CaseAction', entityId: row.id, details: { title: row.title, owner: row.ownerName, dueOn: b.dueOn, source: sourceLabel }, correlationId: actor.requestId });
      return row;
    });
  }

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, (tx) => tx.caseAction.findMany({
      where: { caseId: actor.caseId, ...(team ? {} : { ownerUserId: actor.userId }) },
      orderBy: [{ status: 'asc' }, { dueOn: 'asc' }],
    }));
  }

  @Post(':id/complete')
  async complete(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_VIEW');
    const b = parse(Complete, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const a = await tx.caseAction.findFirst({ where: { id, caseId: actor.caseId } });
      const team = TEAM.includes(actor.capacity);
      if (!a || (!team && a.ownerUserId !== actor.userId)) throw new NotFoundException('No such action.');
      refuseIf(completionProblems({ status: a.status, evidenceRequired: a.evidenceRequired }, b.evidence ?? null));
      const completedOn = b.completedOn ?? todayIst();
      const u = await tx.caseAction.update({ where: { id }, data: { status: 'DONE', evidence: b.evidence ?? null, completedOn: new Date(`${completedOn}T00:00:00Z`), completedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ACTION_COMPLETED', entityType: 'CaseAction', entityId: id, details: { evidence: b.evidence ?? null, completedOn }, correlationId: actor.requestId });
      return u;
    });
  }

  @Post(':id/drop')
  async drop(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'COC_APPROVE');
    const { reason } = parse(Drop, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.caseAction.updateMany({ where: { id, caseId: actor.caseId, status: 'OPEN' }, data: { status: 'DROPPED', droppedReason: reason } });
      if (r.count !== 1) throw new NotFoundException('No open action with that id.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ACTION_DROPPED', entityType: 'CaseAction', entityId: id, details: { reason }, correlationId: actor.requestId });
      return { status: 'DROPPED' };
    });
  }

  /** Saves the Action Taken Report as on a date as a document (text), ready to send with the next notice. */
  @Post('atr')
  async atr(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'ACTIONS');
    const { asOf } = parse(Atr, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorName: true } });
      const rows = await tx.caseAction.findMany({ where: { caseId: actor.caseId, createdAt: { lte: new Date(`${asOf}T23:59:59+05:30`) } } });
      const report = actionTakenReport(rows.map((r): ActionRow => ({
        id: r.id, title: r.title, owner: r.ownerName, dueOn: r.dueOn.toISOString().slice(0, 10), status: r.status, source: r.sourceLabel, evidence: r.evidence, completedOn: r.completedOn?.toISOString().slice(0, 10) ?? null,
      })), asOf);
      const lines = [
        `ACTION TAKEN REPORT — ${c.debtorName}`,
        `As on ${asOf}. ${report.summary}`,
        '',
        'OPEN',
        ...(report.open.length ? report.open.map((a) => `- ${a.title} | owner: ${a.owner} | due ${a.dueOn}${a.overdueDays ? ` | ${a.overdueDays} days overdue` : ''} | from: ${a.source}`) : ['- none']),
        '',
        'DONE',
        ...(report.done.length ? report.done.map((a) => `- ${a.title} | owner: ${a.owner} | done ${a.completedOn} | evidence: ${a.evidence ?? '—'} | from: ${a.source}`) : ['- none']),
        '',
        'DROPPED',
        ...(report.dropped.length ? report.dropped.map((a) => `- ${a.title} | from: ${a.source}`) : ['- none']),
      ];
      const text = lines.join('\n');
      const doc = await tx.document.create({ data: { caseId: actor.caseId, title: `Action Taken Report as on ${asOf}`, category: 'OTHER', audience: 'PARTICIPANTS', source: 'UPLOAD', createdById: actor.userId } });
      const v = await storeVersion(tx, this.storage, { caseId: actor.caseId, documentId: doc.id, fileName: `ATR-${asOf}.txt`, contentType: 'text/plain; charset=utf-8', body: Buffer.from(text, 'utf8'), verification: 'UNVERIFIED', uploadedById: actor.userId });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ATR_GENERATED', entityType: 'Document', entityId: doc.id, details: { asOf, summary: report.summary, sha256: v.sha256 }, correlationId: actor.requestId });
      return { documentId: doc.id, report };
    });
  }
}
