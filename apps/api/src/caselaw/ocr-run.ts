/**
 * Runs OCR over the case-law library's scanned orders (register AGI-043, plan li-l1-text). Used by
 * scripts/caselaw-ocr.ts. For each order flagged needs_ocr and not yet tried: read the page pictures
 * with Tesseract (tesseract.js), store the text page by page (case_law_texts.page_starts), mark it machine-read
 * (case_laws.ocr_at), then find the sections and suggested points of law exactly as for text read
 * from a PDF. The PDF is never changed. Confirmed points of law are never changed.
 */
import { PrismaClient } from '@prisma/client';
import { suggestIssues } from './issues';
import { OcrEngine, ocrPdf } from './ocr';
import { joinPages, keySections, looksScanned, sectionsInText } from './text-rules';

export interface OcrResult { id: string; pages: number; chars: number; ok: boolean; error?: string }

export async function ocrOrder(prisma: PrismaClient, readVault: (key: string) => Promise<Buffer>, id: string, engine: OcrEngine): Promise<OcrResult> {
  const r = await prisma.caseLaw.findUnique({ where: { id }, select: { id: true, storageKey: true, subject: true, sections: true, issuesVerified: true } });
  if (!r?.storageKey) return { id, pages: 0, chars: 0, ok: false, error: 'no PDF kept' };
  let pages: string[]; let pictures: number;
  try {
    ({ pages, pictures } = await ocrPdf(await readVault(r.storageKey), engine));
  } catch (e) {
    const error = `ocr: ${e instanceof Error ? e.message.slice(0, 200) : 'failed'}`;
    await prisma.caseLaw.update({ where: { id }, data: { ocrAt: new Date(), ocrError: error } });
    return { id, pages: 0, chars: 0, ok: false, error };
  }
  if (!pictures) {
    // Text drawn as shapes (no page pictures): needs the pages rendered first; left flagged.
    const error = 'ocr: no page pictures (the text is drawn as shapes)';
    await prisma.caseLaw.update({ where: { id }, data: { ocrAt: new Date(), ocrError: error } });
    return { id, pages: pages.length, chars: 0, ok: false, error };
  }
  const { text, pageStarts } = joinPages(pages);
  const tooLittle = looksScanned(text.length, pages.length);
  await prisma.$transaction([
    prisma.caseLawText.upsert({ where: { caseLawId: id }, update: { body: text, pageStarts }, create: { caseLawId: id, body: text, pageStarts } }),
    prisma.caseLaw.update({
      where: { id },
      data: {
        ocrAt: new Date(), ocrError: tooLittle ? 'ocr: very little text found' : null, needsOcr: tooLittle,
        textChars: text.length, pdfPages: pages.length,
        textSections: sectionsInText(text), keySections: keySections(text, r.sections),
        ...(r.issuesVerified ? {} : { issues: suggestIssues(`${r.subject}\n${text}`) }),
      },
    }),
  ]);
  return { id, pages: pages.length, chars: text.length, ok: !tooLittle };
}
