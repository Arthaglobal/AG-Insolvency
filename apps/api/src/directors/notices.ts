import { Body, Controller, Get, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { canSee } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { directorParty } from './director-access';
import { DocumentSource, findItem, MeetingSource, noticeList } from './notices-rules';

const PUBLIC_MEETINGS = ['ISSUED', 'IN_SESSION', 'HELD', 'ADJOURNED'] as const;
const ItemRef = z.object({ kind: z.enum(['COC_NOTICE', 'COC_PAPER', 'MINUTES', 'DOCUMENT']), itemId: Uuid, version: z.number().int().min(1).max(10_000) }).strict();

/** Builds the director's list from the case's meetings, minutes and documents (nothing is copied). */
export async function myNotices(tx: Tx, actor: CaseActor) {
  const meetings = await tx.cocMeeting.findMany({
    where: { caseId: actor.caseId, status: { in: [...PUBLIC_MEETINGS] } },
    orderBy: { seq: 'asc' },
    select: { id: true, seq: true, title: true, scheduledAt: true, notices: { where: { status: { in: ['ISSUED', 'SUPERSEDED'] }, issuedAt: { not: null } }, select: { id: true, versionNo: true, status: true, issuedAt: true, items: true, papers: true } } },
  });
  const minutes = await tx.minutesVersion.findMany({
    where: { caseId: actor.caseId, meetingId: { in: meetings.map((m) => m.id) }, status: { in: ['CIRCULATED', 'AUTHENTICATED', 'LOCKED', 'SUPERSEDED'] } },
    select: { id: true, meetingId: true, versionNo: true, status: true, circulatedAt: true, authenticatedAt: true },
  });
  const docs = await tx.document.findMany({
    where: { caseId: actor.caseId, audience: { in: ['PARTICIPANTS', 'PARTY', 'DIRECTORS'] } },
    select: { id: true, title: true, category: true, audience: true, partyId: true, createdById: true, versions: { orderBy: { versionNo: 'desc' }, take: 1, select: { versionNo: true, createdAt: true } }, shares: { where: { userId: actor.userId }, select: { createdAt: true, reviewedAt: true, message: true } } },
  });
  const receipts = await tx.noticeReceipt.findMany({ where: { caseId: actor.caseId, userId: actor.userId } });
  const meetingSources: MeetingSource[] = meetings.map((m) => ({
    id: m.id, seq: m.seq, title: m.title, scheduledAt: m.scheduledAt,
    notices: m.notices.map((n) => ({ id: n.id, versionNo: n.versionNo, status: n.status, issuedAt: n.issuedAt, items: n.items as { seq: number; title: string }[], papers: n.papers as { documentId: string; versionNo: number; title: string }[] })),
    minutes: minutes.filter((v) => v.meetingId === m.id),
  }));
  const documents: DocumentSource[] = docs
    .filter((d) => (d.audience === 'DIRECTORS' ? d.shares.length > 0 : canSee(actor, { audience: d.audience as 'PARTICIPANTS' | 'PARTY', partyId: d.partyId })))
    .map((d) => ({ id: d.id, title: d.title, category: d.category, audience: d.audience, createdById: d.createdById, latest: d.versions[0] ?? null, share: d.shares[0] ?? null }));
  return noticeList({ meetings: meetingSources, documents, receipts, me: actor.userId });
}

/**
 * "My notices and papers" (need 1 in case study section 6.1): everything sent to the director in one
 * list, with when it arrived, whether they have opened it, and their acknowledgement. Each person on
 * the director's side (the director, their counsel) has their own read and acknowledgement marks.
 */
@Controller('cases/:caseId/director/notices')
@UseGuards(AuthGuard)
export class DirectorNoticesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await directorParty(tx, actor);
      const l = await myNotices(tx, actor);
      return { ...l, note: 'Opening an item marks it read. Acknowledge it to record, in the case audit trail, that you received it. A new version of a paper is a new item.' };
    });
  }

  /** Marks an item opened (the first time only). */
  @Post('read')
  async read(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    return this.mark(actor, body, false);
  }

  /** Acknowledges receipt of an item (marks it read too). */
  @Post('acknowledge')
  async acknowledge(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    return this.mark(actor, body, true);
  }

  private async mark(actor: CaseActor, body: unknown, ack: boolean) {
    const b = parse(ItemRef, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await directorParty(tx, actor);
      const item = findItem((await myNotices(tx, actor)).items, b.kind, b.itemId, b.version);
      if (!item) throw new NotFoundException('No such item in your notices and papers.');
      const where = { caseId_userId_itemKind_itemId_itemVersion: { caseId: actor.caseId, userId: actor.userId, itemKind: b.kind, itemId: b.itemId, itemVersion: b.version } };
      const before = await tx.noticeReceipt.findUnique({ where });
      if (before && (ack ? before.acknowledgedAt : before.readAt)) return { ok: true, already: true };
      const now = new Date();
      const r = before
        ? await tx.noticeReceipt.update({ where: { id: before.id }, data: ack ? { acknowledgedAt: now, readAt: before.readAt ?? now } : { readAt: now } })
        : await tx.noticeReceipt.create({ data: { caseId: actor.caseId, userId: actor.userId, itemKind: b.kind, itemId: b.itemId, itemVersion: b.version, readAt: now, acknowledgedAt: ack ? now : null } });
      await writeAudit(tx, {
        caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: ack ? 'DIRECTOR_NOTICE_ACKNOWLEDGED' : 'DIRECTOR_NOTICE_OPENED', entityType: 'NoticeReceipt', entityId: r.id,
        details: { kind: b.kind, itemId: b.itemId, version: b.version, title: item.title }, correlationId: actor.requestId,
      });
      return { ok: true, already: false };
    });
  }
}
