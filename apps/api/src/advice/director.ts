import { Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { PUFE_LABEL, PufeKind } from '../process/process-rules';
import { directorGuide } from './director-guide';

const Uuid = z.string().uuid();
const Note = z.object({ transactionId: Uuid.nullable().optional(), title: z.string().trim().min(2).max(200), body: z.string().trim().min(1).max(20_000) }).strict();
const NoteEdit = z.object({ title: z.string().trim().min(2).max(200).optional(), body: z.string().trim().min(1).max(20_000).optional() }).strict();
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Statuses at which an avoidance application is before the Adjudicating Authority (the director is served anyway). */
const FILED = new Set(['APPLICATION_FILED', 'ORDERED']);

/**
 * A suspended director's own screen: their rights, risks and defences, the PUFE transactions that
 * concern them (once filed, or when the RP shares them), and their private defence notes. Each
 * director subscribes separately; counsel bound to the director's party sees the same.
 */
@Controller('cases/:caseId/director')
@UseGuards(AuthGuard)
export class DirectorController {
  constructor(private readonly prisma: PrismaService) {}

  private party(actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    if (!(actor.capacity === 'SUSPENDED_DIRECTOR' || actor.capacity === 'COUNSEL') || !actor.representedPartyId) throw new ForbiddenException({ code: 'DIRECTOR_ONLY', message: 'This page is for a suspended director (or their counsel).' });
    return actor.representedPartyId;
  }

  @Get()
  async position(@CurrentActor() actor: CaseActor) {
    const partyId = this.party(actor);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { msme: true, debtorName: true } });
      const me = await tx.party.findFirst({ where: { id: partyId, caseId: actor.caseId } });
      if (actor.capacity === 'COUNSEL' && me?.kind !== 'SUSPENDED_DIRECTOR') throw new ForbiddenException({ code: 'DIRECTOR_ONLY', message: 'This page is for a suspended director (or their counsel).' });
      const all = await tx.avoidanceTransaction.findMany({ where: { caseId: actor.caseId, concernsPartyIds: { has: partyId } }, orderBy: { createdAt: 'asc' } });
      const visible = all.filter((t) => t.sharedWithConcerned || FILED.has(t.status));
      const notes = await tx.directorDefence.findMany({ where: { caseId: actor.caseId, partyId }, orderBy: { updatedAt: 'desc' } });
      return {
        director: me?.name ?? null, debtorName: c.debtorName, msme: c.msme,
        guide: directorGuide({ msme: c.msme }),
        transactions: visible.map((t) => ({
          id: t.id, kind: t.kind, kindLabel: PUFE_LABEL[t.kind as PufeKind], counterparty: t.counterparty, description: t.description, amount: t.amount?.toString() ?? null,
          transactionOn: iso(t.transactionOn), status: t.status, applicationRef: t.applicationRef, applicationOn: iso(t.applicationOn), orderRef: t.orderRef, orderOn: iso(t.orderOn),
          why: FILED.has(t.status) ? 'An application has been filed before the Adjudicating Authority.' : 'Shared by the RP before any application, usually to ask for your explanation.',
        })),
        notes: notes.map((n) => ({ id: n.id, transactionId: n.transactionId, title: n.title, body: n.body, updatedAt: n.updatedAt })),
        note: 'Your defence notes are seen only by you (and counsel acting for you on this case), never by the RP or other parties. The guide is general information to discuss with your own counsel, not legal advice on your case.',
      };
    });
  }

  @Post('notes')
  async addNote(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const partyId = this.party(actor);
    const b = parse(Note, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      if (b.transactionId) {
        const t = await tx.avoidanceTransaction.findFirst({ where: { id: b.transactionId, caseId: actor.caseId, concernsPartyIds: { has: partyId } } });
        if (!t) throw new NotFoundException('No such transaction concerning you.');
      }
      const n = await tx.directorDefence.create({ data: { caseId: actor.caseId, partyId, transactionId: b.transactionId ?? null, title: b.title, body: b.body, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_NOTE_ADDED', entityType: 'DirectorDefence', entityId: n.id, details: { transactionId: b.transactionId ?? null }, correlationId: actor.requestId });
      return { id: n.id };
    });
  }

  @Post('notes/:id')
  async editNote(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const partyId = this.party(actor);
    const b = parse(NoteEdit, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.directorDefence.updateMany({ where: { id, caseId: actor.caseId, partyId }, data: b });
      if (r.count !== 1) throw new NotFoundException('No such note.');
      return { ok: true };
    });
  }
}

@Module({ controllers: [DirectorController] })
export class DirectorModule {}
