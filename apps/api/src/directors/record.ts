import { Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { indiaDate } from '../cases/timeline-rules';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { PUFE_LABEL, PufeKind } from '../process/process-rules';
import { directorParty, isTeam, requireTeamWriter } from './director-access';
import { directorAlerts } from './ia-rules';
import { registerFor } from './nclt';
import { handoverProblems, handoverState, LEGAL_REVIEW, lookbackWindows, tenureProblems, transactionWindow, unregisteredApplications } from './record-rules';

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
const FILED = new Set(['APPLICATION_FILED', 'ORDERED']);

const Tenure = z.object({ tenureFrom: DateOnly, tenureTo: DateOnly.nullable().optional(), designation: z.string().trim().max(120).nullable().optional(), din: z.string().trim().regex(/^\d{8}$/, 'A DIN has 8 digits.').nullable().optional(), source: z.string().trim().max(300).nullable().optional() }).strict();
const Handover = z.object({ item: z.string().trim().max(300), handedOverOn: DateOnly.nullable().optional(), notHandedReason: z.string().trim().max(2000).nullable().optional(), documentId: Uuid.nullable().optional() }).strict();
const Ack = z.object({ acknowledgedOn: DateOnly, note: z.string().trim().max(1000).nullable().optional() }).strict();
const Query = z.object({ askedOn: DateOnly, askedBy: z.string().trim().min(2).max(200), question: z.string().trim().min(5).max(20_000), answerBy: DateOnly.nullable().optional() }).strict();
const TeamQuery = Query.extend({ partyId: Uuid }).strict();
const Answer = z.object({ answer: z.string().trim().min(5).max(50_000), answeredOn: DateOnly, documentId: Uuid.nullable().optional() }).strict();

/** One director's record: tenure, look-back windows, hand-over, queries and answers, and the applications that name them. */
async function recordOf(tx: Tx, actor: CaseActor, partyId: string, opts: { director: boolean }) {
  const today = indiaDate(new Date());
  const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true } });
  const icd = iso(c.commencementDate);
  const [rec, handover, queries, txs, party] = await Promise.all([
    tx.directorRecord.findUnique({ where: { caseId_partyId: { caseId: actor.caseId, partyId } } }),
    tx.directorHandoverItem.findMany({ where: { caseId: actor.caseId, partyId }, orderBy: { createdAt: 'asc' } }),
    tx.directorQuery.findMany({ where: { caseId: actor.caseId, partyId }, orderBy: { askedOn: 'asc' } }),
    tx.avoidanceTransaction.findMany({ where: { caseId: actor.caseId, concernsPartyIds: { has: partyId } }, orderBy: { transactionOn: 'asc' } }),
    tx.party.findFirstOrThrow({ where: { id: partyId, caseId: actor.caseId }, select: { id: true, name: true } }),
  ]);
  const tenure = rec ? { from: iso(rec.tenureFrom)!, to: iso(rec.tenureTo) } : null;
  const windows = icd ? lookbackWindows(icd, tenure) : [];
  // The director sees the transactions concerning them that are filed or shared with them; the team sees all.
  const visible = opts.director ? txs.filter((t) => t.sharedWithConcerned || FILED.has(t.status)) : txs;
  const { rows } = await registerFor(tx, actor, partyId);
  const replyAlerts = directorAlerts(rows, today).filter((a) => a.kind === 'REPLY_DUE');
  return {
    partyId, director: party.name, icd,
    tenure: rec ? { from: tenure!.from, to: tenure!.to, designation: rec.designation, din: rec.din, source: rec.source, updatedAt: rec.updatedAt } : null,
    lookback: windows,
    transactions: visible.map((t) => ({ id: t.id, kindLabel: PUFE_LABEL[t.kind as PufeKind], counterparty: t.counterparty, transactionOn: iso(t.transactionOn), relatedParty: t.relatedParty, status: t.status, ...transactionWindow({ kind: t.kind, relatedParty: t.relatedParty, transactionOn: iso(t.transactionOn) }, windows) })),
    handover: handover.map((h) => ({ id: h.id, item: h.item, handedOverOn: iso(h.handedOverOn), notHandedReason: h.notHandedReason, documentId: h.documentId, rpAcknowledgedOn: iso(h.rpAcknowledgedOn), rpNote: h.rpNote, state: handoverState({ handedOverOn: iso(h.handedOverOn), rpAcknowledgedOn: iso(h.rpAcknowledgedOn) }), createdAt: h.createdAt })),
    queries: queries.map((q) => ({ id: q.id, askedOn: iso(q.askedOn), askedBy: q.askedBy, question: q.question, answerBy: iso(q.answerBy), answer: q.answer, answeredOn: iso(q.answeredOn), documentId: q.documentId, overdue: !q.answer && !!q.answerBy && iso(q.answerBy)! < today })),
    replyAlerts,
    unregistered: unregisteredApplications(visible.map((t) => ({ id: t.id, kind: t.kind, status: t.status, applicationRef: t.applicationRef, applicationOn: iso(t.applicationOn) })), rows.map((r) => r.docketRaw)),
  };
}

/**
 * The director's own record (need 5 in case study section 6.1). Not private: the RP's team sees it and
 * acknowledges the hand-over; private defence notes stay on "My position".
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class DirectorRecordController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('director/record')
  async mine(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      return {
        ...(await recordOf(tx, actor, me.id, { director: true })),
        note: `Your tenure, hand-over and answers are seen by the RP's office (they are part of the case record). Keep your own copies. Look-back windows are computed from the commencement date and your tenure. ${LEGAL_REVIEW}`,
      };
    });
  }

  /** Records (or corrects) the director's tenure. Either the director's side or the team may set it. */
  @Post('director/record/tenure')
  async tenure(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    return this.prisma.withCase(actor.caseId, async (tx) => this.setTenure(tx, actor, (await directorParty(tx, actor)).id, parse(Tenure, body)));
  }

  @Post('director-records/:partyId/tenure')
  async teamTenure(@CurrentActor() actor: CaseActor, @Param('partyId', ParseUUIDPipe) partyId: string, @Body() body: unknown) {
    requireTeamWriter(actor);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.directorPartyOrThrow(tx, actor, partyId);
      return this.setTenure(tx, actor, partyId, parse(Tenure, body));
    });
  }

  private async setTenure(tx: Tx, actor: CaseActor, partyId: string, b: z.infer<typeof Tenure>) {
    const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true } });
    refuseIf(tenureProblems({ from: b.tenureFrom, to: b.tenureTo ?? null }, iso(c.commencementDate)));
    const before = await tx.directorRecord.findUnique({ where: { caseId_partyId: { caseId: actor.caseId, partyId } } });
    const data = { tenureFrom: day(b.tenureFrom)!, tenureTo: day(b.tenureTo), designation: b.designation ?? null, din: b.din ?? null, source: b.source ?? null, updatedById: actor.userId };
    const r = before ? await tx.directorRecord.update({ where: { id: before.id }, data }) : await tx.directorRecord.create({ data: { caseId: actor.caseId, partyId, ...data } });
    await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_TENURE_RECORDED', entityType: 'DirectorRecord', entityId: r.id, details: JSON.parse(JSON.stringify({ partyId, from: before ? { tenureFrom: iso(before.tenureFrom), tenureTo: iso(before.tenureTo), din: before.din } : null, to: b })), correlationId: actor.requestId });
    return { ok: true };
  }

  /** The director records a hand-over line: handed over on a date, or not handed over and why. */
  @Post('director/record/handover')
  async handover(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(Handover, body);
    refuseIf(handoverProblems({ item: b.item, handedOverOn: b.handedOverOn ?? null, notHandedReason: b.notHandedReason ?? null }));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      if (b.documentId) await tx.document.findFirstOrThrow({ where: { id: b.documentId, caseId: actor.caseId } });
      const h = await tx.directorHandoverItem.create({ data: { caseId: actor.caseId, partyId: me.id, item: b.item, handedOverOn: day(b.handedOverOn), notHandedReason: b.notHandedReason ?? null, documentId: b.documentId ?? null, recordedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_HANDOVER_RECORDED', entityType: 'DirectorHandoverItem', entityId: h.id, details: JSON.parse(JSON.stringify({ partyId: me.id, ...b })), correlationId: actor.requestId });
      return { id: h.id };
    });
  }

  /** The director records a query they received (by email or letter), to answer it here. */
  @Post('director/record/queries')
  async query(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(Query, body);
    return this.prisma.withCase(actor.caseId, async (tx) => this.addQuery(tx, actor, (await directorParty(tx, actor)).id, b));
  }

  /** The team raises a query to a director. */
  @Post('director-records/queries')
  async teamQuery(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireTeamWriter(actor);
    const b = parse(TeamQuery, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.directorPartyOrThrow(tx, actor, b.partyId);
      const { partyId, ...q } = b;
      return this.addQuery(tx, actor, partyId, q);
    });
  }

  private async addQuery(tx: Tx, actor: CaseActor, partyId: string, b: z.infer<typeof Query>) {
    if (b.answerBy && b.answerBy < b.askedOn) refuseIf(['The date for the answer cannot be before the query.']);
    const q = await tx.directorQuery.create({ data: { caseId: actor.caseId, partyId, askedOn: day(b.askedOn)!, askedBy: b.askedBy, question: b.question, answerBy: day(b.answerBy), raisedById: actor.userId } });
    await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_QUERY_RECORDED', entityType: 'DirectorQuery', entityId: q.id, details: { partyId, askedOn: b.askedOn, askedBy: b.askedBy, answerBy: b.answerBy ?? null }, correlationId: actor.requestId });
    return { id: q.id };
  }

  /** The director's written answer. An answer, once given, is not edited; a further answer is a new query line. */
  @Post('director/record/queries/:id/answer')
  async answer(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Answer, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      const q = await tx.directorQuery.findFirst({ where: { id, caseId: actor.caseId, partyId: me.id } });
      if (!q) throw new NotFoundException('No such query to you.');
      if (q.answer) throw new ConflictException({ code: 'ALREADY_ANSWERED', message: 'This query has been answered. Record a further answer as a new item.' });
      if (b.answeredOn < iso(q.askedOn)!) refuseIf(['The answer cannot be dated before the query.']);
      if (b.documentId) await tx.document.findFirstOrThrow({ where: { id: b.documentId, caseId: actor.caseId } });
      await tx.directorQuery.update({ where: { id }, data: { answer: b.answer, answeredOn: day(b.answeredOn), answeredById: actor.userId, documentId: b.documentId ?? null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_QUERY_ANSWERED', entityType: 'DirectorQuery', entityId: id, details: { partyId: me.id, answeredOn: b.answeredOn, length: b.answer.length, documentId: b.documentId ?? null }, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  /** The team: every director's record on the case. */
  @Get('director-records')
  async teamList(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    if (!isTeam(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "This list is for the professional's team." });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const parties = await tx.party.findMany({ where: { caseId: actor.caseId, kind: 'SUSPENDED_DIRECTOR' }, orderBy: { name: 'asc' }, select: { id: true } });
      return Promise.all(parties.map((p) => recordOf(tx, actor, p.id, { director: false })));
    });
  }

  /** The RP acknowledges a hand-over line. */
  @Post('director-records/handover/:id/acknowledge')
  async acknowledge(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireTeamWriter(actor);
    const b = parse(Ack, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const h = await tx.directorHandoverItem.findFirst({ where: { id, caseId: actor.caseId } });
      if (!h) throw new NotFoundException('No such hand-over line.');
      if (!h.handedOverOn) refuseIf(['This item is recorded as not handed over. Record a note instead, or ask the director to record the hand-over.']);
      if (h.rpAcknowledgedOn) throw new ConflictException({ code: 'ALREADY_ACKNOWLEDGED', message: 'Already acknowledged.' });
      if (b.acknowledgedOn < iso(h.handedOverOn)!) refuseIf(['The acknowledgement cannot be dated before the hand-over.']);
      await tx.directorHandoverItem.update({ where: { id }, data: { rpAcknowledgedOn: day(b.acknowledgedOn), rpAckById: actor.userId, rpNote: b.note ?? null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_HANDOVER_ACKNOWLEDGED', entityType: 'DirectorHandoverItem', entityId: id, details: { partyId: h.partyId, item: h.item, acknowledgedOn: b.acknowledgedOn, note: b.note ?? null }, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  private async directorPartyOrThrow(tx: Tx, actor: CaseActor, partyId: string) {
    const p = await tx.party.findFirst({ where: { id: partyId, caseId: actor.caseId, kind: 'SUSPENDED_DIRECTOR' } });
    if (!p) throw new NotFoundException('No such suspended director on this case.');
  }
}
