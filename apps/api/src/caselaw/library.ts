import { Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AppUser, Prisma } from '@prisma/client';
import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, CurrentUser, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse } from '../common/validation';
import { DocumentStorage, LocalStorage, sha256Hex, storageFromEnv } from '../documents/storage';
import { IbbiService, LIBRARY_PDF_MAX } from '../ibbi/ibbi';
import { PrismaService } from '../prisma/prisma.service';
import { Forum, FORUM_LABEL, FORUMS } from './caselaw-rules';
import { ISSUE_KEYS, ISSUES, issueLabel, suggestIssues } from './issues';
import { sectionTitle, STAKEHOLDER_SECTIONS } from './ibc-sections';
import { keepAwake } from './keep-awake';
import { updateWanted } from './resume';
import { cleanText, gb, keySections, libraryKey, looksScanned, sectionsInText } from './text-rules';

export const CASELAW_LIBRARY = Symbol('CASELAW_LIBRARY');
export interface LibraryStore { storage: DocumentStorage; root: string | null }

/**
 * Where the library keeps the PDFs. On AWS: the document buckets (STORAGE_DRIVER=s3). On the
 * practice's own machine: a permanent folder, CASELAW_LIBRARY_DIR, by default
 * Documents\AG Insolvency Library (never the temp folder, which Windows may clean).
 */
export function libraryFromEnv(): LibraryStore {
  if ((process.env.STORAGE_DRIVER ?? 'local') === 's3') return { storage: storageFromEnv(), root: null };
  const root = process.env.CASELAW_LIBRARY_DIR ?? join(homedir(), 'Documents', 'AG Insolvency Library');
  return { storage: new LocalStorage(root), root };
}

/** Order in which the library is filled unless the administrator chooses: binding precedent first. */
export const LIBRARY_ORDER: Forum[] = ['supreme-court', 'nclat', 'high-courts', 'nclt'];
const MIN_FREE_GB = () => Number(process.env.CASELAW_LIBRARY_MIN_FREE_GB ?? 5);
const MAX_ATTEMPTS = 3;
const iso = (d: Date) => d.toISOString().slice(0, 10);

type PdfParse = (b: Buffer) => Promise<{ numpages: number; text: string }>;
let parser: PdfParse | null | undefined;
/** pdf-parse is loaded lazily; without it PDFs are still kept and their text is read later. */
function pdfParser(): PdfParse | null {
  if (parser !== undefined) return parser;
  try {
    // The library's entry file runs a self-test when required directly; its lib file does not.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    parser = require('pdf-parse/lib/pdf-parse.js') as PdfParse;
  } catch {
    parser = null;
  }
  return parser;
}

type PdfJs = { getDocument(src: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }>; destroy(): Promise<void> }> } };
let pdfjs: PdfJs | null | undefined;
/**
 * pdf.js 3.11 (legacy build), used when pdf-parse's older bundled pdf.js cannot read a file — it
 * fails on many recent court PDFs with "bad XRef entry".
 */
function pdfJs(): PdfJs | null {
  if (pdfjs !== undefined) return pdfjs;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    pdfjs = require('pdfjs-dist/legacy/build/pdf.js') as PdfJs;
  } catch {
    pdfjs = null;
  }
  return pdfjs;
}

async function readWithPdfJs(body: Buffer): Promise<{ numpages: number; text: string }> {
  const lib = pdfJs();
  if (!lib) throw new Error('pdf.js is not installed');
  const doc = await lib.getDocument({ data: new Uint8Array(body), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 }).promise;
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      parts.push(tc.items.map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join(''));
    }
    return { numpages: doc.numPages, text: parts.join('\n\n') };
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

interface RunState { stop: boolean; forums: Forum[]; startedAt: Date; kept: number; read: number; failed: number; bytes: number; current: string | null; lastError: string | null; userId: string }
interface LastRun { startedAt: Date; finishedAt: Date; kept: number; read: number; failed: number; bytes: number; reason: string }

/**
 * The case-law library: keeps the PDF of every indexed order of the chosen forums, reads its text,
 * finds the sections it cites and suggests points of law. One file at a time through the same
 * polite IBBI queue as the indexer (one request every IBBI_MIN_INTERVAL_SECONDS); stops by itself
 * when the disk runs low, when IBBI stops answering, or when the administrator stops it.
 */
@Injectable()
export class CaseLawLibrary {
  private readonly log = new Logger('CaseLawLibrary');
  private state: RunState | null = null;
  private last: LastRun | null = null;
  constructor(private readonly prisma: PrismaService, private readonly ibbi: IbbiService, @Inject(CASELAW_LIBRARY) private readonly lib: LibraryStore) {}

  get storage() { return this.lib.storage; }
  textReaderAvailable() { return pdfParser() !== null; }
  pdfJsAvailable() { return pdfJs() !== null; }

  async freeBytes(): Promise<number | null> {
    if (!this.lib.root) return null;
    try {
      await fs.mkdir(this.lib.root, { recursive: true });
      const s = await fs.statfs(this.lib.root);
      return Number(s.bavail) * Number(s.bsize);
    } catch {
      return null;
    }
  }

  running() {
    const s = this.state;
    return s ? { forums: s.forums, startedAt: s.startedAt, kept: s.kept, read: s.read, failed: s.failed, gb: gb(s.bytes), current: s.current, lastError: s.lastError, stopping: s.stop } : null;
  }
  lastRun() { return this.last ? { ...this.last, gb: gb(this.last.bytes) } : null; }

  start(forums: Forum[], userId: string) {
    if (this.state) throw new ConflictException({ code: 'LIBRARY_BUSY', message: 'The library is already being filled. Stop it first to change the order.' });
    const state: RunState = { stop: false, forums, startedAt: new Date(), kept: 0, read: 0, failed: 0, bytes: 0, current: null, lastError: null, userId };
    this.state = state;
    void updateWanted((w) => { w.library = { forums, userId }; });
    void this.loop(state);
    return { started: true, forums };
  }

  stop() { if (this.state) this.state.stop = true; return { stopping: Boolean(this.state) }; }

  private async loop(s: RunState) {
    let reason = 'finished: every order of the chosen forums is in the library';
    // The PC is kept awake while the library fills (a laptop asleep overnight fetches nothing).
    const release = keepAwake('case-law library');
    try {
      await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: s.userId, capacity: 'PRACTICE', action: 'CASELAW_LIBRARY_STARTED', entityType: 'CaseLawLibrary', details: { forums: s.forums } })).catch(() => undefined);
      // The laptop may sleep and the database may restart: an error waits a minute and carries on (for up to ~6 hours).
      for (let attempt = 0; ; attempt++) {
        try {
          reason = await this.passes(s);
          break;
        } catch (e) {
          reason = `stopped by an error: ${e instanceof Error ? e.message.replace(/\s+/g, ' ').slice(0, 300) : 'unknown'}`;
          this.log.error(reason);
          if (s.stop || attempt >= 360) break;
          s.lastError = reason; s.current = 'waiting after an error (database or network); will carry on';
          for (let i = 0; i < 6 && !s.stop; i++) await new Promise((r) => setTimeout(r, 10_000));
          if (s.stop) { reason = 'stopped by the administrator'; break; }
        }
      }
    } finally {
      release();
      this.last = { startedAt: s.startedAt, finishedAt: new Date(), kept: s.kept, read: s.read, failed: s.failed, bytes: s.bytes, reason };
      this.state = null;
      // Finished, or stopped by the administrator: not resumed after a restart. Anything else (errors, low disk,
      // IBBI switched off) is resumed when the API next starts.
      if (reason.startsWith('finished') || reason.startsWith('stopped by the administrator')) await updateWanted((w) => { delete w.library; });
      await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: s.userId, capacity: 'PRACTICE', action: 'CASELAW_LIBRARY_ENDED', entityType: 'CaseLawLibrary', details: { kept: s.kept, read: s.read, failed: s.failed, bytes: s.bytes, reason } })).catch(() => undefined);
    }
  }

  /** Goes through the forums until every listed PDF is kept; returns why it ended. Throws on database errors. */
  private async passes(s: RunState): Promise<string> {
    let consecutiveFailures = 0;
    // Orders already kept whose text has not been read (e.g. kept before a text reader was installed).
    if (pdfParser()) await this.readPendingTexts(s);
    for (;;) {
      for (const forum of s.forums) {
        for (;;) {
          if (s.stop) return 'stopped by the administrator';
          if (process.env.IBBI_FETCH === 'off') return 'IBBI fetching is switched off (IBBI_FETCH=off)';
          const free = await this.freeBytes();
          if (free !== null && free < MIN_FREE_GB() * 1024 ** 3) return `stopped: less than ${MIN_FREE_GB()} GB free on the library disk`;
          const row = await this.prisma.caseLaw.findFirst({
            where: { forum, pdfUrl: { not: null }, storageKey: null, pdfAttempts: { lt: MAX_ATTEMPTS } },
            orderBy: [{ orderDate: 'desc' }, { createdAt: 'asc' }],
          });
          if (!row) break;
          s.current = `${FORUM_LABEL[forum]} · ${iso(row.orderDate)} · ${row.subject.slice(0, 80)}`;
          try {
            const bytes = await this.keep(row.id);
            s.kept++; s.bytes += bytes; consecutiveFailures = 0;
            if (pdfParser()) { await this.readText(row.id); s.read++; }
          } catch (e) {
            const msg = e instanceof Error ? e.message.slice(0, 300) : 'failed';
            if (/prisma|database|connection|P10\d\d|P20(24|28)/i.test(msg)) throw e;
            s.failed++; s.lastError = msg; consecutiveFailures++;
            await this.prisma.caseLaw.update({ where: { id: row.id }, data: { pdfAttempts: { increment: 1 }, pdfError: msg } });
            const unreachable = /did not respond|IBBI_UNREACHABLE|status 5\d\d|ECONN|ETIMEDOUT|aborted/i.test(msg);
            // Many failures in a row usually means IBBI or the network is down: wait longer rather than burn attempts.
            if (unreachable || consecutiveFailures >= 10) await new Promise((r) => setTimeout(r, Math.min(600_000, 60_000 * consecutiveFailures)));
          }
        }
      }
      if (pdfParser()) await this.readPendingTexts(s);
      // A forum whose list is still being read will gain more PDF links: come back for them.
      const reading = await this.prisma.caseLawCrawl.count({ where: { forum: { in: s.forums }, complete: false } });
      if (!reading) return 'finished: every order of the chosen forums is in the library';
      s.current = 'waiting for the order lists still being read';
      for (let i = 0; i < 60 && !s.stop; i++) await new Promise((r) => setTimeout(r, 10_000));
    }
  }

  /** Fetches one order's PDF from IBBI (polite queue, size and type checked) and keeps it with its hash. */
  async keep(id: string): Promise<number> {
    const r = await this.prisma.caseLaw.findUnique({ where: { id } });
    if (!r?.pdfUrl) throw new NotFoundException({ code: 'NO_PDF', message: 'IBBI lists this order without a PDF.' });
    if (r.storageKey) return 0;
    const f = await this.ibbi.download(r.pdfUrl, LIBRARY_PDF_MAX);
    const sha = sha256Hex(f.body);
    const key = libraryKey(r.forum, iso(r.orderDate), sha);
    const q = `quarantine/${key}`;
    await this.storage.putQuarantine(q, f.body, 'application/pdf', sha);
    await this.storage.promote(q, key);
    await this.prisma.caseLaw.update({ where: { id }, data: { storageKey: key, sha256: sha, fetchedAt: f.fetchedAt, pdfBytes: f.body.length, pdfError: null } });
    return f.body.length;
  }

  /** Reads the text of a kept PDF; records sections, suggested points of law and whether it needs OCR. */
  async readText(id: string) {
    const parse = pdfParser();
    if (!parse) return;
    const r = await this.prisma.caseLaw.findUnique({ where: { id } });
    if (!r?.storageKey) return;
    const body = await this.storage.readVault(r.storageKey);
    let text = ''; let pages = 0;
    try {
      let out: { numpages: number; text: string };
      // pdf.js 3.11 first (reads recent court PDFs); pdf-parse's older bundled pdf.js only as a fallback.
      if (pdfJs()) {
        try {
          out = await withTimeout(readWithPdfJs(body), 90_000, 'Reading the PDF (pdf.js)');
        } catch (first) {
          try {
            out = await withTimeout(parse(body), 60_000, 'Reading the PDF');
          } catch (second) {
            throw new Error(`pdf.js: ${first instanceof Error ? first.message : first}; pdf-parse: ${second instanceof Error ? second.message : second}`);
          }
        }
      } else {
        out = await withTimeout(parse(body), 60_000, 'Reading the PDF');
      }
      text = cleanText(out.text ?? ''); pages = out.numpages ?? 0;
    } catch (e) {
      await this.prisma.caseLaw.update({ where: { id }, data: { textReadAt: new Date(), textChars: 0, needsOcr: true, pdfError: `text: ${e instanceof Error ? e.message.slice(0, 200) : 'unreadable'}` } });
      return;
    }
    const scanned = looksScanned(text.length, pages);
    const textSections = scanned ? [] : sectionsInText(text);
    const keys = scanned ? r.sections.map((x: string) => x.replace(/\(.*$/, '')) : keySections(text, r.sections);
    const suggested = scanned ? [] : suggestIssues(`${r.subject}\n${text}`);
    await this.prisma.$transaction([
      this.prisma.caseLawText.upsert({ where: { caseLawId: id }, update: { body: text }, create: { caseLawId: id, body: text } }),
      this.prisma.caseLaw.update({
        where: { id },
        data: { textReadAt: new Date(), textChars: text.length, pdfPages: pages, needsOcr: scanned, textSections, keySections: keys, ...(r.issuesVerified ? {} : { issues: suggested }) },
      }),
    ]);
  }

  /**
   * Recomputes sections and suggested points of law for every order whose text has been read, from
   * the stored text (no download). Confirmed points of law are never changed.
   */
  async retagAll(): Promise<number> {
    let n = 0; let cursor: string | undefined;
    for (;;) {
      const batch = await this.prisma.caseLaw.findMany({ where: { textReadAt: { not: null }, needsOcr: false }, select: { id: true, subject: true, issuesVerified: true, sections: true }, orderBy: { id: 'asc' }, take: 100, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
      if (!batch.length) return n;
      for (const r of batch) {
        const t = await this.prisma.caseLawText.findUnique({ where: { caseLawId: r.id } });
        if (!t) continue;
        await this.prisma.caseLaw.update({ where: { id: r.id }, data: { textSections: sectionsInText(t.body), keySections: keySections(t.body, r.sections), ...(r.issuesVerified ? {} : { issues: suggestIssues(`${r.subject}\n${t.body}`) }) } });
        n++;
      }
      cursor = batch[batch.length - 1].id;
    }
  }

  /** Orders whose text could not be read are put back in the queue (after a better reader is installed). */
  async resetFailedTexts(): Promise<number> {
    const r = await this.prisma.caseLaw.updateMany({ where: { needsOcr: true, pdfError: { startsWith: 'text:' } }, data: { textReadAt: null, needsOcr: false, pdfError: null } });
    return r.count;
  }

  private async readPendingTexts(s: RunState) {
    // An order whose PDF cannot be opened here (e.g. kept on another computer) throws before it is marked,
    // so it is skipped for the rest of this run instead of being retried forever.
    const skipped: string[] = [];
    for (;;) {
      if (s.stop) return;
      const batch = await this.prisma.caseLaw.findMany({ where: { storageKey: { not: null }, textReadAt: null, ...(skipped.length ? { id: { notIn: skipped } } : {}) }, select: { id: true }, take: 50 });
      if (!batch.length) return;
      for (const b of batch) {
        if (s.stop) return;
        s.current = 'reading text of orders already kept';
        try { await this.readText(b.id); s.read++; } catch { skipped.push(b.id); }
      }
    }
  }
}

const Start = z.object({ forums: z.array(z.enum(FORUMS)).min(1).max(FORUMS.length).optional() }).strict();
const Issues = z.object({ issues: z.array(z.enum(ISSUE_KEYS as [string, ...string[]])).max(12), verified: z.boolean() }).strict();
const CaseIssues = z.object({ issues: z.array(z.enum(ISSUE_KEYS as [string, ...string[]])).max(20) }).strict();

/** Library status, start/stop, an order's text and its points of law. Practice staff only. */
@Controller('caselaw')
@UseGuards(AuthGuard)
export class CaseLawLibraryController {
  constructor(private readonly prisma: PrismaService, private readonly library: CaseLawLibrary) {}

  private async member(user: AppUser) {
    const m = await this.prisma.orgMember.findFirst({ where: { userId: user.id, org: { kind: 'IP_PRACTICE' } } });
    if (!m) throw new ForbiddenException({ code: 'PRACTICE_ONLY', message: 'The case-law library is for the staff of an insolvency practice.' });
    return m;
  }

  @Get('issues')
  issues() {
    return { draft: true, note: 'Points of law: a draft list for the legal reviewer. Tags found by keyword rules are suggestions until someone in the practice confirms them.', issues: ISSUES.map((i) => ({ key: i.key, label: i.label, stage: i.stage, sections: i.sections })) };
  }

  @Get('library')
  async status(@CurrentUser() _user: AppUser) {
    // Open to every signed-in user (counts only; starting and stopping stay with the practice admin).
    const listed = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { pdfUrl: { not: null } }, _count: { _all: true } });
    const kept = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { storageKey: { not: null } }, _count: { _all: true }, _sum: { pdfBytes: true } });
    const read = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { textReadAt: { not: null }, needsOcr: false }, _count: { _all: true } });
    const ocr = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { needsOcr: true }, _count: { _all: true } });
    const failed = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { storageKey: null, pdfAttempts: { gte: MAX_ATTEMPTS } }, _count: { _all: true } });
    const verified = await this.prisma.caseLaw.groupBy({ by: ['forum'], where: { issuesVerified: true }, _count: { _all: true } });
    const n = (rows: { forum: string; _count: { _all: number } }[], f: string) => rows.find((r) => r.forum === f)?._count._all ?? 0;
    const free = await this.library.freeBytes();
    return {
      forums: FORUMS.map((f) => ({ forum: f, label: FORUM_LABEL[f], withPdf: n(listed, f), kept: n(kept, f), textRead: n(read, f), needsOcr: n(ocr, f), failed: n(failed, f), verified: n(verified, f), gb: gb(Number(kept.find((r) => r.forum === f)?._sum.pdfBytes ?? 0)) })),
      running: this.library.running(),
      lastRun: this.library.lastRun(),
      freeGb: free === null ? null : gb(free),
      minFreeGb: MIN_FREE_GB(),
      textReader: this.library.textReaderAvailable(),
      pdfJs: this.library.pdfJsAvailable(),
      defaultOrder: LIBRARY_ORDER,
      note: 'Keeps the full PDF of every indexed order, one file at a time with the same pause between requests as the index. Stops by itself when the disk runs low or IBBI stops answering.',
    };
  }

  @Post('library/start')
  async start(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator fills the library." });
    const b = parse(Start, body ?? {});
    return this.library.start(b.forums ?? LIBRARY_ORDER, user.id);
  }

  @Post('library/stop')
  async stop(@CurrentUser() user: AppUser) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator stops the library." });
    return this.library.stop();
  }

  @Get(':id/text')
  async text(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.member(user);
    const t = await this.prisma.caseLawText.findUnique({ where: { caseLawId: id } });
    if (!t) throw new NotFoundException({ code: 'NO_TEXT', message: 'The text of this order has not been read yet.' });
    return { id, text: t.body };
  }

  /** Reads an order's text again (after a better reader is installed, or to check one). Administrator only. */
  @Post(':id/reread-text')
  async rereadText(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator does this." });
    await this.prisma.caseLaw.update({ where: { id }, data: { textReadAt: null, needsOcr: false, pdfError: null } });
    await this.library.readText(id);
    const r = await this.prisma.caseLaw.findUniqueOrThrow({ where: { id }, select: { textChars: true, pdfPages: true, needsOcr: true, pdfError: true, textSections: true, issues: true } });
    return { ...r, pdfJs: this.library.pdfJsAvailable() };
  }

  /** Puts every order whose text could not be read back in the queue. Administrator only. */
  @Post('library/reread-failed')
  async rereadFailed(@CurrentUser() user: AppUser) {
    const m = await this.member(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator does this." });
    return { queued: await this.library.resetFailedTexts() };
  }

  /** Confirms or corrects an order's points of law. */
  @Post(':id/issues')
  async setIssues(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.member(user);
    const b = parse(Issues, body);
    const r = await this.prisma.caseLaw.updateMany({ where: { id }, data: { issues: b.issues, issuesVerified: b.verified, issuesVerifiedById: b.verified ? user.id : null, issuesVerifiedAt: b.verified ? new Date() : null } });
    if (r.count !== 1) throw new NotFoundException('No such order in the library.');
    await this.prisma.withCases([], (tx) => writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: b.verified ? 'CASELAW_ISSUES_VERIFIED' : 'CASELAW_ISSUES_EDITED', entityType: 'CaseLaw', entityId: id, details: { issues: b.issues } }));
    return { ok: true };
  }
}

const FORUM_WEIGHT: Record<string, number> = { 'supreme-court': 4, nclat: 3, 'high-courts': 2, nclt: 1 };

/** Orders in the library on each point of law: confirmed tags first, then higher forum, then latest. */
export async function relevantOrders(prisma: PrismaService, issues: string[]) {
    const groups = [] as { key: string; label: string; sections: string[]; orders: unknown[]; total: number }[];
    for (const key of issues) {
      const where = { issues: { has: key } };
      const [total, rows] = await Promise.all([
        prisma.caseLaw.count({ where }),
        prisma.caseLaw.findMany({ where, orderBy: [{ issuesVerified: 'desc' }, { orderDate: 'desc' }], take: 60, select: { id: true, forum: true, orderDate: true, subject: true, caseNo: true, remarks: true, issuesVerified: true, headnote: true, starred: true, textSections: true } }),
      ]);
      const ranked = rows
        .map((r) => ({ ...r, score: (r.issuesVerified ? 10 : 0) + (r.starred ? 5 : 0) + (FORUM_WEIGHT[r.forum] ?? 0) * 2 + (r.orderDate.getTime() / 3.15e10 - 50) / 10 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map(({ score: _s, ...r }) => ({ ...r, orderDate: iso(r.orderDate), forumLabel: FORUM_LABEL[r.forum as Forum] ?? r.forum }));
      const issue = ISSUES.find((i) => i.key === key);
      groups.push({ key, label: issueLabel(key), sections: issue?.sections ?? [], orders: ranked, total });
    }
  return groups;
}

/**
 * Case law for one case: the points of law the team marks as live on the case, and the orders in
 * the library that deal with them (verified tags first, then higher forum, then most recent). For
 * the appointed professional's team only; never shown to creditors or other parties.
 */
@Controller('cases/:caseId/caselaw')
@UseGuards(AuthGuard)
export class CaseCaseLawController {
  constructor(private readonly prisma: PrismaService) {}

  private team(actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    if (!(actor.isAppointed || actor.capacity === 'COORDINATOR')) throw new ForbiddenException({ code: 'TEAM_ONLY', message: 'Case law for a case is for the professional and the case team.' });
  }

  @Get()
  async relevant(@CurrentActor() actor: CaseActor) {
    this.team(actor);
    const c = await this.prisma.withCase(actor.caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { issues: true } }));
    const groups = await relevantOrders(this.prisma, c.issues);
    return { issues: c.issues, groups, all: ISSUES.map((i) => ({ key: i.key, label: i.label, stage: i.stage })), note: 'Orders are matched on points of law. Unverified tags were suggested from the order\'s words; read the order before relying on it.' };
  }

  /**
   * Case law for the person's own role on the case (any participant: orders are public records):
   * the sections that role usually turns on, each with the number of orders mainly about it, and the
   * most recent orders for the section asked for (higher forums first).
   */
  @Get('for-me')
  async forMe(@CurrentActor() actor: CaseActor, @Query('section') section?: string, @Query('forum') forum?: string, @Query('page') pageRaw?: string) {
    requireCap(actor, 'CASE_VIEW');
    let cap: string = actor.capacity;
    if (cap === 'COUNSEL' && actor.representedPartyId) {
      const p = await this.prisma.withCase(actor.caseId, (tx) => tx.party.findFirst({ where: { id: actor.representedPartyId!, caseId: actor.caseId }, select: { kind: true } }));
      if (p?.kind === 'SUSPENDED_DIRECTOR') cap = 'SUSPENDED_DIRECTOR';
      if (p?.kind === 'RESOLUTION_APPLICANT') cap = 'RESOLUTION_APPLICANT';
    }
    const list = STAKEHOLDER_SECTIONS[cap] ?? STAKEHOLDER_SECTIONS.COUNSEL;
    const keyWhere = (s: string): Prisma.CaseLawWhereInput => ({ OR: [{ keySections: { has: s } }, { AND: [{ textReadAt: null }, { sections: { has: s } }] }] });
    const counts = await Promise.all(list.map((s) => this.prisma.caseLaw.count({ where: keyWhere(s) })));
    const sec = section && /^\d{1,3}[A-P]?$/.test(section) ? section : list[0];
    const page = Math.max(1, Number(pageRaw ?? 1) || 1);
    const where: Prisma.CaseLawWhereInput = { AND: [keyWhere(sec), ...(forum && (FORUMS as readonly string[]).includes(forum) ? [{ forum }] : [])] };
    const RANK: Record<string, number> = { 'supreme-court': 0, 'high-courts': 1, nclat: 2, nclt: 3 };
    const [total, rows] = await Promise.all([
      this.prisma.caseLaw.count({ where }),
      this.prisma.caseLaw.findMany({ where, orderBy: [{ orderDate: 'desc' }], skip: (page - 1) * 30, take: 30, select: { id: true, forum: true, orderDate: true, subject: true, caseNo: true, remarks: true, keySections: true, sections: true, pdfUrl: true, headnote: true, issuesVerified: true } }),
    ]);
    return {
      sections: list.map((s, i) => ({ section: s, title: sectionTitle(s), orders: counts[i] })),
      section: sec, sectionTitle: sectionTitle(sec), total, page, pageSize: 30,
      orders: rows.map((r) => ({ id: r.id, forum: r.forum, forumLabel: FORUM_LABEL[r.forum as keyof typeof FORUM_LABEL] ?? r.forum, orderDate: r.orderDate.toISOString().slice(0, 10), subject: r.subject, caseNo: r.caseNo, remarks: r.remarks, headnote: r.headnote, hasPdf: Boolean(r.pdfUrl), rank: RANK[r.forum] ?? 9, keySections: (r.keySections.length ? r.keySections : r.sections).map((k) => ({ section: k, title: sectionTitle(k) })) })),
      note: 'Orders mainly about the section (found from the order\'s title and how often it discusses the section). Read the order before relying on it.',
    };
  }

  @Post('issues')
  async setIssues(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    this.team(actor);
    const b = parse(CaseIssues, body);
    await this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.insolvencyCase.update({ where: { id: actor.caseId }, data: { issues: b.issues } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CASE_ISSUES_SET', entityType: 'InsolvencyCase', entityId: actor.caseId, details: { issues: b.issues } });
    });
    return { ok: true, issues: b.issues };
  }
}
