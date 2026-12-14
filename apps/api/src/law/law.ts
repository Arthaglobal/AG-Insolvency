// Law library (AGI-045): reading the law as it stood on a date, and the confirmation screen where a
// person checks each period's words and in-force dates (owner's decision 7: the owner reviews the
// pilot). Nothing here is produced by a model: the words were read from IBBI's PDFs by code, and a
// person confirms or corrects them. Every change is written to the audit trail.
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AppUser, Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CurrentUser } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse } from '../common/validation';
import { sha256Hex } from '../documents/storage';
import { PrismaService } from '../prisma/prisma.service';
import { canMerge, planStartChange, textAsOn, wefDates } from './law-rules';

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string) => new Date(`${s}T00:00:00Z`);

const Confirm = z.object({ confirmed: z.boolean() }).strict();
const Start = z.object({ inForceFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
const Words = z.object({ heading: z.string().trim().max(300).nullable().optional(), body: z.string().min(1).max(200_000), reason: z.string().trim().min(3).max(500) }).strict();
const REVIEWER = "Reviewer's note: ";
const Note = z.object({ note: z.string().max(5000).nullable() }).strict();

@Controller('law')
@UseGuards(AuthGuard)
export class LawController {
  constructor(private readonly prisma: PrismaService) {}

  /** The law is read by the staff of an insolvency practice; only its administrator confirms or corrects it. */
  private async member(user: AppUser, admin = false) {
    const m = await this.prisma.orgMember.findFirst({ where: { userId: user.id, org: { kind: 'IP_PRACTICE' } } });
    if (!m) throw new ForbiddenException({ code: 'PRACTICE_ONLY', message: 'The law library is for the staff of an insolvency practice.' });
    if (admin && !m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator confirms or corrects the text of the law." });
    return m;
  }

  private audit(user: AppUser, action: string, entityId: string, details: Prisma.InputJsonObject) {
    return this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action, entityType: 'LawProvisionText', entityId, details }));
  }

  /** The instruments that have provisions recorded, with how many texts are confirmed. */
  @Get('instruments')
  async instruments(@CurrentUser() user: AppUser) {
    await this.member(user);
    const rows = await this.prisma.lawInstrument.findMany({ where: { provisions: { some: {} } }, include: { provisions: { select: { texts: { select: { status: true } } } } }, orderBy: { key: 'asc' } });
    const docs = await this.prisma.lawDocument.groupBy({ by: ['section'], _count: true, where: { sha256: { not: null } } });
    return {
      instruments: rows.map((r) => {
        const texts = r.provisions.flatMap((p) => p.texts);
        return { key: r.key, kind: r.kind, shortTitle: r.shortTitle, authority: r.authority, provisions: r.provisions.length, texts: texts.length, confirmed: texts.filter((t) => t.status === 'CONFIRMED').length };
      }),
      documentsHeld: docs.map((d) => ({ section: d.section, count: d._count })),
      note: 'The words were read by code from the PDFs on IBBI’s Legal Framework pages and are unconfirmed until the practice’s administrator checks each period against the amending Act and its commencement notification.',
    };
  }

  /** Every provision of an instrument with its periods, the source of each, and the w.e.f. dates in its footnotes. */
  @Get('instruments/:key')
  async provisions(@CurrentUser() user: AppUser, @Param('key') key: string) {
    await this.member(user);
    const inst = await this.prisma.lawInstrument.findUnique({ where: { key } });
    if (!inst) throw new NotFoundException('No such law in the library.');
    const provisions = await this.prisma.lawProvision.findMany({
      where: { instrumentId: inst.id },
      orderBy: { sortKey: 'asc' },
      include: { texts: { orderBy: { inForceFrom: 'asc' }, include: { sourceDocument: { select: { id: true, title: true, sourceUrl: true, listedOn: true, asAmendedUpto: true } } } } },
    });
    const amendments = await this.prisma.lawDocument.findMany({ where: { instrumentId: inst.id, docKind: { in: ['AMENDMENT', 'ORDINANCE', 'CORRIGENDUM'] } }, orderBy: { listedOn: 'asc' }, select: { id: true, title: true, listedOn: true, sourceUrl: true, docKind: true } });
    const confirmers = await this.prisma.appUser.findMany({ where: { id: { in: provisions.flatMap((p) => p.texts.map((t) => t.confirmedById).filter((x): x is string => !!x)) } }, select: { id: true, fullName: true } });
    return {
      instrument: { key: inst.key, kind: inst.kind, shortTitle: inst.shortTitle, authority: inst.authority },
      amendments: amendments.map((a) => ({ ...a, listedOn: iso(a.listedOn) })),
      provisions: provisions.map((p) => ({
        id: p.id, ref: p.ref, kind: p.kind, heading: p.heading,
        texts: p.texts.map((t) => ({
          id: t.id, inForceFrom: iso(t.inForceFrom), inForceTo: iso(t.inForceTo), heading: t.heading, body: t.body, omitted: t.omitted, basis: t.basis, status: t.status, note: t.note,
          wef: wefDates(t.note ?? ''),
          confirmedBy: confirmers.find((c) => c.id === t.confirmedById)?.fullName ?? null, confirmedAt: t.confirmedAt,
          source: t.sourceDocument ? { ...t.sourceDocument, listedOn: iso(t.sourceDocument.listedOn), asAmendedUpto: iso(t.sourceDocument.asAmendedUpto) } : null, sourceSha256: t.sourceSha256,
        })),
      })),
    };
  }

  /** The words of one provision as they stood on a date (null when none is recorded for that date). */
  @Get('as-on')
  async asOn(@CurrentUser() user: AppUser, @Query('instrument') key: string, @Query('ref') ref: string, @Query('date') date: string) {
    await this.member(user);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new BadRequestException('Give the date as YYYY-MM-DD.');
    const p = await this.prisma.lawProvision.findFirst({ where: { ref, instrument: { key } }, include: { texts: true } });
    if (!p) throw new NotFoundException('No such provision in the library.');
    const t = textAsOn(p.texts.map((x) => ({ ...x, inForceFrom: iso(x.inForceFrom)!, inForceTo: iso(x.inForceTo) })), date);
    return { instrument: key, ref, date, text: t ? { id: t.id, inForceFrom: t.inForceFrom, inForceTo: t.inForceTo, heading: t.heading, body: t.body, status: t.status } : null };
  }

  private async text(id: string) {
    const t = await this.prisma.lawProvisionText.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('No such text in the library.');
    return t;
  }

  /** Confirms a period (words and dates checked), or reopens it. */
  @Post('texts/:id/confirm')
  async confirm(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user, true);
    const b = parse(Confirm, body);
    const t = await this.text(id);
    await this.prisma.lawProvisionText.update({ where: { id }, data: b.confirmed ? { status: 'CONFIRMED', confirmedById: user.id, confirmedAt: new Date() } : { status: 'UNCONFIRMED', confirmedById: null, confirmedAt: null } });
    await this.audit(user, b.confirmed ? 'LAW_TEXT_CONFIRMED' : 'LAW_TEXT_REOPENED', id, { provisionId: t.provisionId, inForceFrom: iso(t.inForceFrom), inForceTo: iso(t.inForceTo), bodySha256: sha256Hex(Buffer.from(t.body)) });
    return { ok: true };
  }

  /** Corrects when a period starts; the period before it then ends on the same date. */
  @Post('texts/:id/start')
  async start(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user, true);
    const b = parse(Start, body);
    const t = await this.text(id);
    const all = await this.prisma.lawProvisionText.findMany({ where: { provisionId: t.provisionId } });
    const plan = planStartChange(all.map((x) => ({ id: x.id, inForceFrom: iso(x.inForceFrom)!, inForceTo: iso(x.inForceTo), status: x.status })), id, b.inForceFrom);
    if (!plan.ok) throw new ConflictException({ code: 'LAW_PERIOD', message: plan.reason });
    await this.prisma.$transaction(plan.updates.map((u) => this.prisma.lawProvisionText.update({ where: { id: u.id }, data: { ...(u.inForceFrom ? { inForceFrom: day(u.inForceFrom) } : {}), ...(u.inForceTo ? { inForceTo: day(u.inForceTo) } : {}) } })));
    await this.audit(user, 'LAW_TEXT_START_CHANGED', id, { provisionId: t.provisionId, from: iso(t.inForceFrom), to: b.inForceFrom, updates: plan.updates });
    return { ok: true, updates: plan.updates };
  }

  /** Corrects the words read from the PDF (spacing, a stray line). Only while the period is unconfirmed; the reason is recorded. */
  @Post('texts/:id/words')
  async words(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user, true);
    const b = parse(Words, body);
    const t = await this.text(id);
    if (t.status === 'CONFIRMED') throw new ConflictException({ code: 'LAW_CONFIRMED', message: 'Reopen the period before correcting its words.' });
    await this.prisma.lawProvisionText.update({ where: { id }, data: { body: b.body, ...(b.heading !== undefined ? { heading: b.heading } : {}) } });
    await this.audit(user, 'LAW_TEXT_WORDS_CORRECTED', id, { provisionId: t.provisionId, reason: b.reason, beforeSha256: sha256Hex(Buffer.from(t.body)), afterSha256: sha256Hex(Buffer.from(b.body)), before: t.body.length > 20_000 ? null : t.body });
    return { ok: true };
  }

  /**
   * Merges a period into the one just before it, when both hold the same law and differ only in how
   * IBBI's PDFs printed it. The earlier period keeps its words and runs on to the later one's end.
   * Done by the database function agi_law_merge_period (the API role cannot delete rows itself);
   * the removed period's dates and words are kept in the audit trail.
   */
  @Post('texts/:id/merge')
  async merge(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.member(user, true);
    const t = await this.text(id);
    const all = await this.prisma.lawProvisionText.findMany({ where: { provisionId: t.provisionId } });
    const check = canMerge(all.map((x) => ({ id: x.id, inForceFrom: iso(x.inForceFrom)!, inForceTo: iso(x.inForceTo), status: x.status })), id);
    if (!check.ok) throw new ConflictException({ code: 'LAW_MERGE', message: check.reason });
    try {
      await this.prisma.$queryRaw`SELECT agi_law_merge_period(${id}::uuid)`;
    } catch (e) {
      const m = e instanceof Error ? e.message.match(/LAW_MERGE: ([^\n"`]+)/) : null;
      throw new ConflictException({ code: 'LAW_MERGE', message: m ? m[1] : 'The periods could not be merged.' });
    }
    await this.audit(user, 'LAW_TEXT_MERGED', id, { provisionId: t.provisionId, intoId: check.intoId, removed: { inForceFrom: iso(t.inForceFrom), inForceTo: iso(t.inForceTo), heading: t.heading, note: t.note, bodySha256: sha256Hex(Buffer.from(t.body)), body: t.body.length > 20_000 ? null : t.body } });
    return { ok: true, intoId: check.intoId };
  }

  /** The reviewer's note on a period, kept beside the footnotes (e.g. "same words as before; the PDFs differ only in spacing"). */
  @Post('texts/:id/note')
  async note(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user, true);
    const b = parse(Note, body);
    const t = await this.text(id);
    // The note also holds the footnotes read from the PDF; the reviewer's note is its own line.
    const kept = (t.note ?? '').split('\n').filter((l) => l && !l.startsWith(REVIEWER));
    const note = [...kept, ...(b.note?.trim() ? [`${REVIEWER}${b.note.trim().replace(/\s*\n\s*/g, ' ')}`] : [])].join('\n') || null;
    await this.prisma.lawProvisionText.update({ where: { id }, data: { note } });
    await this.audit(user, 'LAW_TEXT_NOTE', id, { provisionId: t.provisionId, before: t.note, after: note });
    return { ok: true };
  }
}

@Module({ controllers: [LawController] })
export class LawModule {}
