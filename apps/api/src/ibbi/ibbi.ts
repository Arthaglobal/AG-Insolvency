import {
  Body, Controller, ForbiddenException, Get, HttpException, HttpStatus, Inject, Injectable, Module, NotFoundException, Param, Post, Query, ServiceUnavailableException, UseGuards,
} from '@nestjs/common';
import { AppUser, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, CurrentUser, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { debtorIdKind, normaliseDebtorId } from '../cases/case-rules';
import { parse, refuseIf } from '../common/validation';
import { DocumentsModule } from '../documents/documents';
import { DOCUMENT_STORAGE, DocumentStorage } from '../documents/storage';
import { safeFileName, storeVersion } from '../documents/vault';
import { PrismaService } from '../prisma/prisma.service';
import { categoryFor, cirpCornerUrl, CirpCorner, downloadProblems, isIbbiUrl, nextAllowedAt, parseCirpCorner, parseSectionPage, SECTION_LABEL, SectionDocument, SectionKey } from './ibbi-rules';

const DISCLAIMER = 'Copied from ibbi.gov.in. IBBI receives orders from various sources and does not authenticate them; check important documents against the issuing court or tribunal.';
const CIN_COOLDOWN_MS = 10 * 60 * 1000;
const PAGE_MAX = 3 * 1024 * 1024;
const PDF_MAX = 25 * 1024 * 1024;
/** Orders kept in the case-law library may be larger than an attachment (long judgments, owner's decision 14 Dec 2026). */
export const LIBRARY_PDF_MAX = 150 * 1024 * 1024;

/**
 * Polite, on-demand access to ibbi.gov.in: one person, one case, one request at a time. No crawling
 * or bulk download. Every request is recorded (IbbiLookup) with its time, address and page hash.
 * Switch off entirely with IBBI_FETCH=off.
 */
@Injectable()
export class IbbiService {
  private lastRequestAt: number | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaService) {}

  private headers() {
    return { 'user-agent': process.env.IBBI_CONTACT ?? 'AG Insolvency case setup', accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' };
  }

  /** Requests to IBBI run one after another, at least IBBI_MIN_INTERVAL_SECONDS apart. */
  private polite<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const gap = Number(process.env.IBBI_MIN_INTERVAL_SECONDS ?? 5) * 1000;
      const { wait } = nextAllowedAt(this.lastRequestAt, null, Date.now(), gap, 0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      try {
        return await fn();
      } finally {
        this.lastRequestAt = Date.now();
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private ensureOn() {
    if ((process.env.IBBI_FETCH ?? 'on') === 'off') throw new ServiceUnavailableException({ code: 'IBBI_OFF', message: 'Fetching from IBBI is switched off on this server.' });
  }

  private async get(url: string, max: number): Promise<{ status: number; contentType: string; body: Buffer }> {
    if (!isIbbiUrl(url)) throw new ForbiddenException('Only ibbi.gov.in addresses can be fetched.');
    const res = await fetch(url, { headers: this.headers(), redirect: 'follow', signal: AbortSignal.timeout(max > PDF_MAX ? 300_000 : 20_000) }).catch((e: unknown) => {
      throw new ServiceUnavailableException({ code: 'IBBI_UNREACHABLE', message: `IBBI's website did not respond (${e instanceof Error ? e.message : 'network error'}). Try again later.` });
    });
    if (!isIbbiUrl(res.url || url)) throw new ForbiddenException('IBBI redirected to another website; nothing was fetched.');
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > max) throw new HttpException({ code: 'IBBI_TOO_LARGE', message: 'The file on IBBI is too large to attach.' }, HttpStatus.PAYLOAD_TOO_LARGE);
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > max) throw new HttpException({ code: 'IBBI_TOO_LARGE', message: 'The file on IBBI is too large to attach.' }, HttpStatus.PAYLOAD_TOO_LARGE);
    return { status: res.status, contentType: res.headers.get('content-type') ?? '', body };
  }

  /** Any ibbi.gov.in page, through the same polite queue (used by the case-law indexer). */
  async fetchPage(url: string): Promise<{ status: number; html: string }> {
    this.ensureOn();
    const page = await this.polite(() => this.get(url, PAGE_MAX));
    return { status: page.status, html: page.body.toString('utf8') };
  }

  /** Reads the CIRP Corner page for a CIN and records the look-up. */
  async lookup(cin: string, userId: string, caseId: string | null): Promise<{ lookupId: string; fetchedAt: Date; url: string; result: CirpCorner; cached: boolean }> {
    this.ensureOn();
    const url = cirpCornerUrl(cin);
    // The same CIN was read within the last few minutes: reuse it instead of asking IBBI again.
    const recent = await this.prisma.withCases(caseId ? [caseId] : [], (tx) => tx.ibbiLookup.findFirst({ where: { cin, httpStatus: 200, fetchedAt: { gt: new Date(Date.now() - CIN_COOLDOWN_MS) } }, orderBy: { fetchedAt: 'desc' } }));
    if (recent && (!caseId || recent.caseId === caseId || recent.caseId === null)) {
      return { lookupId: recent.id, fetchedAt: recent.fetchedAt, url: recent.url, result: recent.summary as unknown as CirpCorner, cached: true };
    }
    const page = await this.polite(() => this.get(url, PAGE_MAX));
    const result: CirpCorner = page.status === 200
      ? parseCirpCorner(page.body.toString('utf8'), url)
      : { cin: null, debtorName: null, sections: {}, claims: [], documents: [], totalRecords: null, warnings: [`IBBI answered with status ${page.status}.`] };
    const write = (tx: Prisma.TransactionClient) => tx.ibbiLookup.create({
      data: { cin, url, caseId, requestedById: userId, httpStatus: page.status, pageSha256: createHash('sha256').update(page.body).digest('hex'), summary: result as unknown as Prisma.InputJsonObject },
    });
    const row = caseId ? await this.prisma.withCase(caseId, write) : await this.prisma.withCases([], write);
    return { lookupId: row.id, fetchedAt: row.fetchedAt, url, result, cached: false };
  }

  /**
   * Reads one section page (and, when it only links onward, one page further), politely. The result
   * is kept for a few minutes so repeated clicks do not hit IBBI again.
   */
  async section(url: string, userId: string, caseId: string): Promise<{ fetchedAt: Date; cached: boolean; documents: SectionDocument[]; warnings: string[]; url: string }> {
    this.ensureOn();
    if (!isIbbiUrl(url)) throw new ForbiddenException('Only ibbi.gov.in addresses can be fetched.');
    const recent = await this.prisma.withCase(caseId, (tx) => tx.ibbiLookup.findFirst({ where: { caseId, url, httpStatus: 200, fetchedAt: { gt: new Date(Date.now() - CIN_COOLDOWN_MS) } }, orderBy: { fetchedAt: 'desc' } }));
    if (recent) { const s = recent.summary as unknown as { documents: SectionDocument[]; warnings: string[] }; return { fetchedAt: recent.fetchedAt, cached: true, url, ...s }; }
    const page = await this.polite(() => this.get(url, PAGE_MAX));
    let result = page.status === 200 ? parseSectionPage(page.body.toString('utf8'), url) : { documents: [], pages: [], warnings: [`IBBI answered with status ${page.status}.`] };
    // One level further when the section page is only a menu (at most 3 sub-pages, politely spaced).
    if (!result.documents.length && result.pages.length) {
      const docs: SectionDocument[] = [];
      for (const sub of result.pages.slice(0, 3)) {
        const p = await this.polite(() => this.get(sub.url, PAGE_MAX));
        if (p.status === 200) docs.push(...parseSectionPage(p.body.toString('utf8'), sub.url).documents.filter((d) => !docs.some((x) => x.url === d.url)));
      }
      if (docs.length) result = { documents: docs, pages: result.pages, warnings: [] };
    }
    const summary = { documents: result.documents, warnings: result.warnings };
    const c = await this.prisma.withCase(caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: caseId }, select: { debtorCin: true } }));
    const row = await this.prisma.withCase(caseId, (tx) => tx.ibbiLookup.create({ data: { cin: c.debtorCin ?? '', url, caseId, requestedById: userId, httpStatus: page.status, pageSha256: createHash('sha256').update(page.body).digest('hex'), summary: summary as unknown as Prisma.InputJsonObject } }));
    return { fetchedAt: row.fetchedAt, cached: false, url, ...summary };
  }

  async download(url: string, max = PDF_MAX) {
    this.ensureOn();
    const fetchedAt = new Date();
    const f = await this.polite(() => this.get(url, max));
    if (f.status !== 200) throw new ServiceUnavailableException({ code: 'IBBI_STATUS', message: `IBBI answered with status ${f.status}; nothing was attached.` });
    refuseIf(downloadProblems({ url, contentType: f.contentType, size: f.body.length, firstBytes: f.body.subarray(0, 1024) }, max), 'IBBI_FILE_REFUSED');
    return { ...f, fetchedAt };
  }
}

const Attach = z.object({
  url: z.string().url().max(1000),
  title: z.string().trim().min(2).max(200).optional(),
  section: z.enum(['DETAILS', 'PUBLIC_ANNOUNCEMENT', 'CLAIMS', 'RESOLUTION_PLAN_INVITATION', 'ORDERS', 'AUCTION_NOTICE']).optional(),
}).strict();

function view(r: { lookupId: string; fetchedAt: Date; url: string; result: CirpCorner; cached: boolean }) {
  return {
    ...r,
    sections: Object.entries(r.result.sections).map(([key, url]) => ({ key, label: SECTION_LABEL[key as SectionKey], url })),
    disclaimer: DISCLAIMER,
  };
}

@Controller()
@UseGuards(AuthGuard)
export class IbbiController {
  constructor(private readonly prisma: PrismaService, private readonly ibbi: IbbiService, @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage) {}

  /**
   * During case setup: look up a CIN on IBBI before the case exists. Open to administrators of an
   * organisation (the people who can open cases).
   */
  @Get('ibbi/cirp-corner')
  async preview(@CurrentUser() user: AppUser, @Query('cin') raw: string | undefined) {
    const admin = await this.prisma.orgMember.findFirst({ where: { userId: user.id, isAdmin: true } });
    if (!admin) throw new ForbiddenException({ code: 'NOT_ORG_ADMIN', message: "Only your organisation's administrators can look up a new case on IBBI." });
    const kind = raw ? debtorIdKind(raw) : null;
    refuseIf(kind === 'CIN' ? [] : ['Enter a company CIN (21 characters). IBBI lists corporate processes by CIN.']);
    const r = await this.ibbi.lookup(normaliseDebtorId(raw!), user.id, null);
    await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: user.id, capacity: null, action: 'IBBI_LOOKUP', entityType: 'IbbiLookup', entityId: r.lookupId, details: { cin: normaliseDebtorId(raw!), cached: r.cached } }));
    return view(r);
  }

  /** Re-reads the case's IBBI page. */
  @Post('cases/:caseId/ibbi/refresh')
  async refresh(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'IBBI_FETCH');
    const c = await this.prisma.withCase(actor.caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorCin: true } }));
    if (!c.debtorCin || debtorIdKind(c.debtorCin) !== 'CIN') throw new NotFoundException({ code: 'NO_CIN', message: "Add the corporate debtor's CIN to the case first." });
    const r = await this.ibbi.lookup(c.debtorCin, actor.userId, actor.caseId);
    await this.prisma.withCase(actor.caseId, (tx) => writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'IBBI_LOOKUP', entityType: 'IbbiLookup', entityId: r.lookupId, details: { cin: c.debtorCin, cached: r.cached }, correlationId: actor.requestId }));
    return view(r);
  }

  /** Opens one section of the CIRP Corner (Orders, Public Announcement …) and lists its PDFs, with dates. */
  @Post('cases/:caseId/ibbi/sections/:key')
  async section(@CurrentActor() actor: CaseActor, @Param('key') key: string) {
    requireCap(actor, 'IBBI_FETCH');
    const latest = await this.prisma.withCase(actor.caseId, (tx) => tx.ibbiLookup.findFirst({ where: { caseId: actor.caseId, httpStatus: 200, url: { contains: '/claims/claim-process/' } }, orderBy: { fetchedAt: 'desc' } }));
    const sections = (latest?.summary as unknown as CirpCorner | null)?.sections ?? {};
    const url = sections[key as SectionKey];
    if (!url) throw new NotFoundException({ code: 'NO_SECTION', message: 'Read the IBBI page first; this section was not found on it.' });
    const r = await this.ibbi.section(url, actor.userId, actor.caseId);
    await this.prisma.withCase(actor.caseId, (tx) => writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'IBBI_SECTION_READ', entityType: 'IbbiLookup', entityId: actor.caseId, details: { section: key, url, documents: r.documents.length, cached: r.cached }, correlationId: actor.requestId }));
    return { key, label: SECTION_LABEL[key as SectionKey], ...r, disclaimer: DISCLAIMER };
  }

  /** The latest IBBI look-up recorded for the case, without asking IBBI again. */
  @Get('cases/:caseId/ibbi')
  async latest(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const row = await this.prisma.withCase(actor.caseId, (tx) => tx.ibbiLookup.findFirst({ where: { caseId: actor.caseId }, orderBy: { fetchedAt: 'desc' } }));
    if (!row) return null;
    return view({ lookupId: row.id, fetchedAt: row.fetchedAt, url: row.url, result: row.summary as unknown as CirpCorner, cached: true });
  }

  /**
   * Downloads one PDF from IBBI and files it on the case as an "IBBI copy", visible to all
   * participants (it is already public), with its address, download time and hash.
   */
  @Post('cases/:caseId/ibbi/attach')
  async attach(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'IBBI_FETCH');
    const b = parse(Attach, body);
    refuseIf(isIbbiUrl(b.url) ? [] : ['Only documents on ibbi.gov.in can be attached this way.']);
    const existing = await this.prisma.withCase(actor.caseId, (tx) => tx.document.findFirst({ where: { caseId: actor.caseId, source: 'IBBI', sourceUrl: b.url }, select: { id: true } }));
    if (existing) return { id: existing.id, alreadyAttached: true };
    const f = await this.ibbi.download(b.url);
    const fileName = safeFileName(decodeURIComponent(new URL(b.url).pathname.split('/').pop() || 'ibbi-document.pdf'));
    const title = b.title ?? fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const doc = await tx.document.create({
        data: { caseId: actor.caseId, title, category: categoryFor(title, b.section), audience: 'PARTICIPANTS', source: 'IBBI', sourceUrl: b.url, createdById: actor.userId },
      });
      const v = await storeVersion(tx, this.storage, {
        caseId: actor.caseId, documentId: doc.id, fileName, contentType: 'application/pdf', body: f.body, verification: 'IBBI_COPY', sourceFetchedAt: f.fetchedAt, uploadedById: actor.userId,
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'IBBI_DOCUMENT_ATTACHED', entityType: 'Document', entityId: doc.id, details: { url: b.url, sha256: v.sha256, fetchedAt: f.fetchedAt.toISOString(), scan: v.scanVerdict }, correlationId: actor.requestId });
      return { id: doc.id, versionNo: v.versionNo, sha256: v.sha256, scan: v.scanVerdict, disclaimer: DISCLAIMER };
    });
  }
}

@Module({ imports: [DocumentsModule], controllers: [IbbiController], providers: [IbbiService], exports: [IbbiService] })
export class IbbiModule {}
