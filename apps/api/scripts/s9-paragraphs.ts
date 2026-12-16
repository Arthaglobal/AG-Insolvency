/**
 * Section 9 pilot, step 2: splits the Supreme Court Section 9 orders into paragraphs with page
 * numbers, and suggests each paragraph's role and issue points by rules.
 *
 *   pnpm s9:paragraphs                 dry run: reads the orders, writes nothing to the database;
 *                                      saves the result to ~/Documents/AG Insolvency/s9-pilot/paragraphs.json
 *   pnpm s9:paragraphs -- --write      also stores the paragraphs (needs migration 20261214200000_s9_paragraphs)
 *
 * Page numbers: from case_law_texts.page_starts when recorded; otherwise from the stored PDF read again
 * page by page (exact when it reproduces the stored text); otherwise from blank lines when there is one
 * per page; otherwise left empty and marked.
 */
import { PrismaClient } from '@prisma/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { S9_ISSUE_MAP_VERSION, suggestS9Issues } from '../src/caselaw/s9/issue-map';
import { pageStartsByAnchors, pageStartsFromBreaks, pageStartsFromPageTexts, SPLITTER_VERSION, splitParagraphs } from '../src/caselaw/s9/paragraphs';
import { suggestRole } from '../src/caselaw/s9/roles';

const WRITE = process.argv.includes('--write');
const LIB = process.env.CASELAW_LIBRARY_DIR ?? join(homedir(), 'Documents', 'AG Insolvency Library');
const OUT_DIR = join(homedir(), 'Documents', 'AG Insolvency', 's9-pilot');

type PageMethod = 'recorded' | 'pdf' | 'pdf-anchored' | 'breaks' | 'none';

async function pdfPageTexts(storageKey: string): Promise<string[] | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lib = require('pdfjs-dist/legacy/build/pdf.js');
    const body = readFileSync(resolve(LIB, 'vault', storageKey));
    const doc = await lib.getDocument({ data: new Uint8Array(body), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 }).promise;
    try {
      const parts: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const tc = await (await doc.getPage(i)).getTextContent();
        // Same joining as CaselawLibrary.readWithPdfJs, so the result can be compared with the stored body.
        parts.push(tc.items.map((it: { str?: string; hasEOL?: boolean }) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join(''));
      }
      return parts;
    } finally { await doc.destroy().catch(() => undefined); }
  } catch { return null; }
}

type Row = ReturnType<typeof splitParagraphs>[number] & { role: ReturnType<typeof suggestRole>; issues: ReturnType<typeof suggestS9Issues> };

/**
 * Stores one order's paragraphs without deleting anything: a paragraph the reviewer has touched is
 * left exactly as it is; an unreviewed one is refreshed; a rules suggestion is added once per version.
 */
async function store(prisma: PrismaClient, caseLawId: string, machineRead: boolean, pageMethod: string, rows: Row[]) {
  const version = `${SPLITTER_VERSION}/${S9_ISSUE_MAP_VERSION}`;
  await prisma.$transaction(async (tx) => {
    const existing = new Map((await tx.caseLawParagraph.findMany({ where: { caseLawId } })).map((p) => [p.seq, p]));
    for (const r of rows) {
      const old = existing.get(r.seq);
      if (old && old.reviewStatus !== 'SUGGESTED') continue;
      const data = { label: r.label, numbered: r.numbered, startOffset: r.start, endOffset: r.end, pageFrom: r.pageFrom, pageTo: r.pageTo, pageMethod, text: r.text, machineRead, splitterVersion: SPLITTER_VERSION };
      const para = old ? await tx.caseLawParagraph.update({ where: { id: old.id }, data }) : await tx.caseLawParagraph.create({ data: { caseLawId, seq: r.seq, ...data } });
      const has = await tx.caseLawParagraphSuggestion.findFirst({ where: { paragraphId: para.id, source: 'RULES', version } });
      if (!has) {
        await tx.caseLawParagraphSuggestion.create({ data: { paragraphId: para.id, source: 'RULES', role: r.role.role, confidence: r.role.confidence, reasons: r.role.reasons, issues: r.issues.map((i) => i.key), issueWords: r.issues.flatMap((i) => i.words.map((w) => `${i.key}: ${w}`)), version } });
      }
    }
    // Paragraphs a new split no longer has (unreviewed only) are marked, not deleted.
    for (const [seq, old] of existing) {
      if (seq >= rows.length && old.reviewStatus === 'SUGGESTED') await tx.caseLawParagraph.update({ where: { id: old.id }, data: { splitterVersion: 'superseded' } });
    }
  }, { timeout: 120_000 });
}

async function main() {
  const prisma = new PrismaClient();
  const orders: { id: string; order_date: Date; subject: string; pdf_pages: number | null; storage_key: string | null; ocr: boolean; body: string; page_starts: number[] }[] = await prisma.$queryRawUnsafe(`
    select c.id, c.order_date, c.subject, c.pdf_pages, c.storage_key, c.ocr_at is not null as ocr, t.body, t.page_starts
      from case_laws c join case_law_texts t on t.case_law_id = c.id
     where c.forum = 'supreme-court' and ('9' = any(c.sections) or '9' = any(c.key_sections))
     order by c.order_date, c.subject`);
  const out: unknown[] = [];
  const stats = { orders: 0, paragraphs: 0, numberedOrders: 0, pages: { recorded: 0, pdf: 0, 'pdf-anchored': 0, breaks: 0, none: 0 } as Record<PageMethod, number>, roles: {} as Record<string, number> };
  for (const o of orders) {
    let starts: number[] | null = o.page_starts?.length ? o.page_starts : null;
    let method: PageMethod = starts ? 'recorded' : 'none';
    if (!starts && o.storage_key) {
      const pages = await pdfPageTexts(o.storage_key);
      starts = pages ? pageStartsFromPageTexts(o.body, pages) : null;
      if (starts) method = 'pdf';
      else if (pages) { starts = pageStartsByAnchors(o.body, pages); if (starts) method = 'pdf-anchored'; }
    }
    if (!starts) { starts = pageStartsFromBreaks(o.body, o.pdf_pages); if (starts) method = 'breaks'; }
    const paras = splitParagraphs(o.body, starts);
    const n = paras.length;
    const rows = paras.map((p) => {
      const role = suggestRole(p.text, { label: p.label, position: n > 1 ? p.seq / (n - 1) : 0, fromEnd: n - 1 - p.seq }, o.body.slice(p.start, p.end));
      const issues = p.label === 'head' || p.label === 'tail' ? [] : suggestS9Issues(p.text);
      stats.roles[role.role] = (stats.roles[role.role] ?? 0) + 1;
      return { ...p, role, issues };
    });
    stats.orders++; stats.paragraphs += n; stats.pages[method]++;
    if (paras.some((p) => p.numbered)) stats.numberedOrders++;
    out.push({ id: o.id, storageKey: o.storage_key, orderDate: o.order_date.toISOString().slice(0, 10), subject: o.subject.trim(), machineRead: o.ocr, pageMethod: method, pdfPages: o.pdf_pages, paragraphs: rows });
    if (WRITE) await store(prisma, o.id, o.ocr, method, rows);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, 'paragraphs.json');
  writeFileSync(file, JSON.stringify({ made: new Date().toISOString(), splitter: SPLITTER_VERSION, issueMap: S9_ISSUE_MAP_VERSION, stats, orders: out }, null, 1));
  console.log(JSON.stringify(stats, null, 1));
  console.log(`${WRITE ? 'Stored in case_law_paragraphs; ' : 'Dry run (nothing stored); '}saved ${file}`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
