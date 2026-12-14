/**
 * OCR for scanned court orders (register AGI-043). A scanned order is a PDF whose pages are photographs
 * of paper, so it carries no text. Each page's picture is taken out of the PDF with pdf.js (no canvas
 * needed: scans are stored as one image per page), turned upright, made into a plain greyscale picture
 * (PGM) and read by Tesseract (the tesseract.js package: the Tesseract engine compiled to WebAssembly,
 * with the English data from @tesseract.js-data/eng, so nothing is downloaded at run time and nothing
 * leaves the computer). The PDF is never changed.
 */
import { dirname, join } from 'node:path';
import { createWorker, Worker } from 'tesseract.js';

/** A page picture as 8-bit greyscale, one byte per pixel (0 black, 255 white). */
export interface GreyImage { width: number; height: number; grey: Uint8Array }

// pdf.js image kinds (src/shared/util.js ImageKind) and the operators that paint pictures.
const GRAYSCALE_1BPP = 1, RGB_24BPP = 2, RGBA_32BPP = 3;
interface PdfImage { width: number; height: number; kind?: number; data?: Uint8Array | Uint8ClampedArray }

/** Converts a pdf.js image to greyscale. Pure; tested in ocr.test.ts. */
export function toGrey(img: PdfImage | null | undefined): GreyImage | null {
  // pdf.js gives null for a picture it could not decode: skip that picture, not the whole order.
  if (!img) return null;
  const { width: w, height: h, data } = img;
  if (!data || !w || !h) return null;
  const grey = new Uint8Array(w * h);
  if (img.kind === GRAYSCALE_1BPP) {
    // Packed bits, rows padded to whole bytes; 1 = white, 0 = black (pdf.js has applied /Decode).
    const rowBytes = (w + 7) >> 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[y * w + x] = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
  } else if (img.kind === RGB_24BPP || img.kind === RGBA_32BPP) {
    const step = img.kind === RGB_24BPP ? 3 : 4;
    for (let i = 0, p = 0; i < w * h; i++, p += step) grey[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
  } else return null;
  return { width: w, height: h, grey };
}

/** An image mask (1 bit, painted where the bit is 0 unless inverted) as greyscale: ink black, rest white. */
export function maskToGrey(m: { width: number; height: number; data?: Uint8Array | Uint8ClampedArray }): GreyImage | null {
  const { width: w, height: h, data } = m;
  if (!data || !w || !h) return null;
  const rowBytes = (w + 7) >> 3;
  if (data.length < rowBytes * h) return null;
  const grey = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[y * w + x] = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
  return { width: w, height: h, grey };
}

/**
 * Turns a picture by a multiple of 90 degrees, clockwise. Scanners often store an A4 page on its side
 * and the PDF turns it back when showing it; Tesseract needs it upright. Pure; tested in ocr.test.ts.
 */
export function rotate(img: GreyImage, quarterTurns: number): GreyImage {
  const q = ((quarterTurns % 4) + 4) % 4;
  if (q === 0) return img;
  const { width: w, height: h, grey } = img;
  const W = q === 2 ? w : h;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = grey[y * w + x];
    if (q === 1) out[x * W + (h - 1 - y)] = v; // clockwise: (x, y) -> (h-1-y, x)
    else if (q === 2) out[(h - 1 - y) * W + (w - 1 - x)] = v;
    else out[(w - 1 - x) * W + y] = v; // anticlockwise: (x, y) -> (y, w-1-x)
  }
  return { width: W, height: q === 2 ? h : w, grey: out };
}

/**
 * How many clockwise quarter turns make the picture upright, from the matrix the PDF draws it with.
 * The picture's top edge points along (c, d) on the page, where the page's up is +y.
 */
export function quarterTurns(m: number[]): number {
  const [, , c, d] = m;
  if (Math.abs(d) >= Math.abs(c)) return d >= 0 ? 0 : 2;
  return c > 0 ? 1 : 3;
}

/** Left-right mirror of a picture. */
export function mirror(img: GreyImage): GreyImage {
  const { width: w, height: h, grey } = img;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + (w - 1 - x)] = grey[y * w + x];
  return { width: w, height: h, grey: out };
}

/**
 * Turns a picture upright for the matrix it is drawn with and the page's own rotation. A matrix with a
 * negative determinant draws the picture flipped (some scanners store pages mirror-image): it is
 * mirrored first, then turned. Pure; tested in ocr.test.ts.
 */
export function upright(img: GreyImage, m: number[], pageRotate = 0): GreyImage {
  const flipped = m[0] * m[3] - m[1] * m[2] < 0;
  return rotate(flipped ? mirror(img) : img, quarterTurns(m) + Math.round(pageRotate / 90));
}

const mul = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/**
 * Doubles a low-resolution picture (bilinear). Tesseract reads best at about 300 dots per inch; many
 * tribunal scans are stored at about 150, an A4 page then being under 1,500 pixels across.
 */
export function upscaleIfSmall(img: GreyImage, minShortSide = 1500): GreyImage {
  if (Math.min(img.width, img.height) >= minShortSide) return img;
  const { width: w, height: h, grey } = img;
  const W = w * 2, H = h * 2; const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, (y - 0.5) / 2 < 0 ? 0 : (y - 0.5) / 2); const y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, (x - 0.5) / 2 < 0 ? 0 : (x - 0.5) / 2); const x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
      const top = grey[y0 * w + x0] * (1 - fx) + grey[y0 * w + x1] * fx;
      const bot = grey[y1 * w + x0] * (1 - fx) + grey[y1 * w + x1] * fx;
      out[y * W + x] = top * (1 - fy) + bot * fy;
    }
  }
  return { width: W, height: H, grey: out };
}

/** A binary PGM (P5) file for the picture: a header and the bytes. Tesseract reads it directly. */
export function pgm(img: GreyImage): Buffer {
  return Buffer.concat([Buffer.from(`P5\n${img.width} ${img.height}\n255\n`, 'ascii'), Buffer.from(img.grey.buffer, img.grey.byteOffset, img.grey.byteLength)]);
}

type PdfPage = {
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  objs: { get(name: string, cb: (o: unknown) => void): void; has?(name: string): boolean };
  commonObjs: { get(name: string, cb: (o: unknown) => void): void };
  cleanup(): void;
  /** The page's own /Rotate, in degrees clockwise. */
  rotate?: number;
};
type PdfJsLib = {
  OPS: Record<string, number>;
  getDocument(src: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<PdfPage>; destroy(): Promise<void> }> };
};
let lib: PdfJsLib | null | undefined;
function pdfLib(): PdfJsLib {
  if (lib === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      lib = require('pdfjs-dist/legacy/build/pdf.js') as PdfJsLib;
    } catch { lib = null; }
  }
  if (!lib) throw new Error('pdf.js is not installed');
  return lib;
}

/** Pictures smaller than this (logos, signatures, emblems) are not read. */
const MIN_PIXELS = 200_000;

const objGet = (store: PdfPage['objs'], name: string) => new Promise<unknown>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`image ${name} did not load`)), 60_000);
  store.get(name, (o) => { clearTimeout(t); resolve(o); });
});

/** The pictures on each page, largest first (a scan has one per page; small logos are dropped). */
export async function pageImages(body: Buffer, onPage: (page: number, images: GreyImage[]) => Promise<void>): Promise<number> {
  const pdf = pdfLib();
  const doc = await pdf.getDocument({ data: new Uint8Array(body), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0, isOffscreenCanvasSupported: false }).promise;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const ops = await page.getOperatorList();
      const found: GreyImage[] = []; const masks: GreyImage[] = [];
      let ctm = [1, 0, 0, 1, 0, 0]; const stack: number[][] = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i]; const args = ops.argsArray[i] as unknown[];
        if (fn === pdf.OPS.save) { stack.push(ctm); continue; }
        if (fn === pdf.OPS.restore) { ctm = stack.pop() ?? ctm; continue; }
        if (fn === pdf.OPS.transform) { ctm = mul(ctm, args as number[]); continue; }
        if (fn === pdf.OPS.paintFormXObjectBegin && Array.isArray(args[0])) { stack.push(ctm); ctm = mul(ctm, args[0] as number[]); continue; }
        if (fn === pdf.OPS.paintFormXObjectEnd) { ctm = stack.pop() ?? ctm; continue; }
        let img: GreyImage | null = null;
        if (fn === pdf.OPS.paintImageXObject || fn === pdf.OPS.paintImageXObjectRepeat) {
          const name = String(args[0]);
          const o = (name.startsWith('g_') ? await objGet(page.commonObjs as PdfPage['objs'], name) : await objGet(page.objs, name)) as PdfImage;
          img = toGrey(o);
        } else if (fn === pdf.OPS.paintInlineImageXObject) {
          img = toGrey(args[0] as PdfImage);
        } else if (fn === pdf.OPS.paintImageMaskXObject) {
          // Large masks hold the page's text as ink (often over a faint scanned background); their data
          // may be the name of an object pdf.js has decoded separately.
          const m = args[0] as PdfImage & { data?: unknown };
          const o = typeof m?.data === 'string' ? ((await objGet(page.objs, m.data)) as PdfImage | null) : m;
          if (!o) continue;
          const g = o.kind ? toGrey(o) : maskToGrey({ width: o.width ?? m.width, height: o.height ?? m.height, data: o.data });
          if (g && g.width * g.height >= MIN_PIXELS) masks.push(upright(g, ctm, page.rotate ?? 0));
          continue;
        }
        if (img && img.width * img.height >= MIN_PIXELS) found.push(upright(img, ctm, page.rotate ?? 0));
      }
      // Where the text is drawn as masks, the pictures underneath are background (stamps, faint copy).
      const use = masks.length ? masks : found;
      use.sort((a, b) => b.width * b.height - a.width * a.height);
      await onPage(n, use);
      page.cleanup();
    }
    return doc.numPages;
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

/** One Tesseract engine (a worker thread). Each holds about 100–200 MB; run one per order in parallel. */
export interface OcrEngine { read(picture: Buffer): Promise<string>; close(): Promise<void> }

export async function createOcrEngine(): Promise<OcrEngine> {
  const langPath = join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  const worker: Worker = await createWorker('eng', 1, { langPath, cacheMethod: 'none', gzip: true });
  return {
    read: async (picture) => (await worker.recognize(picture)).data.text ?? '',
    close: async () => { await worker.terminate(); },
  };
}

/** Reads a scanned PDF page by page. Returns the text of each page (empty where a page has no picture). */
export async function ocrPdf(body: Buffer, engine: OcrEngine): Promise<{ pages: string[]; pictures: number }> {
  let pictures = 0;
  const pages: string[] = [];
  await pageImages(body, async (n, images) => {
    const parts: string[] = [];
    pictures += images.length;
    for (const img of images) parts.push(await engine.read(pgm(upscaleIfSmall(img))));
    pages[n - 1] = parts.join('\n\n');
  });
  for (let i = 0; i < pages.length; i++) pages[i] ??= '';
  return { pages, pictures };
}
