// Law library (register AGI-045): collects the Code, rules, regulations, notifications and circulars
// from IBBI's Legal Framework pages into the case-law library (vault/law/...), records each copy
// with its date, address and SHA-256, and reads the text of chosen provisions for each period.
// All requests go through IbbiService's polite queue (one at a time, 5 s apart, ibbi.gov.in only).
import { PrismaClient } from '@prisma/client';
import { DocumentStorage, sha256Hex } from '../documents/storage';
import { LIBRARY_PDF_MAX } from '../ibbi/ibbi';
import { AmendingAct, draftAmendment } from './law-amend';
import {
  Classified, classifyEntry, instrumentKeyFor, isPilot, KNOWN_INSTRUMENTS, LAW_PAGES, LAW_SECTIONS, LawSection, lawStorageKey, ListingEntry,
  parseLawListing, periodsFromConsolidations, planAction, PILOT_PROVISIONS, provisionSortKey, splitForms, splitProvisions, SplitProvision,
} from './law-rules';

export interface Fetcher {
  fetchPage(url: string): Promise<{ status: number; html: string }>;
  download(url: string, max?: number): Promise<{ body: Buffer; fetchedAt: Date }>;
}
export type Planned = ListingEntry & Classified & { action: ReturnType<typeof planAction>; pilot: boolean };
type Log = (line: string) => void;

const MAX_PAGES_PER_SECTION = 30;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** pdf.js 3.11 (legacy build), as the case-law library uses; text page by page. */
export async function pdfText(body: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const lib = require('pdfjs-dist/legacy/build/pdf.js') as { getDocument(src: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }>; destroy(): Promise<void> }> } };
  const doc = await lib.getDocument({ data: new Uint8Array(body), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 }).promise;
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      parts.push(tc.items.map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join(''));
    }
    return parts.join('\n\n');
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

/**
 * The body text of a Gazette Act, without the marginal notes (their own column at the left or right
 * edge) and the running page header: what the amending Act says, line by line, for quoting.
 */
export async function gazetteBodyText(body: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const lib = require('pdfjs-dist/legacy/build/pdf.js') as { getDocument(src: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getViewport(o: { scale: number }): { width: number; height: number }; getTextContent(): Promise<{ items: { str?: string; transform?: number[] }[] }> }>; destroy(): Promise<void> }> } };
  const doc = await lib.getDocument({ data: new Uint8Array(body), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 }).promise;
  try {
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const lines = new Map<number, { x: number; s: string }[]>();
      for (const it of (await page.getTextContent()).items) {
        const [, , , , x, y] = it.transform ?? [];
        if (!it.str || x === undefined || y === undefined) continue;
        if (x < width * 0.17 || x > width * 0.82 || y > height * 0.93) continue; // margin notes, header
        const key = Math.round(y / 3);
        lines.set(key, [...(lines.get(key) ?? []), { x, s: it.str }]);
      }
      for (const k of [...lines.keys()].sort((a, b) => b - a)) out.push(lines.get(k)!.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim());
    }
    return out.filter(Boolean).join('\n');
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

export class LawLibrary {
  constructor(private readonly prisma: PrismaClient | null, private readonly ibbi: Fetcher, private readonly storage: DocumentStorage | null) {}

  /** Reads every listing page of the chosen sections (page 1, then the pages it links to). */
  async survey(sections: LawSection[] = LAW_SECTIONS, log: Log = () => undefined): Promise<{ entries: (ListingEntry & Classified)[]; warnings: string[]; pagesRead: number }> {
    const entries: (ListingEntry & Classified)[] = [];
    const warnings: string[] = [];
    let pagesRead = 0;
    for (const section of sections) {
      const queue = [LAW_PAGES[section]];
      const done = new Set<string>();
      while (queue.length && done.size < MAX_PAGES_PER_SECTION) {
        const url = queue.shift()!;
        if (done.has(url)) continue;
        done.add(url);
        try {
          const page = await this.ibbi.fetchPage(url);
          pagesRead++;
          if (page.status !== 200) { warnings.push(`${url}: IBBI answered ${page.status}.`); continue; }
          const r = parseLawListing(page.html, url, section);
          warnings.push(...r.warnings.map((w) => `${url}: ${w}`));
          for (const e of r.entries) if (!entries.some((x) => x.url === e.url)) entries.push({ ...e, ...classifyEntry(e) });
          for (const p of r.pages) if (!done.has(p) && !queue.includes(p)) queue.push(p);
          log(`${section}: ${url.replace('https://ibbi.gov.in', '')} read, ${r.entries.length} entries`);
        } catch (e) {
          warnings.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (queue.length) warnings.push(`${section}: stopped after ${MAX_PAGES_PER_SECTION} pages; ${queue.length} more not read.`);
    }
    return { entries, warnings, pagesRead };
  }

  /** What a download run would do with each entry, from what the library already holds (no database: everything is new). */
  async plan(entries: (ListingEntry & Classified)[]): Promise<Planned[]> {
    const held = new Map<string, { sha256: string | null; attempts: number }>();
    if (this.prisma) {
      for (const d of await this.prisma.lawDocument.findMany({ select: { sourceUrl: true, sha256: true, attempts: true } })) held.set(d.sourceUrl, d);
    }
    return entries.map((e) => ({ ...e, action: planAction(e, held.get(e.url)), pilot: isPilot(e) }));
  }

  private async instrumentId(e: ListingEntry & Classified): Promise<string | null> {
    if (!e.instrumentKey || !this.prisma) return null;
    const known = KNOWN_INSTRUMENTS.find((k) => k.key === e.instrumentKey) ?? instrumentKeyFor(e.section, e.title)?.known ?? null;
    const kind = known?.kind ?? (e.section === 'rules' ? 'RULES' : e.section === 'regulations' ? 'REGULATIONS' : 'ACT');
    const shortTitle = known?.shortTitle ?? e.title.replace(/\s*\((?:amended\s+)?up\s*to[^)]*\)/i, '').replace(/\s*\((?:\w+\s+)?Amendment\)/i, '');
    const row = await this.prisma.lawInstrument.upsert({
      where: { key: e.instrumentKey },
      create: { key: e.instrumentKey, kind, title: shortTitle, shortTitle, authority: known?.authority ?? (kind === 'REGULATIONS' ? 'IBBI' : kind === 'RULES' ? 'MCA' : 'PARLIAMENT'), enactedOn: e.docKind === 'PRINCIPAL' ? day(e.listedOn) : null },
      update: e.docKind === 'PRINCIPAL' ? { enactedOn: day(e.listedOn) } : {},
    });
    return row.id;
  }

  /**
   * Downloads the planned entries (English PDFs not yet held; with recheck, held ones again to see
   * whether IBBI changed the file). A changed file is kept beside the earlier one.
   */
  async download(planned: Planned[], opts: { limit?: number; recheck?: boolean; log?: Log } = {}): Promise<{ downloaded: number; unchanged: number; changed: number; failed: number }> {
    if (!this.prisma || !this.storage) throw new Error('Downloading needs the database and the library folder.');
    const log = opts.log ?? (() => undefined);
    const todo = planned.filter((p) => p.action === 'DOWNLOAD' || (opts.recheck && p.action === 'HELD')).slice(0, opts.limit ?? Infinity);
    const out = { downloaded: 0, unchanged: 0, changed: 0, failed: 0 };
    const now = new Date();
    // Everything seen on IBBI today is marked seen, downloaded or not.
    await this.prisma.lawDocument.updateMany({ where: { sourceUrl: { in: planned.map((p) => p.url) } }, data: { lastSeenAt: now } });
    for (const p of todo) {
      const base = {
        section: p.section, listedOn: day(p.listedOn), title: p.title, docKind: p.docKind, instrumentId: await this.instrumentId(p),
        asAmendedUpto: p.asAmendedUpto ? day(p.asAmendedUpto) : null, provisionRefs: p.provisionRefs, language: p.language, sourcePage: LAW_PAGES[p.section],
      };
      const doc = await this.prisma.lawDocument.upsert({ where: { sourceUrl: p.url }, create: { ...base, sourceUrl: p.url }, update: { ...base, lastSeenAt: now } });
      try {
        const f = await this.ibbi.download(p.url, LIBRARY_PDF_MAX);
        const sha = sha256Hex(f.body);
        const prior = await this.prisma.lawFile.findUnique({ where: { documentId_sha256: { documentId: doc.id, sha256: sha } } });
        if (prior) {
          out.unchanged++;
          await this.prisma.lawDocument.update({ where: { id: doc.id }, data: { fetchedAt: f.fetchedAt, error: null } });
          continue;
        }
        const key = lawStorageKey(p.section, p.listedOn, p.title, sha);
        const q = `law-incoming/${sha}.pdf`;
        await this.storage.putQuarantine(q, f.body, 'application/pdf', sha);
        await this.storage.promote(q, key);
        const changed = !!doc.sha256 && doc.sha256 !== sha;
        await this.prisma.$transaction([
          this.prisma.lawFile.create({ data: { documentId: doc.id, sha256: sha, bytes: f.body.length, storageKey: key, fetchedAt: f.fetchedAt } }),
          this.prisma.lawDocument.update({ where: { id: doc.id }, data: { sha256: sha, storageKey: key, bytes: f.body.length, fetchedAt: f.fetchedAt, error: null, attempts: { increment: 1 }, ...(changed ? { changedAt: f.fetchedAt } : {}) } }),
        ]);
        if (changed) { out.changed++; log(`CHANGED on IBBI: ${p.title} (${p.url})`); } else out.downloaded++;
        log(`${p.section} ${p.listedOn} ${p.title.slice(0, 90)}: ${Math.round(f.body.length / 1024)} KB`);
      } catch (e) {
        out.failed++;
        const msg = e instanceof Error ? e.message : String(e);
        await this.prisma.lawDocument.update({ where: { id: doc.id }, data: { attempts: { increment: 1 }, error: msg.slice(0, 500) } });
        log(`FAILED ${p.title.slice(0, 90)}: ${msg}`);
      }
    }
    return out;
  }

  /**
   * Reads the words of the chosen provisions from every consolidated version of an instrument held
   * in the library (and the principal text as first enacted), and records one text per period,
   * UNCONFIRMED. A provision that already has texts is left alone (a person may have checked them).
   */
  async readProvisions(instrumentKey: string, refs: string[] | 'ALL' = PILOT_PROVISIONS[instrumentKey] ?? 'ALL', log: Log = () => undefined): Promise<{ provisions: number; texts: number; skipped: string[]; note: string | null }> {
    if (!this.prisma || !this.storage) throw new Error('Reading provisions needs the database and the library folder.');
    const inst = await this.prisma.lawInstrument.findUnique({ where: { key: instrumentKey } });
    if (!inst) throw new Error(`No ${instrumentKey} in the law library yet: download it first.`);
    const docs = await this.prisma.lawDocument.findMany({ where: { instrumentId: inst.id, storageKey: { not: null }, language: 'en' }, orderBy: { listedOn: 'asc' } });
    const versions = docs.filter((d) => d.docKind === 'CONSOLIDATED' || d.docKind === 'PRINCIPAL').map((d) => ({ doc: d, upto: iso(d.asAmendedUpto ?? d.listedOn) }));
    if (!versions.length) throw new Error(`No principal or consolidated version of ${instrumentKey} is held.`);
    const read: { v: (typeof versions)[number]; parts: SplitProvision[] }[] = [];
    for (const v of versions) {
      const text = await pdfText(await this.storage.readVault(v.doc.storageKey!));
      const parts = [...splitProvisions(text), ...splitForms(text)];
      read.push({ v, parts });
      log(`${v.upto} ${v.doc.title.slice(0, 80)}: ${parts.length} provisions read`);
    }
    // A version whose layout could not be read (the 2016 Gazette prints headings in the margin)
    // yields far fewer provisions than the others: it is left out rather than read wrongly.
    const most = Math.max(...read.map((r) => r.parts.length));
    const unread = read.filter((r) => r.parts.length < most / 2);
    const usable = read.filter((r) => r.parts.length >= most / 2);
    for (const r of unread) log(`Left out ${r.v.doc.title} (${r.v.upto}): only ${r.parts.length} provisions could be read from its layout.`);
    versions.splice(0, versions.length, ...usable.map((r) => r.v));
    const split = new Map(usable.map((r) => [r.v.upto, new Map(r.parts.map((p) => [p.ref, p]))]));
    const latest = versions[versions.length - 1].upto;
    const later = docs.filter((d) => ['AMENDMENT', 'ORDINANCE'].includes(d.docKind) && iso(d.listedOn) > latest);
    const note = later.length ? `IBBI's latest consolidation of this instrument is up to ${latest}. Later amendments are not reflected here: ${later.map((d) => `${d.title} (${iso(d.listedOn)})`).join('; ')}. Check them before relying on this text.` : null;
    const wanted = refs === 'ALL' ? [...new Set([...split.values()].flatMap((m) => [...m.keys()]))] : refs;
    const out = { provisions: 0, texts: 0, skipped: unread.map((r) => `version ${r.v.upto} (layout not readable)`), note };
    const earliest = versions[0].upto;
    for (const ref of wanted) {
      const periods = periodsFromConsolidations(versions.map((v) => ({ upto: v.upto, provision: split.get(v.upto)?.get(ref) ?? null })));
      if (!periods.length) { out.skipped.push(`${ref} (not found in any version)`); continue; }
      const isForm = ref.startsWith('Form ');
      const kind = isForm ? 'FORM' : inst.kind === 'ACT' ? 'SECTION' : inst.kind === 'RULES' ? 'RULE' : 'REGULATION';
      const prov = await this.prisma.lawProvision.upsert({
        where: { instrumentId_ref: { instrumentId: inst.id, ref } },
        create: { instrumentId: inst.id, ref, kind, heading: periods[periods.length - 1].heading, sortKey: isForm ? 1_000_000 + provisionSortKey(ref.slice(5)) : provisionSortKey(ref) },
        update: {},
      });
      if (await this.prisma.lawProvisionText.count({ where: { provisionId: prov.id } })) { out.skipped.push(`${ref} (texts already recorded)`); continue; }
      out.provisions++;
      for (const p of periods) {
        const src = versions.find((v) => v.upto === p.sourceUpto)!.doc;
        await this.prisma.lawProvisionText.create({
          data: {
            provisionId: prov.id, inForceFrom: day(p.from), inForceTo: p.to ? day(p.to) : null, heading: p.heading, body: p.body,
            basis: src.docKind === 'PRINCIPAL' ? 'ORIGINAL' : 'CONSOLIDATION', sourceDocumentId: src.id, sourceSha256: src.sha256,
            note: [
              p.footnotes.length ? `Amendment footnotes in this version: ${p.footnotes.join(' | ')}` : null,
              p.from === earliest && unread.length ? `Earliest version read is ${earliest}; the text before it is not recorded here.` : null,
              p.to === null ? note : null,
            ].filter(Boolean).join('\n') || null,
          },
        });
        out.texts++;
      }
    }
    return out;
  }

  /**
   * Reads again, from its own source PDF, the words of each period of a provision that were read
   * from a consolidation, and puts right those that the splitter got wrong before (for example
   * s.238A, which held s.239 until the splitter learned that "2 39." is 239). Confirmed periods and
   * periods written from an amending Act are left alone. With `dryRun`, nothing is written.
   */
  async resplitProvisions(instrumentKey: string, refs: string[] | 'ALL', dryRun: boolean, log: Log = () => undefined): Promise<{ changed: string[]; refused: string[] }> {
    if (!this.prisma || !this.storage) throw new Error('Re-reading provisions needs the database and the library folder.');
    const inst = await this.prisma.lawInstrument.findUniqueOrThrow({ where: { key: instrumentKey } });
    const provs = await this.prisma.lawProvision.findMany({ where: { instrumentId: inst.id, kind: { not: 'FORM' }, ...(refs === 'ALL' ? {} : { ref: { in: refs } }) }, include: { texts: true }, orderBy: { sortKey: 'asc' } });
    const cache = new Map<string, Map<string, SplitProvision>>();
    const splitOf = async (docId: string) => {
      if (!cache.has(docId)) {
        const doc = await this.prisma!.lawDocument.findUniqueOrThrow({ where: { id: docId } });
        cache.set(docId, new Map(splitProvisions(await pdfText(await this.storage!.readVault(doc.storageKey!))).map((p) => [p.ref, p])));
      }
      return cache.get(docId)!;
    };
    const out = { changed: [] as string[], refused: [] as string[] };
    for (const prov of provs) {
      for (const t of prov.texts) {
        if (!['CONSOLIDATION', 'ORIGINAL'].includes(t.basis) || !t.sourceDocumentId) continue;
        const fresh = (await splitOf(t.sourceDocumentId)).get(prov.ref);
        const label = `${prov.ref} from ${iso(t.inForceFrom)}`;
        if (!fresh) { out.refused.push(`${label}: no longer found in its source`); continue; }
        if (fresh.body === t.body) continue;
        if (t.status === 'CONFIRMED') { out.refused.push(`${label}: confirmed, left alone`); continue; }
        out.changed.push(`${label}: ${t.body.length} → ${fresh.body.length} characters`);
        log(`${label}: ${t.body.length} → ${fresh.body.length} characters`);
        if (dryRun) continue;
        const foot = fresh.footnotes?.length ? `Amendment footnotes in this version: ${fresh.footnotes.join(' | ')}` : null;
        const kept = (t.note ?? '').split('\n').filter((l) => l && !l.startsWith('Amendment footnotes in this version:'));
        await this.prisma.lawProvisionText.update({
          where: { id: t.id },
          data: { body: fresh.body, note: [foot, ...kept, `Words read again from the same PDF on 15.12.2026 after a fix to how sections are split.`].filter(Boolean).join('\n') },
        });
      }
    }
    return out;
  }

  /**
   * Applies an amending Act (written down as editing steps) to the provisions of an instrument: for
   * each provision in force, the open period is closed on the commencement date and a new period
   * starts with the amended words, UNCONFIRMED and linked to the amending Act. A provision is left
   * alone, and reported, when any step cannot be placed, when a new word is not in the Act, when
   * its open period is confirmed, or when a period from that date already exists. Provisions not
   * yet in force get a note on their open period instead.
   */
  async applyAmendingAct(instrumentKey: string, act: AmendingAct, log: Log = () => undefined): Promise<{ applied: string[]; noted: string[]; refused: string[] }> {
    if (!this.prisma || !this.storage) throw new Error('Applying an amending Act needs the database and the library folder.');
    const inst = await this.prisma.lawInstrument.findUniqueOrThrow({ where: { key: instrumentKey } });
    const doc = await this.prisma.lawDocument.findFirst({ where: { title: act.title, language: 'en', storageKey: { not: null } } });
    if (!doc) throw new Error(`${act.title} is not held in the law library.`);
    // The Act's body text without its marginal notes and page headers, so that quotes run cleanly.
    const actText = await gazetteBodyText(await this.storage.readVault(doc.storageKey!));
    const out = { applied: [] as string[], noted: [] as string[], refused: [] as string[] };
    for (const p of act.provisions) {
      const prov = await this.prisma.lawProvision.findUnique({ where: { instrumentId_ref: { instrumentId: inst.id, ref: p.ref } } });
      const open = prov ? await this.prisma.lawProvisionText.findFirst({ where: { provisionId: prov.id, inForceTo: null } }) : null;
      const refuse = (why: string) => { out.refused.push(`${p.ref}: ${why}`); log(`s.${p.ref} not changed: ${why}`); };
      const how = `${act.title} (${p.actSections})`;
      if (prov && p.inForceFrom && await this.prisma.lawProvisionText.count({ where: { provisionId: prov.id, inForceFrom: day(p.inForceFrom) } })) { refuse(`a period from ${p.inForceFrom} already exists (applied before)`); continue; }
      const d = draftAmendment(p, open?.body ?? null, actText, how, act.commencement);
      if (d.action === 'refuse') { refuse(d.why); continue; }
      if (d.action === 'note') {
        if (!open!.note?.includes(d.line)) await this.prisma.lawProvisionText.update({ where: { id: open!.id }, data: { note: [open!.note, d.line].filter(Boolean).join('\n') } });
        out.noted.push(p.ref); log(`s.${p.ref}: noted as amended but not yet in force`);
        continue;
      }
      const from = day(p.inForceFrom!);
      const note = [
        `Draft: ${p.kind === 'insert' ? 'inserted by' : 'the text before, with'} ${how}${p.kind === 'insert' ? '' : ' applied'}, by the law library's code from steps drafted by Claude (claude-opus-5-5) on ${p.drafted ?? '14.12.2026'}; in force from ${act.commencement}. Check every change against the Act.`,
        `Changes: ${d.changes}`,
      ].join('\n');
      const heading = p.heading ?? open?.heading ?? prov?.heading ?? null;
      if (!prov || !open) {
        // A section the Act inserts: the provision itself is new.
        await this.prisma.$transaction(async (tx) => {
          const np = await tx.lawProvision.create({ data: { instrumentId: inst.id, ref: p.ref, kind: 'SECTION', heading, sortKey: provisionSortKey(p.ref) } });
          await tx.lawProvisionText.create({ data: { provisionId: np.id, inForceFrom: from, inForceTo: null, heading, body: d.body, basis: 'AMENDMENT', sourceDocumentId: doc.id, sourceSha256: doc.sha256, amendingDocumentId: doc.id, note } });
        });
        out.applied.push(p.ref); log(`s.${p.ref}: inserted, in force from ${p.inForceFrom}`);
        continue;
      }
      if (await this.prisma.lawProvisionText.count({ where: { provisionId: prov.id, inForceFrom: from } })) { refuse(`a period from ${p.inForceFrom} already exists`); continue; }
      if (open.status === 'CONFIRMED') { refuse('its open period is confirmed; reopen it first'); continue; }
      if (open.inForceFrom >= from) { refuse(`its open period starts on or after ${p.inForceFrom}`); continue; }
      const sub = p.kind === 'substitute' || p.kind === 'omit';
      await this.prisma.$transaction([
        this.prisma.lawProvisionText.update({ where: { id: open.id }, data: { inForceTo: from } }),
        this.prisma.lawProvisionText.create({
          data: {
            provisionId: prov.id, inForceFrom: from, inForceTo: null, heading, body: d.body, omitted: d.omitted,
            basis: 'AMENDMENT', sourceDocumentId: sub ? doc.id : open.sourceDocumentId, sourceSha256: sub ? doc.sha256 : open.sourceSha256, amendingDocumentId: doc.id, note,
          },
        }),
        ...(p.heading ? [this.prisma.lawProvision.update({ where: { id: prov.id }, data: { heading: p.heading } })] : []),
      ]);
      out.applied.push(p.ref); log(`s.${p.ref}: new period from ${p.inForceFrom} (${d.changes.split(' | ').length} changes)`);
    }
    return out;
  }
}
