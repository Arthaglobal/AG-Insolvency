// Law library (register AGI-045): the Code, rules, regulations, notifications and circulars from
// IBBI's Legal Framework pages. Every request goes through the API's polite IBBI queue (one at a
// time, IBBI_MIN_INTERVAL_SECONDS apart, default 5 s; ibbi.gov.in only; IBBI_FETCH=off stops it).
//
//   pnpm law:texts                              dry run: reads the listing pages only and writes the list
//                                               of what would be downloaded (no PDFs, no database writes)
//   pnpm law:texts -- --out ../../docs/law-library/dry-run.md   where to write that list
//   pnpm law:texts -- --run                     downloads the English PDFs not yet held into the library
//                                               (CASELAW_LIBRARY_DIR/vault/law/...); needs the law_* tables
//   pnpm law:texts -- --run --pilot             only what the Section 9 pilot needs (the Code, AAA Rules,
//                                               notifications under ss. 3, 4, 5, 8, 9, 10A, 65)
//   pnpm law:texts -- --run --sections act,rules --limit 10
//   pnpm law:texts -- --run --recheck           downloads held files again to see whether IBBI changed them
//   pnpm law:texts -- --amend ibc-2016             applies the 2026 Amendment Act (src/law/amendments) as draft periods.
//   pnpm law:texts -- --provisions --all ibc-2016   reads every provision of one instrument.
//   pnpm law:texts -- --resplit ibc-2016 [--refs 238A,239] [--write]
//                                               reads the held periods' words again from their own PDFs and
//                                               lists those that differ; --write puts them right (unconfirmed only)
//   pnpm law:texts -- --provisions              reads the pilot provisions (ibc-2016, aaa-rules-2016) from
//                                               the PDFs held, one text per period, UNCONFIRMED
import { PrismaClient } from '@prisma/client';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { LocalStorage } from '../src/documents/storage';
import { IbbiService } from '../src/ibbi/ibbi';
import { LawLibrary, Planned } from '../src/law/law-library';
import { IBC_AMENDMENT_ACT_2026 } from '../src/law/amendments/ibc-amendment-act-2026';
import { LAW_SECTIONS, LawSection, PILOT_PROVISIONS } from '../src/law/law-rules';
import type { PrismaService } from '../src/prisma/prisma.service';

const has = (flag: string) => process.argv.includes(`--${flag}`);
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const stamp = () => new Date().toLocaleTimeString('en-IN');

function listing(planned: Planned[], warnings: string[], pagesRead: number): string {
  const lines: string[] = [];
  const count = (f: (p: Planned) => boolean) => planned.filter(f).length;
  lines.push(`# Law library: dry run, ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, '');
  lines.push(`Read ${pagesRead} listing pages on ibbi.gov.in (no PDFs). ${planned.length} entries: ${count((p) => p.action === 'DOWNLOAD')} would be downloaded (English), ${count((p) => p.action === 'HELD')} already held, ${count((p) => p.action === 'SKIP_HINDI')} Hindi copies not taken, ${count((p) => p.action === 'GAVE_UP')} given up after failures.`, '');
  lines.push(`Section 9 pilot first: ${count((p) => p.pilot && p.action === 'DOWNLOAD')} entries (marked ★).`, '');
  lines.push('| Section | English | of which pilot | Hindi | Kinds |', '| --- | --- | --- | --- | --- |');
  for (const s of LAW_SECTIONS) {
    const rows = planned.filter((p) => p.section === s);
    const kinds = new Map<string, number>();
    rows.filter((p) => p.language === 'en').forEach((p) => kinds.set(p.docKind, (kinds.get(p.docKind) ?? 0) + 1));
    lines.push(`| ${s} | ${count((p) => p.section === s && p.language === 'en')} | ${count((p) => p.section === s && p.language === 'en' && p.pilot)} | ${count((p) => p.section === s && p.language === 'hi')} | ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')} |`);
  }
  const instruments = new Map<string, number>();
  planned.filter((p) => p.language === 'en' && p.instrumentKey).forEach((p) => instruments.set(p.instrumentKey!, (instruments.get(p.instrumentKey!) ?? 0) + 1));
  lines.push('', '## Instruments found', '', '| Key | Entries |', '| --- | --- |', ...[...instruments].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`));
  for (const s of LAW_SECTIONS) {
    const rows = planned.filter((p) => p.section === s && p.language === 'en');
    if (!rows.length) continue;
    lines.push('', `## ${s} (${rows.length})`, '', '| | Date | Title | Kind | Instrument | Up to | Sections | Size | Action |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const p of rows) lines.push(`| ${p.pilot ? '★' : ''} | ${p.listedOn} | [${p.title.replace(/\|/g, '/')}](${p.url}) | ${p.docKind} | ${p.instrumentKey ?? ''} | ${p.asAmendedUpto ?? ''} | ${p.provisionRefs.join(', ')} | ${p.sizeText ?? ''} | ${p.action} |`);
  }
  if (warnings.length) lines.push('', '## Warnings', '', ...warnings.map((w) => `- ${w}`));
  return lines.join('\n') + '\n';
}

async function tablesExist(prisma: PrismaClient): Promise<boolean> {
  const r = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('public.law_documents')::text AS t`;
  return !!r[0]?.t;
}

async function main() {
  try { process.loadEnvFile('.env'); } catch { /* optional */ }
  const run = has('run'); const provisions = has('provisions');
  const root = process.env.CASELAW_LIBRARY_DIR ?? join(homedir(), 'Documents', 'AG Insolvency Library');
  let prisma: PrismaClient | null = new PrismaClient();
  try {
    if (!(await tablesExist(prisma))) {
      if (run || provisions) throw new Error('The law_* tables are not in the database yet: apply the migration 20261214120000_law_library first (pnpm db:migrate, with the owner\'s go-ahead).');
      console.log('The law_* tables are not in the database yet: everything is listed as new.');
      await prisma.$disconnect(); prisma = null;
    }
  } catch (e) {
    if (run || provisions) throw e;
    console.log(`No database (${e instanceof Error ? e.message.split('\n')[0] : e}): everything is listed as new.`);
    prisma = null;
  }
  // The polite queue of the API's IbbiService. The database is not used for these requests.
  const ibbi = new IbbiService(null as unknown as PrismaService);
  const lib = new LawLibrary(prisma, ibbi, run || provisions ? new LocalStorage(root) : null);

  // --amend ibc-2016: apply the amending Acts written down in src/law/amendments (2026 Act).
  if (has('amend')) {
    const key = arg('amend') ?? 'ibc-2016';
    const r = await new LawLibrary(prisma, ibbi, new LocalStorage(root)).applyAmendingAct(key, IBC_AMENDMENT_ACT_2026, (l) => console.log(`${stamp()} ${l}`));
    console.log(`Applied: ${r.applied.join(', ') || 'none'}. Noted (not yet in force): ${r.noted.join(', ') || 'none'}. Refused: ${r.refused.join('; ') || 'none'}.`);
    await prisma?.$disconnect();
    return;
  }

  if (has('resplit')) {
    const key = arg('resplit') ?? 'ibc-2016';
    const refs = arg('refs')?.split(',') ?? 'ALL';
    const r = await new LawLibrary(prisma, ibbi, new LocalStorage(root)).resplitProvisions(key, refs, !has('write'), (l) => console.log(`${stamp()} ${l}`));
    console.log(`${has('write') ? 'Changed' : 'Would change'}: ${r.changed.length}. Not done: ${r.refused.join('; ') || 'none'}.`);
    await prisma?.$disconnect();
    return;
  }

  if (provisions) {
    // --all <key>: every provision of that instrument, not only the pilot ones.
    const allKey = arg('all');
    for (const key of allKey ? [allKey] : Object.keys(PILOT_PROVISIONS)) {
      const r = await lib.readProvisions(key, allKey ? 'ALL' : undefined, (l) => console.log(`${stamp()} ${l}`));
      console.log(`${key}: ${r.provisions} provisions, ${r.texts} texts recorded (UNCONFIRMED).${r.skipped.length ? ` Skipped: ${r.skipped.join('; ')}.` : ''}`);
      if (r.note) console.log(`  Note: ${r.note}`);
    }
    await prisma?.$disconnect();
    return;
  }

  const sections = (arg('sections')?.split(',') as LawSection[] | undefined)?.filter((s) => LAW_SECTIONS.includes(s)) ?? LAW_SECTIONS;
  console.log(`${stamp()} Reading IBBI's Legal Framework pages (${sections.join(', ')}), one request every ${process.env.IBBI_MIN_INTERVAL_SECONDS ?? 5} s...`);
  const s = await lib.survey(sections, (l) => console.log(`${stamp()} ${l}`));
  let planned = await lib.plan(s.entries);
  if (has('pilot')) planned = planned.filter((p) => p.pilot);

  if (!run) {
    const out = resolve(arg('out') ?? join(root, 'law-dry-run.md'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, listing(planned, s.warnings, s.pagesRead));
    console.log(`${stamp()} Dry run: ${planned.filter((p) => p.action === 'DOWNLOAD').length} files would be downloaded. List written to ${out}`);
    await prisma?.$disconnect();
    return;
  }
  // Pilot entries first, then by section order and newest first.
  planned.sort((a, b) => Number(b.pilot) - Number(a.pilot) || LAW_SECTIONS.indexOf(a.section) - LAW_SECTIONS.indexOf(b.section) || b.listedOn.localeCompare(a.listedOn));
  const limit = arg('limit') ? Number(arg('limit')) : undefined;
  const r = await lib.download(planned, { limit, recheck: has('recheck'), log: (l) => console.log(`${stamp()} ${l}`) });
  console.log(`${stamp()} Finished: ${r.downloaded} downloaded, ${r.changed} changed on IBBI, ${r.unchanged} unchanged, ${r.failed} failed.`);
  await prisma!.$disconnect();
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
