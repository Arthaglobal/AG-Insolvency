import { Body, Controller, Get, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { canSee } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { indiaDate } from '../cases/timeline-rules';
import { parse, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { directorParty } from './director-access';
import { alertReceiptKind, directorAlerts, IaInput, iaView, IaOrder, LEGAL_REVIEW } from './ia-rules';

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const AlertRef = z.object({ kind: z.enum(['IA_NAMES_ME', 'ORDER_PASSED', 'REPLY_DUE', 'HEARING_SOON']), proceedingId: Uuid, seq: z.number().int().min(0).max(1000) }).strict();

/** The case's proceedings as IA register rows, with the next listed hearing from the calendar where it is earlier. */
export async function registerFor(tx: Tx, actor: CaseActor, myPartyId: string | null) {
  const today = indiaDate(new Date());
  const [rows, parties, hearings] = await Promise.all([
    tx.proceeding.findMany({ where: { caseId: actor.caseId }, orderBy: [{ filedOn: 'asc' }, { createdAt: 'asc' }] }),
    tx.party.findMany({ where: { caseId: actor.caseId }, select: { id: true, name: true, kind: true } }),
    tx.calendarEvent.findMany({ where: { caseId: actor.caseId, type: 'TRIBUNAL_HEARING', proceedingId: { not: null }, state: { notIn: ['CANCELLED', 'SUPERSEDED'] }, startsAt: { gte: new Date(`${today}T00:00:00+05:30`) } }, orderBy: { startsAt: 'asc' } }),
  ]);
  const seen = hearings.filter((h) => canSee(actor, { audience: h.audience as 'PARTICIPANTS', partyId: h.partyId }));
  const views = rows.map((p) => {
    const h = seen.find((e) => e.proceedingId === p.id);
    const fromCal = h ? indiaDate(h.startsAt) : null;
    const field = iso(p.nextHearingOn);
    const useCal = fromCal && (!field || fromCal < field || field < today);
    const input: IaInput = {
      id: p.id, forum: p.forum, docketRaw: p.docketRaw, kind: p.kind, filedOn: iso(p.filedOn), filedByPartyId: p.filedByPartyId, filedByName: p.filedByName,
      respondentPartyIds: p.respondentPartyIds, prayer: p.prayer, reliefSections: p.reliefSections, status: p.status,
      nextHearingOn: useCal ? fromCal : field, nextItemNo: useCal ? h!.itemNo : p.nextItemNo, replyDueOn: iso(p.replyDueOn), orders: (p.orders as unknown as IaOrder[]) ?? [], decidedOn: iso(p.decidedOn), parentId: p.parentId,
    };
    return { ...iaView(input, parties, myPartyId, today), bench: p.bench, hearingFrom: useCal ? 'calendar' : field ? 'register' : null };
  });
  return { today, rows: views };
}

/**
 * NCLT listing and IA register for a suspended director (need 2 in case study section 6.1): every
 * proceeding on the case with who filed it, against whom, the prayer, the next date, the status and
 * the orders, and alerts with the s.61 appeal dates. The team enters it by hand (no NCLT scraping).
 */
@Controller('cases/:caseId/director/nclt')
@UseGuards(AuthGuard)
export class DirectorNcltController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async view(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      const { today, rows } = await registerFor(tx, actor, me.id);
      const receipts = await tx.noticeReceipt.findMany({ where: { caseId: actor.caseId, userId: actor.userId, itemKind: { startsWith: 'ALERT_' } } });
      const acked = new Map(receipts.map((r) => [`${r.itemKind}|${r.itemId}|${r.itemVersion}`, r.acknowledgedAt]));
      const alerts = directorAlerts(rows, today).map((a) => ({ ...a, acknowledgedAt: acked.get(`${alertReceiptKind(a.kind)}|${a.proceedingId}|${a.seq}`)?.toISOString() ?? null }));
      return {
        today, director: me.name, rows, alerts,
        note: `Entered by the RP's office from the applications, cause lists and orders; check the NCLT cause list yourself before each date. Appeal dates are computed from the order date as recorded. ${LEGAL_REVIEW}`,
      };
    });
  }

  /** Acknowledges an alert (recorded in the audit trail). */
  @Post('alerts/acknowledge')
  async acknowledge(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(AlertRef, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      const { today, rows } = await registerFor(tx, actor, me.id);
      const a = directorAlerts(rows, today).find((x) => x.kind === b.kind && x.proceedingId === b.proceedingId && x.seq === b.seq);
      if (!a) throw new NotFoundException('No such alert.');
      const key = { caseId: actor.caseId, userId: actor.userId, itemKind: alertReceiptKind(b.kind), itemId: b.proceedingId, itemVersion: b.seq };
      const before = await tx.noticeReceipt.findUnique({ where: { caseId_userId_itemKind_itemId_itemVersion: key } });
      if (before?.acknowledgedAt) return { ok: true, already: true };
      const now = new Date();
      const r = before ? await tx.noticeReceipt.update({ where: { id: before.id }, data: { acknowledgedAt: now, readAt: before.readAt ?? now } }) : await tx.noticeReceipt.create({ data: { ...key, readAt: now, acknowledgedAt: now } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_ALERT_ACKNOWLEDGED', entityType: 'NoticeReceipt', entityId: r.id, details: { kind: b.kind, proceedingId: b.proceedingId, seq: b.seq, title: a.title, dueOn: a.dueOn }, correlationId: actor.requestId });
      return { ok: true, already: false };
    });
  }
}
