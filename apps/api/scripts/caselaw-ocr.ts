// OCR for the case-law library's scanned orders (register AGI-043). Reads every order flagged
// needs_ocr that OCR has not yet tried, newest first, with Tesseract (tesseract.js) on this computer. Resumable: stop it
// at any time (Ctrl+C) and run it again; finished orders are not repeated.
//   pnpm caselaw:ocr                 all of them, 2 at a time
//   pnpm caselaw:ocr -- --limit 20   a sample
//   pnpm caselaw:ocr -- --workers 3
// Needs CASELAW_LIBRARY_DIR. It does not contact IBBI or anything else on the internet.
import { PrismaClient } from '@prisma/client';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LocalStorage } from '../src/documents/storage';
import { ocrOrder } from '../src/caselaw/ocr-run';
import { createOcrEngine } from '../src/caselaw/ocr';

const arg = (name: string, d: number) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : d; };

async function main() {
  try { process.loadEnvFile('.env'); } catch { /* optional */ }
  const root = process.env.CASELAW_LIBRARY_DIR ?? join(homedir(), 'Documents', 'AG Insolvency Library');
  const storage = new LocalStorage(root);
  const limit = arg('limit', Infinity); const workers = Math.max(1, Math.min(4, arg('workers', 2)));
  const prisma = new PrismaClient();
  let stop = false; process.on('SIGINT', () => { stop = true; console.log('Stopping after the orders in hand...'); });
  const todo = await prisma.caseLaw.findMany({ where: { needsOcr: true, ocrAt: null, storageKey: { not: null } }, select: { id: true }, orderBy: [{ orderDate: 'desc' }, { id: 'asc' }], take: Number.isFinite(limit) ? limit : undefined });
  console.log(`${new Date().toLocaleString('en-IN')}: ${todo.length} scanned orders to read, ${workers} at a time.`);
  let next = 0, done = 0, ok = 0, pages = 0; const t0 = Date.now();
  const worker = async () => {
    const engine = await createOcrEngine();
    try {
    while (!stop && next < todo.length) {
      const { id } = todo[next++];
      try {
        const r = await ocrOrder(prisma, (k) => storage.readVault(k), id, engine);
        done++; pages += r.pages; if (r.ok) ok++;
        if (!r.ok) console.log(`  ${id}: ${r.error}`);
      } catch (e) {
        done++; console.log(`  ${id}: ${e instanceof Error ? e.message : e}`);
      }
      if (done % 25 === 0 || done === todo.length) {
        const mins = (Date.now() - t0) / 60000;
        console.log(`${new Date().toLocaleTimeString('en-IN')}: ${done}/${todo.length} orders, ${ok} read, ${pages} pages, ${(pages / mins).toFixed(1)} pages a minute`);
      }
    }
    } finally { await engine.close(); }
  };
  await Promise.all(Array.from({ length: workers }, worker));
  console.log(`Finished: ${done} orders tried, ${ok} read, ${pages} pages, in ${((Date.now() - t0) / 60000).toFixed(0)} minutes.`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
