import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Module, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, Res, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { canSee, canUploadTo } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { contentDisposition, DOCUMENT_STORAGE, DocumentStorage, storageFromEnv } from './storage';
import { safeFileName, settle, storeVersion } from './vault';

const MAX_UPLOAD = 50 * 1024 * 1024;
const CATEGORIES = ['APPOINTMENT', 'ORDER', 'PUBLIC_ANNOUNCEMENT', 'CLAIMS_LIST', 'EOI', 'AUCTION_NOTICE', 'NOTICE', 'CORRESPONDENCE',
  // Data room and the applicant's workspace.
  'FINANCIAL_STATEMENTS', 'CIRP_COSTS', 'CREDITORS_LIST', 'RFRP', 'VALUATION', 'RESOLUTION_PLAN', 'DEPOSIT', 'OTHER'] as const;

const NewDocument = z.object({
  title: z.string().trim().min(2).max(200),
  category: z.enum(CATEGORIES),
  audience: z.enum(['TEAM', 'PARTICIPANTS', 'PARTY', 'DIRECTORS', 'APPLICANTS', 'PRIVATE']),
  partyId: Uuid.optional().nullable().or(z.literal('').transform(() => null)),
  /** Directors' room: JSON array of user ids to share with (sent as one form field). */
  recipients: z.string().max(10_000).optional(),
  message: z.string().trim().max(1000).optional().or(z.literal('').transform(() => undefined)),
}).strict();
const Recipients = z.array(Uuid).min(1, 'Choose at least one person to share with.').max(50);

type Tx = Parameters<Parameters<PrismaService['withCase']>[1]>[0];
/** The directors' room of a case: suspended directors in office on the case, and advocates acting for a director. */
export async function directorsRoom(tx: Tx, caseId: string) {
  const now = new Date();
  const rows = await tx.caseAssignment.findMany({
    where: { caseId, state: 'ACTIVE', capacity: { in: ['SUSPENDED_DIRECTOR', 'COUNSEL'] }, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
    select: { userId: true, capacity: true, representedPartyId: true, user: { select: { fullName: true } } },
  });
  const directorParties = new Set(rows.filter((r) => r.capacity === 'SUSPENDED_DIRECTOR' && r.representedPartyId).map((r) => r.representedPartyId!));
  const parties = await tx.party.findMany({ where: { caseId, id: { in: rows.map((r) => r.representedPartyId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const pname = (id: string | null) => parties.find((p) => p.id === id)?.name ?? null;
  const members = rows
    .filter((r) => r.capacity === 'SUSPENDED_DIRECTOR' || (r.representedPartyId && directorParties.has(r.representedPartyId)))
    .map((r) => ({ userId: r.userId, name: r.user.fullName, role: r.capacity === 'SUSPENDED_DIRECTOR' ? 'Director' : `Advocate for ${pname(r.representedPartyId) ?? 'a director'}`, party: pname(r.representedPartyId) }));
  // One row per person (someone may hold two capacities).
  return [...new Map(members.map((m) => [m.userId, m])).values()];
}

type Upload = { originalname: string; mimetype: string; size: number; buffer: Buffer };

/**
 * The case's restricted document store (P01): each document has an audience; every version is
 * kept, hashed and never changed; downloads are checked against the person's current access.
 */
@Controller('cases/:caseId/documents')
@UseGuards(AuthGuard)
export class DocumentsController {
  constructor(private readonly prisma: PrismaService, @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage) {}

  /** Who sees a document: by audience, or for the directors' room, its sender and the people it was sent to. */
  private sees(actor: CaseActor, d: { audience: string; partyId: string | null; createdById: string; shares?: { userId: string }[] }) {
    if (d.audience === 'DIRECTORS') return d.createdById === actor.userId || !!d.shares?.some((x) => x.userId === actor.userId);
    return canSee(actor, d as { audience: 'TEAM' | 'PARTICIPANTS' | 'PARTY' | 'APPLICANTS' | 'PRIVATE'; partyId: string | null });
  }

  /** The directors' room: who is in it, and whether this person may share there. */
  @Get('room')
  async room(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const members = await directorsRoom(tx, actor.caseId);
      const inRoom = members.some((m) => m.userId === actor.userId);
      const pending = inRoom ? await tx.documentShare.count({ where: { caseId: actor.caseId, userId: actor.userId, reviewedAt: null } }) : 0;
      return { inRoom, members: inRoom ? members.filter((m) => m.userId !== actor.userId) : [], pending };
    });
  }

  /** Mark a document shared with me in the directors' room as reviewed. */
  @Post(':id/reviewed')
  async reviewed(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'CASE_VIEW');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.documentShare.updateMany({ where: { caseId: actor.caseId, documentId: id, userId: actor.userId }, data: { reviewedAt: new Date() } });
      if (r.count !== 1) throw new NotFoundException('No such document shared with you.');
      return { ok: true };
    });
  }

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const docs = await this.prisma.withCase(actor.caseId, (tx) => tx.document.findMany({
      where: { caseId: actor.caseId },
      include: { versions: { orderBy: { versionNo: 'desc' }, select: { versionNo: true, fileName: true, size: true, sha256: true, scanVerdict: true, verification: true, sourceFetchedAt: true, createdAt: true } }, shares: { select: { userId: true, sharedById: true, message: true, reviewedAt: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
    }));
    const names = new Map<string, string>();
    const ids = [...new Set(docs.filter((d) => d.audience === 'DIRECTORS').flatMap((d) => [d.createdById, ...d.shares.map((x) => x.userId)]))];
    if (ids.length) (await this.prisma.appUser.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).forEach((u) => names.set(u.id, u.fullName));
    return docs.filter((d) => this.sees(actor, d)).map((d) => {
      const room = d.audience === 'DIRECTORS';
      const mine = room ? d.shares.find((x) => x.userId === actor.userId) : undefined;
      return {
        id: d.id, title: d.title, category: d.category, audience: d.audience, partyId: d.partyId, source: d.source, sourceUrl: d.sourceUrl, createdAt: d.createdAt,
        latest: d.versions[0] ?? null, versions: d.versions.length,
        room: room ? {
          sharedBy: names.get(d.createdById) ?? 'someone', byMe: d.createdById === actor.userId,
          with: d.shares.map((x) => ({ name: names.get(x.userId) ?? 'someone', reviewed: x.reviewedAt !== null })),
          pending: !!mine && mine.reviewedAt === null, message: mine?.message ?? d.shares.find((x) => x.message)?.message ?? null,
        } : null,
      };
    });
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD } }))
  async upload(@CurrentActor() actor: CaseActor, @UploadedFile() file: Upload | undefined, @Body() body: unknown) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    const b = parse(NewDocument, body);
    if (b.audience === 'DIRECTORS') return this.shareInRoom(actor, file, b);
    if (b.audience !== 'PRIVATE') requireCap(actor, 'DOC_UPLOAD');
    // A party's private papers always go to that party.
    const target = { audience: b.audience, partyId: b.audience === 'PRIVATE' ? actor.representedPartyId : (b.partyId ?? null) };
    if (!canUploadTo(actor, target)) throw new ForbiddenException({ code: 'AUDIENCE_NOT_ALLOWED', message: "You can add documents only to your own party's workspace." });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      if (target.partyId) await tx.party.findFirstOrThrow({ where: { id: target.partyId, caseId: actor.caseId } });
      const doc = await tx.document.create({
        data: { caseId: actor.caseId, title: b.title, category: b.category, audience: b.audience, partyId: target.partyId, source: 'UPLOAD', createdById: actor.userId },
      });
      const v = await storeVersion(tx, this.storage, {
        caseId: actor.caseId, documentId: doc.id, fileName: safeFileName(file.originalname), contentType: file.mimetype || 'application/octet-stream',
        body: file.buffer, verification: 'UNVERIFIED', uploadedById: actor.userId,
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DOCUMENT_ADDED', entityType: 'Document', entityId: doc.id, details: { title: doc.audience === 'PRIVATE' ? '(private to the party)' : doc.title, audience: doc.audience, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict }, correlationId: actor.requestId });
      // An infected file is recorded (and its attempt audited) but never reaches the vault.
      return { id: doc.id, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict };
    });
  }

  private async shareInRoom(actor: CaseActor, file: Upload, b: z.infer<typeof NewDocument>) {
    let ids: string[];
    try { ids = parse(Recipients, JSON.parse(b.recipients ?? '[]')); } catch (e) { if (e instanceof SyntaxError) throw new BadRequestException('Choose who to share with.'); throw e; }
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const members = await directorsRoom(tx, actor.caseId);
      if (!members.some((m) => m.userId === actor.userId)) throw new ForbiddenException({ code: 'NOT_IN_ROOM', message: "Only suspended directors and directors' advocates on this case can share here." });
      const allowed = new Set(members.map((m) => m.userId));
      const to = [...new Set(ids)].filter((id) => id !== actor.userId);
      if (to.length === 0 || to.some((id) => !allowed.has(id))) throw new BadRequestException('Share only with the directors and advocates listed.');
      const doc = await tx.document.create({ data: { caseId: actor.caseId, title: b.title, category: b.category, audience: 'DIRECTORS', partyId: null, source: 'UPLOAD', createdById: actor.userId } });
      const v = await storeVersion(tx, this.storage, {
        caseId: actor.caseId, documentId: doc.id, fileName: safeFileName(file.originalname), contentType: file.mimetype || 'application/octet-stream',
        body: file.buffer, verification: 'UNVERIFIED', uploadedById: actor.userId,
      });
      await tx.documentShare.createMany({ data: to.map((userId) => ({ caseId: actor.caseId, documentId: doc.id, userId, sharedById: actor.userId, message: b.message ?? null })) });
      // The audit trail (seen by the RP's team) records the event without the title or the people.
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ROOM_DOCUMENT_SHARED', entityType: 'Document', entityId: doc.id, details: { recipients: to.length, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict }, correlationId: actor.requestId });
      return { id: doc.id, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict };
    });
  }

  @Post(':id/versions')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD } }))
  async newVersion(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Upload | undefined) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const doc = await tx.document.findFirst({ where: { id, caseId: actor.caseId }, include: { shares: { select: { userId: true } } } });
      if (!doc || !this.sees(actor, doc)) throw new NotFoundException('No such document on this case.');
      if (doc.audience === 'DIRECTORS') {
        // Anyone it was shared with may add a revised version; the others see it again as pending.
        const v = await storeVersion(tx, this.storage, { caseId: actor.caseId, documentId: doc.id, fileName: safeFileName(file.originalname), contentType: file.mimetype || 'application/octet-stream', body: file.buffer, verification: 'UNVERIFIED', uploadedById: actor.userId });
        await tx.documentShare.updateMany({ where: { documentId: doc.id, userId: { not: actor.userId } }, data: { reviewedAt: null } });
        if (doc.createdById !== actor.userId) await tx.documentShare.updateMany({ where: { documentId: doc.id, userId: actor.userId }, data: { reviewedAt: new Date() } });
        await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ROOM_DOCUMENT_VERSION_ADDED', entityType: 'Document', entityId: doc.id, details: { versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict }, correlationId: actor.requestId });
        return { id: doc.id, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict };
      }
      if (doc.audience !== 'PRIVATE') requireCap(actor, 'DOC_UPLOAD');
      if (!canUploadTo(actor, doc)) throw new ForbiddenException({ code: 'AUDIENCE_NOT_ALLOWED', message: 'You cannot add versions to this document.' });
      if (doc.source === 'IBBI') throw new ConflictException({ code: 'IBBI_COPY', message: 'An IBBI copy is kept as downloaded. Add your own version as a separate document.' });
      const v = await storeVersion(tx, this.storage, {
        caseId: actor.caseId, documentId: doc.id, fileName: safeFileName(file.originalname), contentType: file.mimetype || 'application/octet-stream',
        body: file.buffer, verification: 'UNVERIFIED', uploadedById: actor.userId,
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DOCUMENT_VERSION_ADDED', entityType: 'Document', entityId: doc.id, details: { versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict }, correlationId: actor.requestId });
      return { id: doc.id, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict };
    });
  }

  @Get(':id/versions/:versionNo/download')
  async download(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('versionNo', ParseIntPipe) versionNo: number, @Res() res: Response) {
    requireCap(actor, 'CASE_VIEW');
    const out = await this.prisma.withCase(actor.caseId, async (tx) => {
      const doc = await tx.document.findFirst({ where: { id, caseId: actor.caseId }, include: { shares: { select: { userId: true } } } });
      // Same answer for "does not exist" and "not for you".
      if (!doc || !this.sees(actor, doc)) throw new NotFoundException('No such document on this case.');
      const v = await tx.documentVersion.findUnique({ where: { documentId_versionNo: { documentId: id, versionNo } } });
      if (!v) throw new NotFoundException('No such version.');
      const verdict = await settle(tx, this.storage, v);
      if (verdict !== 'CLEAN') throw new ConflictException({ code: `SCAN_${verdict}`, message: verdict === 'PENDING' ? 'The malware scan has not finished yet. Try again in a minute.' : 'This file did not pass the malware scan and cannot be downloaded.' });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DOCUMENT_DOWNLOADED', entityType: 'Document', entityId: id, details: { versionNo }, correlationId: actor.requestId });
      return v;
    });
    const url = await this.storage.downloadUrl(out.storageKey, out.fileName, out.contentType);
    if (url) return res.redirect(302, url);
    res.setHeader('content-type', out.contentType);
    res.setHeader('content-disposition', contentDisposition(out.fileName));
    res.setHeader('x-content-sha256', out.sha256);
    res.send(await this.storage.readVault(out.storageKey));
  }
}

@Module({
  controllers: [DocumentsController],
  providers: [{ provide: DOCUMENT_STORAGE, useFactory: storageFromEnv }],
  exports: [DOCUMENT_STORAGE],
})
export class DocumentsModule {}
