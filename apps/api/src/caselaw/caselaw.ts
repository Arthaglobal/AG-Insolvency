import { Body, ConflictException, Controller, ForbiddenException, Get, Headers, Inject, Injectable, Logger, Module, NotFoundException, OnApplicationBootstrap, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { AppUser, CaseLaw, Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CurrentUser } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf } from '../common/validation';
import { DOCUMENT_STORAGE, DocumentStorage } from '../documents/storage';
import { DocumentsModule } from '../documents/documents';
import { IbbiModule, IbbiService } from '../ibbi/ibbi';
import { PrismaService } from '../prisma/prisma.service';
import { Forum, FORUM_LABEL, FORUMS, listingUrl, parseListing, searchProblems, sectionsMentioned } from './caselaw-rules';
import { ISSUE_KEYS, issueLabel } from './issues';
import { CASELAW_LIBRARY, CaseCaseLawController, CaseLawLibrary, CaseLawLibraryController, libraryFromEnv } from './library';
import { readWanted, TAG_RULES_VERSION, updateWanted } from './resume';
import { IBC_SECTION_TITLES, sectionTitle } from './ibc-sections';

const PAGES_PER_RUN_MAX = 25;
const Import = z.object({ forum: z.enum(FORUMS), pages: z.number().int().min(1).max(PAGES_PER_RUN_MAX).default(5) }).strict();
const Note = z.object({ headnote: z.string().trim().max(5000).nullable().optional(), tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(), starred: z.boolean().optional() }).strict();
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Reads IBBI's order listings a few pages at a time, newest first, through the same polite queue as
 * the CIRP Corner (one request every IBBI_MIN_INTERVAL_SECONDS, never in parallel). A run is
 * started by a person and is bounded; it resumes where the last one stopped. Once a forum has been
 * read to its oldest page, later runs only look at page 1 for new orders.
 */
@Injectable()
export class CaseLawIndexer {
  private running = new Set<string>();
  private background = new Map<string, { stop: boolean; batches: number; added: number; startedAt: Date }>();
  constructor(private readonly prisma: PrismaService, private readonly ibbi: IbbiService) {}

  backgroundStatus() { return [...this.background.entries()].map(([forum, b]) => ({ forum, batches: b.batches, added: b.added, startedAt: b.startedAt, stopping: b.stop })); }

  /**
   * Keeps reading a forum, batch after batch, until the oldest page is reached (2016) or someone
   * stops it; still one request at a time with the polite gap, and a 30-second pause between
   * batches. Runs inside the API process on the practice's own server.
   */
  startBackground(forum: Forum, userId: string) {
    if (this.background.has(forum)) throw new ConflictException({ code: 'INDEXER_BUSY', message: `${FORUM_LABEL[forum]} is already being read in the background.` });
    const state = { stop: false, batches: 0, added: 0, startedAt: new Date() };
    this.background.set(forum, state);
    void updateWanted((w) => { w.indexers[forum] = userId; });
    void (async () => {
      let errors = 0;
      try {
        for (;;) {
          if (state.stop || process.env.IBBI_FETCH === 'off') break;
          const r = await this.run(forum, PAGES_PER_RUN_MAX, userId);
          state.batches++; state.added += r.added;
          if (r.complete) break;
          // IBBI sometimes stops answering for a while: wait and carry on, giving up after six tries in a row.
          // Up to ~12 hours of an unreachable IBBI (or a sleeping laptop) before giving up.
          if (r.lastError) { if (++errors >= 72) break; await new Promise((res) => setTimeout(res, 10 * 60_000)); continue; }
          errors = 0;
          await new Promise((res) => setTimeout(res, 30_000));
        }
      } catch (e) {
        await this.prisma.caseLawCrawl.update({ where: { forum }, data: { lastError: e instanceof Error ? e.message.slice(0, 300) : 'background run failed' } }).catch(() => undefined);
      } finally {
        this.background.delete(forum);
        // Only a finished list or an administrator's stop is forgotten; otherwise the read resumes on the next start.
        const done = await this.prisma.caseLawCrawl.findUnique({ where: { forum } }).then((c) => c?.complete ?? false).catch(() => false);
        if (done || state.stop) await updateWanted((w) => { delete w.indexers[forum]; });
      }
    })();
    return { forum, started: true };
  }

  /** Reads a forum's list again from page 1 to the end (to pick up fields an earlier parser missed). */
  async reread(forum: Forum, userId: string) {
    if (this.background.has(forum) || this.running.has(forum)) throw new ConflictException({ code: 'INDEXER_BUSY', message: `${FORUM_LABEL[forum]} is being read now.` });
    await this.prisma.caseLawCrawl.upsert({ where: { forum }, update: { complete: false, nextPage: 1, lastError: null }, create: { forum } });
    return this.startBackground(forum, userId);
  }

  stopBackground(forum: Forum) { const b = this.background.get(forum); if (b) b.stop = true; return { forum, stopping: Boolean(b) }; }

  async run(forum: Forum, pages: number, userId: string) {
    if (this.running.has(forum)) throw new ConflictException({ code: 'INDEXER_BUSY', message: `The ${FORUM_LABEL[forum]} list is already being read. Wait for that run to finish.` });
    this.running.add(forum);
    try {
      const state = await this.prisma.caseLawCrawl.upsert({ where: { forum }, update: {}, create: { forum } });
      let page = state.complete ? 1 : state.nextPage;
      let read = 0, added = 0, lastError: string | null = null, complete = state.complete, diag = '';
      for (; read < pages; read++, page++) {
        const url = listingUrl(forum, page);
        let html: string;
        try {
          const r = await this.ibbi.fetchPage(url);
          if (r.status === 404) { complete = true; diag = `page ${page}: HTTP 404`; break; }
          if (r.status !== 200) { lastError = `IBBI answered ${r.status} on page ${page}.`; break; }
          html = r.html;
        } catch (e) { lastError = e instanceof Error ? e.message.slice(0, 300) : 'fetch failed'; break; }
        const parsed = parseListing(html, url);
        if (parsed.rows.length && parsed.rows.every((x) => !x.pdfUrl) && !diag) { const i = html.search(/<tr[^>]*>\s*<td/i); diag = `page ${page}: rows without a PDF link; first row: ${html.slice(i, i + 700).replace(/\s+/g, ' ')}`; }
        if (!parsed.rows.length) { complete = true; diag = `page ${page}: HTTP 200, no order rows (${(html.match(/<tr/gi) ?? []).length} tr, ${html.length} chars, final url ${url})`; break; }
        let newOnPage = 0;
        for (const row of parsed.rows) {
          const r = await this.prisma.caseLaw.upsert({
            where: { forum_orderDate_subject: { forum, orderDate: new Date(`${row.orderDate}T00:00:00Z`), subject: row.subject } },
            update: { pdfUrl: row.pdfUrl ?? undefined, pdfSizeKb: row.pdfSizeKb ?? undefined, remarks: row.remarks ?? undefined },
            create: { forum, orderDate: new Date(`${row.orderDate}T00:00:00Z`), subject: row.subject, parties: row.parties, caseNo: row.caseNo, remarks: row.remarks, pdfUrl: row.pdfUrl, pdfSizeKb: row.pdfSizeKb, sections: sectionsMentioned(row.subject), sourcePage: url },
            select: { createdAt: true, updatedAt: true },
          });
          if (Math.abs(r.createdAt.getTime() - r.updatedAt.getTime()) < 2000) newOnPage++;
        }
        added += newOnPage;
        // Already complete and page 1 brought nothing new: stop early, IBBI has nothing newer.
        // A list marked complete that never got past page 1 (an earlier parser gap) is not complete: read on.
        if (state.complete && state.nextPage <= 1 && parsed.hasNext) { complete = false; state.complete = false; }
        if (state.complete && newOnPage === 0) { read++; break; }
        if (!parsed.hasNext) { complete = true; read++; page++; break; }
      }
      const total = await this.prisma.caseLaw.count({ where: { forum } });
      await this.prisma.caseLawCrawl.update({ where: { forum }, data: { nextPage: complete ? (state.complete ? state.nextPage : page) : page, complete, lastRunAt: new Date(), lastRunPages: read, lastRunNew: added, lastError, totalIndexed: total } });
      await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: userId, capacity: 'PRACTICE', action: 'CASELAW_INDEXED', entityType: 'CaseLawCrawl', entityId: forum, details: { forum, pages: read, added, complete, lastError } }));
      return { forum, pagesRead: read, added, complete, lastError, totalIndexed: total, diag: diag || undefined };
    } finally {
      this.running.delete(forum);
    }
  }
}

/** The practice's case-law library: search the index, read the PDF, keep headnotes and tags. */
@Controller('caselaw')
@UseGuards(AuthGuard)
export class CaseLawController {
  constructor(private readonly prisma: PrismaService, private readonly indexer: CaseLawIndexer, private readonly ibbi: IbbiService, @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage, private readonly library: CaseLawLibrary) {}

  private async member(user: AppUser) {
    const m = await this.prisma.orgMember.findFirst({ where: { userId: user.id, org: { kind: 'IP_PRACTICE' } } });
    if (!m) throw new ForbiddenException({ code: 'PRACTICE_ONLY', message: 'The case-law library is for the staff of an insolvency practice.' });
    return m;
  }

  @Get('status')
  async status(@CurrentUser() _user: AppUser) {
    // Open to every signed-in user: the library is public court orders.
    const crawls = await this.prisma.caseLawCrawl.findMany();
    const counts = await this.prisma.caseLaw.groupBy({ by: ['forum'], _count: { _all: true }, _min: { orderDate: true }, _max: { orderDate: true } });
    return {
      forums: FORUMS.map((f) => {
        const c = crawls.find((x) => x.forum === f); const n = counts.find((x) => x.forum === f);
        return { forum: f, label: FORUM_LABEL[f], listing: listingUrl(f, 1), indexed: n?._count._all ?? 0, oldest: iso(n?._min.orderDate), newest: iso(n?._max.orderDate), nextPage: c?.nextPage ?? 1, complete: c?.complete ?? false, lastRunAt: c?.lastRunAt ?? null, lastRunPages: c?.lastRunPages ?? 0, lastRunNew: c?.lastRunNew ?? 0, lastError: c?.lastError ?? null };
      }),
      background: this.indexer.backgroundStatus(),
      fetchOn: process.env.IBBI_FETCH !== 'off', intervalSeconds: Number(process.env.IBBI_MIN_INTERVAL_SECONDS ?? 5), pagesPerRunMax: PAGES_PER_RUN_MAX,
      note: 'IBBI publishes these orders as unauthenticated copies. The index is read a few pages at a time with a pause between requests; the library then keeps each PDF one at a time with the same pause.',
    };
  }

  /** Reads the next few listing pages of a forum (an administrator of the practice). */
  @Post('import')
  async import(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator starts an indexing run." });
    const b = parse(Import, body);
    return this.indexer.run(b.forum, b.pages, user.id);
  }

  /** Keeps reading a forum in the background until its oldest page (2016) is reached. */
  @Post('import/background')
  async background(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator starts an indexing run." });
    const { forum } = parse(z.object({ forum: z.enum(FORUMS) }).strict(), body);
    return this.indexer.startBackground(forum, user.id);
  }

  /** Reads a forum's whole list again from the newest page (updates existing orders, adds missing ones). */
  @Post('import/reread')
  async reread(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator starts an indexing run." });
    const { forum } = parse(z.object({ forum: z.enum(FORUMS) }).strict(), body);
    return this.indexer.reread(forum, user.id);
  }

  @Post('import/stop')
  async stop(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator stops an indexing run." });
    const { forum } = parse(z.object({ forum: z.enum(FORUMS) }).strict(), body);
    return this.indexer.stopBackground(forum);
  }

  @Get()
  async search(@CurrentUser() user: AppUser, @Query('q') q?: string, @Query('forum') forum?: string, @Query('from') from?: string, @Query('to') to?: string, @Query('remarks') remarks?: string, @Query('section') section?: string, @Query('starred') starred?: string, @Query('page') pageRaw?: string, @Query('issue') issue?: string, @Query('inText') inText?: string, @Query('verified') verified?: string, @Query('mentions') mentions?: string) {
    void user; // every signed-in user may search the library
    refuseIf(searchProblems({ from: from || null, to: to || null }));
    const page = Math.max(1, Number(pageRaw ?? 1) || 1);
    const fullText = inText === '1' && Boolean(q?.trim());
    const words = fullText ? [] : (q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
    // Search inside the orders' text (Postgres full text, English stemming), best matches first.
    let rank: Map<string, number> | null = null;
    if (fullText) {
      const hits = await this.prisma.$queryRaw<{ id: string; rank: number }[]>`SELECT case_law_id AS id, ts_rank(to_tsvector('english', body), q) AS rank FROM case_law_texts, websearch_to_tsquery('english', ${q!.trim().slice(0, 200)}) q WHERE to_tsvector('english', body) @@ q ORDER BY rank DESC LIMIT 1000`;
      rank = new Map(hits.map((h) => [h.id, Number(h.rank)]));
    }
    const sec = section?.trim().toUpperCase().replace(/\(([A-Z]+)\)/g, (m) => m.toLowerCase());
    const where: Prisma.CaseLawWhereInput = {
      ...(forum && (FORUMS as readonly string[]).includes(forum) ? { forum } : {}),
      ...(from ? { orderDate: { gte: new Date(`${from}T00:00:00Z`) } } : {}),
      ...(to ? { orderDate: { ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}), lte: new Date(`${to}T00:00:00Z`) } } : {}),
      ...(remarks ? { remarks: { contains: remarks, mode: 'insensitive' } } : {}),
      // By default a section filter finds the orders mainly about that section; mentions=1 widens it to any citation.
      ...(sec ? (mentions === '1' || sec.includes('(')
        ? { OR: [{ sections: { has: sec } }, { textSections: { has: sec } }] }
        : { OR: [{ keySections: { has: sec } }, { AND: [{ textReadAt: null }, { sections: { has: sec } }] }] }) : {}),
      ...(issue && ISSUE_KEYS.includes(issue) ? { issues: { has: issue } } : {}),
      ...(verified === '1' ? { issuesVerified: true } : {}),
      ...(starred === '1' ? { starred: true } : {}),
      ...(rank ? { id: { in: [...rank.keys()] } } : {}),
      AND: words.map((w) => ({ OR: [{ subject: { contains: w, mode: 'insensitive' as const } }, { caseNo: { contains: w, mode: 'insensitive' as const } }, { headnote: { contains: w, mode: 'insensitive' as const } }, { tags: { has: w.toLowerCase() } }] })),
    };
    let total: number; let rows: CaseLaw[];
    if (rank) {
      const all = await this.prisma.caseLaw.findMany({ where });
      all.sort((a, b) => (rank!.get(b.id) ?? 0) - (rank!.get(a.id) ?? 0));
      total = all.length; rows = all.slice((page - 1) * 50, page * 50);
    } else {
      [total, rows] = await Promise.all([
        this.prisma.caseLaw.count({ where }),
        this.prisma.caseLaw.findMany({ where, orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * 50, take: 50 }),
      ]);
    }
    const snippets = new Map<string, string>();
    if (rank && rows.length) {
      const ids = rows.map((r) => r.id);
      const sn = await this.prisma.$queryRaw<{ id: string; snippet: string }[]>`SELECT case_law_id AS id, ts_headline('english', left(body, 200000), websearch_to_tsquery('english', ${q!.trim().slice(0, 200)}), 'StartSel=[[, StopSel=]], MaxFragments=2, MaxWords=30, MinWords=12, FragmentDelimiter= … ') AS snippet FROM case_law_texts WHERE case_law_id = ANY(${ids}::uuid[])`;
      for (const x of sn) snippets.set(x.id, x.snippet);
    }
    return {
      total, page, pageSize: 50, fullText,
      rows: rows.map((r) => ({
        id: r.id, forum: r.forum, forumLabel: FORUM_LABEL[r.forum as Forum] ?? r.forum, orderDate: iso(r.orderDate), subject: r.subject, parties: r.parties, caseNo: r.caseNo, remarks: r.remarks,
        sections: [...new Set([...r.sections, ...r.textSections.slice(0, 6)])], keySections: r.keySections.map((k) => ({ section: k, title: sectionTitle(k) })), pdfUrl: r.pdfUrl, pdfSizeKb: r.pdfSizeKb, stored: Boolean(r.storageKey), hasText: Boolean(r.textReadAt) && !r.needsOcr, needsOcr: r.needsOcr, pdfError: r.pdfError, pdfPages: r.pdfPages, textChars: r.textChars,
        issues: r.issues.map((k) => ({ key: k, label: issueLabel(k) })), issuesVerified: r.issuesVerified,
        headnote: r.headnote, tags: r.tags, starred: r.starred, snippet: snippets.get(r.id) ?? null,
      })),
    };
  }

  /** Sections of the Code with their short titles, for the section filter. */
  @Get('sections')
  sectionList() {
    return { sections: Object.entries(IBC_SECTION_TITLES).map(([section, title]) => ({ section, title })) };
  }

  /** Headnote, tags and star: the practice's own reading of an order. */
  @Post(':id/note')
  async note(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user);
    const b = parse(Note, body);
    const r = await this.prisma.caseLaw.updateMany({ where: { id }, data: { headnote: b.headnote === undefined ? undefined : b.headnote, tags: b.tags?.map((t) => t.toLowerCase()), starred: b.starred, notedById: user.id } });
    if (r.count !== 1) throw new NotFoundException('No such order in the library.');
    return { ok: true };
  }

  /**
   * The PDF, for the in-app viewer only: every signed-in user may read an order, but the file is not
   * offered for download. The viewer sends the x-agi-view header; a plain link or browser tab gets a
   * refusal, there is no signed storage link, and the response is not cached. (A determined user can
   * still capture what the screen shows; the viewer marks every page with the reader's name.)
   * Fetched from IBBI the first time someone asks, kept in the vault with its hash after that.
   */
  @Get(':id/pdf')
  async pdf(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Headers('x-agi-view') view: string | undefined, @Res() res: { setHeader(k: string, v: string): void; status(n: number): { send(b: Buffer): void } }) {
    if (view !== '1') throw new ForbiddenException({ code: 'VIEW_ONLY', message: 'Orders are read in the AG Insolvency viewer; downloading is not offered.' });
    const r = await this.prisma.caseLaw.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('No such order in the library.');
    if (!r.pdfUrl) throw new NotFoundException({ code: 'NO_PDF', message: 'IBBI lists this order without a PDF.' });
    let key = r.storageKey;
    if (!key) {
      const bytes = await this.library.keep(id);
      void this.library.readText(id).catch(() => undefined);
      key = (await this.prisma.caseLaw.findUniqueOrThrow({ where: { id }, select: { storageKey: true } })).storageKey!;
      await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'CASELAW_PDF_FETCHED', entityType: 'CaseLaw', entityId: id, details: { url: r.pdfUrl, bytes } }));
    }
    // Orders opened before the library existed were kept in the document vault.
    const store = (await this.library.storage.inVault(key)).present ? this.library.storage : this.storage;
    const body = await store.readVault(key);
    res.setHeader('content-type', 'application/octet-stream');
    res.setHeader('cache-control', 'no-store, private');
    res.setHeader('x-content-type-options', 'nosniff');
    return res.status(200).send(body);
  }

  /** pdf.js for the viewer, served from the API's own copy (no download controls are drawn). */
  @Get('viewer/:file')
  viewerScript(@Param('file') file: string, @Res() res: { setHeader(k: string, v: string): void; status(n: number): { send(b: Buffer | string): void } }) {
    const name = file === 'pdf.js' ? 'pdf' : file === 'pdf.worker.js' ? 'pdf.worker' : null;
    if (!name) throw new NotFoundException('No such file.');
    const fs = require('node:fs') as typeof import('node:fs');
    let path: string | null = null;
    for (const f of [`pdfjs-dist/legacy/build/${name}.min.js`, `pdfjs-dist/legacy/build/${name}.js`]) { try { path = require.resolve(f); break; } catch { /* try the next */ } }
    if (!path) throw new NotFoundException({ code: 'NO_PDFJS', message: 'The PDF viewer is not installed on this server.' });
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    res.setHeader('cache-control', 'public, max-age=86400');
    return res.status(200).send(fs.readFileSync(path));
  }
}

/** After the API starts, carries on with whatever the administrator had left running (see resume.ts). */
@Injectable()
export class CaseLawResume implements OnApplicationBootstrap {
  private readonly log = new Logger('CaseLawResume');
  constructor(private readonly indexer: CaseLawIndexer, private readonly library: CaseLawLibrary) {}
  onApplicationBootstrap() {
    if (process.env.CASELAW_AUTORESUME === 'off') return;
    setTimeout(() => void (async () => {
      const w = await readWanted();
      // Text a better reader can now read is queued again before the library resumes (it reads pending texts first).
      if (w.textReader !== 'pdfjs' && this.library.pdfJsAvailable()) {
        const n = await this.library.resetFailedTexts().catch(() => 0);
        await updateWanted((x) => { x.textReader = 'pdfjs'; });
        if (n) this.log.log(`Queued ${n} orders to read their text again with pdf.js.`);
      }
      for (const [forum, userId] of Object.entries(w.indexers)) {
        if ((FORUMS as readonly string[]).includes(forum)) { try { this.indexer.startBackground(forum as Forum, userId); this.log.log(`Resumed reading ${forum}.`); } catch { /* already running */ } }
      }
      if (w.library) { try { this.library.start(w.library.forums.filter((f): f is Forum => (FORUMS as readonly string[]).includes(f)), w.library.userId); this.log.log('Resumed filling the library.'); } catch { /* already running */ } }
      if ((w.tagRules ?? 1) < TAG_RULES_VERSION) {
        const n = await this.library.retagAll().catch((e) => { this.log.error(`Re-tagging failed: ${e instanceof Error ? e.message : e}`); return -1; });
        if (n >= 0) { await updateWanted((x) => { x.tagRules = TAG_RULES_VERSION; }); this.log.log(`Re-tagged ${n} orders with tagging rules v${TAG_RULES_VERSION}.`); }
      }
    })(), 20_000);
  }
}

@Module({
  imports: [IbbiModule, DocumentsModule],
  controllers: [CaseLawLibraryController, CaseLawController, CaseCaseLawController],
  providers: [CaseLawIndexer, CaseLawLibrary, CaseLawResume, { provide: CASELAW_LIBRARY, useFactory: libraryFromEnv }],
})
export class CaseLawModule {}
