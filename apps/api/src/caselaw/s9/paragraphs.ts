/**
 * Splits an order's stored text (case_law_texts.body) into numbered paragraphs with page numbers.
 *
 * Offsets point into the stored body, so a quote can always be checked against the exact stored text.
 * Paragraph numbers follow the order's own numbering ("1.", "2.", "13.1"); text before paragraph 1 is
 * the cause title ("head"), and the signature block after the last paragraph is the "tail". An order
 * with no usable numbering (short record-of-proceedings orders) is split by line layout instead, and
 * its paragraphs are labelled U1, U2 ... so nobody mistakes them for the court's own numbers.
 */
import { cleanText } from '../text-rules';

export const SPLITTER_VERSION = 's9-split-1';

export interface SplitParagraph {
  /** Position in the order, 0-based (head is 0 when there is one). */
  seq: number;
  /** The court's number ("12", "12.1"), "head", "tail", or "U3" for unnumbered orders. */
  label: string;
  numbered: boolean;
  start: number;
  end: number;
  pageFrom: number | null;
  pageTo: number | null;
  /** Readable text: page-number lines dropped, line breaks joined. Quote from this, check against body. */
  text: string;
}

// ---- Pages ---------------------------------------------------------------------------------------

/**
 * Exact page starts, from the text of each page as pdf.js reads it. The library stores
 * cleanText(pages.join('\n\n')), so page i starts after cleanText of the pages before it. Returns null
 * when the stored body was not made that way (then use pageStartsFromBreaks).
 */
export function pageStartsFromPageTexts(body: string, pages: string[]): number[] | null {
  if (cleanText(pages.join('\n\n')) !== body) return null;
  const starts = [0];
  for (let i = 1; i < pages.length; i++) {
    const prefix = cleanText(pages.slice(0, i).join('\n\n'));
    if (!body.startsWith(prefix)) return null;
    let s = prefix.length;
    while (s < body.length && /\s/.test(body[s])) s++;
    starts.push(prefix.length === 0 ? 0 : s);
  }
  return starts;
}

/**
 * Page starts found by matching the opening words of each page in the stored body, ignoring all
 * whitespace (the stored text and a fresh reading can differ in spacing only). A page whose opening
 * cannot be found, in order, makes the whole result null.
 */
export function pageStartsByAnchors(body: string, pages: string[], anchorChars = 40): number[] | null {
  const map: number[] = []; let flat = '';
  for (let i = 0; i < body.length; i++) if (!/\s/.test(body[i])) { flat += body[i]; map.push(i); }
  const starts = [0]; let from = 0;
  for (let p = 1; p < pages.length; p++) {
    const anchor = pages[p].replace(/\s+/g, '').slice(0, anchorChars);
    if (!anchor) { starts.push(starts[starts.length - 1]); continue; }
    const at = flat.indexOf(anchor, from);
    if (at < 0) return null;
    starts.push(map[at]); from = at + 1;
  }
  return starts;
}

/** When the body has exactly one blank line per page break, each blank line is a page break. */
export function pageStartsFromBreaks(body: string, pdfPages: number | null): number[] | null {
  const starts = [0];
  const re = /\n\n/g; let m: RegExpExecArray | null;
  while ((m = re.exec(body))) starts.push(m.index + 2);
  return pdfPages && starts.length === pdfPages ? starts : null;
}

/** 1-based page for a character offset. */
export function pageAt(offset: number, starts: number[]): number {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
  return lo + 1;
}

// ---- Readable text ------------------------------------------------------------------------------

/** Drops page-number lines and running heads left at page breaks, and joins lines. */
export function readable(raw: string): string {
  return raw
    .replace(/\n\n(?:\s*(?:Page\s+)?\d{1,3}(?:\s+of\s+\d{1,3})?\s*\n)/gi, '\n')
    .replace(/^\s*\d{1,3}\s*\n(?=\S)/, '')
    .replace(/(\w)-\n(?=[a-z])/g, '$1-')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Same text with whitespace normalised, for checking a quote against the stored body. */
export const normaliseForQuote = (s: string) => readable(s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').toLowerCase();

/** True when `quote` appears word for word (whitespace and curly quotes aside) in the paragraph. */
export const quoteFound = (quote: string, paragraphRaw: string) => normaliseForQuote(paragraphRaw).includes(normaliseForQuote(quote));

// ---- Paragraph numbering ------------------------------------------------------------------------

type Style = 'dot' | 'paren' | 'bracket' | 'bare';
interface Candidate { at: number; main: number; sub: number | null; label: string; style: Style; quality: number }

/** A line that starts like a statute's section heading ("9. Application for ... —"), not a paragraph. */
const SECTION_HEADING = /^\d{1,3}[A-Z]{0,2}\s?\.\s+[A-Z][^.\n]{2,140}?\.?\s*[—–]|^\d{1,3}[A-Z]{0,2}\s?\.\s+[A-Z][^.\n]{2,140}?\.\s*-{1,2}\s*\(/;
const MONTH = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|^(?:of|and|to|days?|months?|years?|per|lakh|crore|%)\b/i;

/** The last non-empty line before `at`, skipping page-number lines left at page breaks. */
function lineBefore(body: string, at: number): string {
  const lines = body.slice(Math.max(0, at - 400), at).split('\n').map((l) => l.trim());
  lines.pop(); // the (empty) part of the candidate's own line before it
  while (lines.length && (lines[lines.length - 1] === '' || /^(?:Page\s+)?\d{1,3}(?:\s+of\s+\d{1,3})?$/i.test(lines[lines.length - 1]))) lines.pop();
  return lines.length ? lines[lines.length - 1] : '';
}

function candidates(body: string): Candidate[] {
  const out: Candidate[] = [];
  // "12. ", "12.1 ", "12 . ", "1 2 .", "12.Text", "12) ", "(12) ", "12 "
  const re = /(^|\n)[ \t]*(\()?(\d(?: ?\d){0,2})(?:[ \t]?\.[ \t]?(\d(?: ?\d)?))?[ \t]?(\.|\))?(?:[ \t]+(?=\S)|(?<=[.)])(?=[A-Z“"]))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const at = m.index + m[1].length;
    // Some PDFs space out the digits ("2 3 .").
    const main = +m[3].replace(/ /g, ''); const sub = m[4] !== undefined ? +m[4].replace(/ /g, '') : null;
    if (m[2] && m[5] !== ')') continue;
    const style: Style = m[2] ? 'bracket' : m[5] === ')' ? 'paren' : m[5] === '.' || sub !== null ? 'dot' : 'bare';
    if (m[2] && sub !== null) continue;
    const nl = body.indexOf('\n', at);
    const line = body.slice(at, nl === -1 ? undefined : nl);
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (style === 'dot' && sub === null && SECTION_HEADING.test(line)) continue;
    if (style === 'bare' && (MONTH.test(after) || /^\d/.test(after))) continue;
    const prev = lineBefore(body, at);
    let quality = 1;
    quality += prev === '' || /[.:;"”’)\]]$/.test(prev) || /^(?:J\s?U\s?D\s?G\s?M\s?E\s?N\s?T|O\s?R\s?D\s?E\s?R)$/i.test(prev) ? 1 : -0.75;
    const pageBreak = body.indexOf('\n\n', at);
    if (pageBreak !== -1 && pageBreak - at < 300 && line.length < 60) quality -= 1; // footnote at a page foot
    out.push({ at, main, sub, label: sub === null ? String(main) : `${main}.${sub}`, style, quality });
  }
  return out;
}

function follows(prev: Candidate | null, c: Candidate): number | null {
  if (!prev) return c.sub === null ? (c.main <= 3 ? 0 : null) : c.main === 1 && c.sub === 1 ? 0 : null;
  if (c.sub === null) return c.main === prev.main + 1 ? 0 : c.main === prev.main + 2 && c.main > 3 ? -1.5 : null;
  if (c.main === prev.main && c.sub === (prev.sub ?? 0) + 1) return 0;
  if (c.main === prev.main + 1 && c.sub === 1) return -0.5;
  return null;
}

/** The best-scoring run of numbers 1, 2, 2.1, 2.2, 3 ... in one style. */
function bestChain(cands: Candidate[]): { chain: Candidate[]; score: number } {
  const n = cands.length;
  const best = new Array<number>(n).fill(-Infinity); const from = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const s0 = follows(null, cands[i]);
    if (s0 !== null) best[i] = cands[i].quality + s0;
    for (let j = 0; j < i; j++) {
      if (best[j] === -Infinity) continue;
      const t = follows(cands[j], cands[i]);
      if (t !== null && best[j] + t + cands[i].quality > best[i]) { best[i] = best[j] + t + cands[i].quality; from[i] = j; }
    }
  }
  let end = -1;
  for (let i = 0; i < n; i++) if (best[i] > (end < 0 ? -Infinity : best[end])) end = i;
  const chain: Candidate[] = [];
  for (let i = end; i >= 0; i = from[i]) chain.unshift(cands[i]);
  return { chain, score: end < 0 ? 0 : best[end] };
}

/** Keeps the candidates that continue the order's numbering, trying each numbering style. */
function inSequence(cands: Candidate[]): Candidate[] {
  let top: { chain: Candidate[]; score: number } = { chain: [], score: 0 };
  for (const style of ['dot', 'paren', 'bracket', 'bare'] as Style[]) {
    const r = bestChain(cands.filter((c) => (c.sub === null ? c.style === style : style === 'dot' || style === 'bare')));
    if (r.score > top.score) top = r;
  }
  return top.chain;
}

/**
 * Where the signature block starts inside the last paragraph: the first line, in the last 3,000
 * characters, with a run of dots before "J." or "CJI" (on that line or the next), or "NEW DELHI".
 */
function tailStart(body: string, from: number, to: number): number | null {
  const lo = Math.max(from + 40, to - 3000);
  const seg = body.slice(lo, to);
  const m = /\n(?=[^\n]*(?:\.{3,}|…{2,})[^\n]*(?:\n[^\n]*)?\b(?:CJI|J)\s?\.)|\n(?=[ \t]*(?:NEW DELHI|New Delhi)\b)/.exec(seg);
  return m ? lo + m.index + 1 : null;
}

function finish(body: string, raw: Omit<SplitParagraph, 'seq' | 'pageFrom' | 'pageTo' | 'text'>[], pageStarts: number[] | null): SplitParagraph[] {
  return raw
    .map((p) => {
      let end = p.end;
      for (;;) {
        while (end > p.start && /\s/.test(body[end - 1])) end--;
        // A page-number line left at the foot of the paragraph (the next page's running number).
        const m = /\n\n[ \t]*(?:Page\s+)?\d{1,3}(?:\s+of\s+\d{1,3})?[ \t]*$/i.exec(body.slice(Math.max(p.start, end - 20), end));
        if (!m) break;
        end -= m[0].length;
      }
      return { ...p, end };
    })
    .filter((p) => p.end > p.start && readable(body.slice(p.start, p.end)).length > 0)
    .map((p, seq) => ({
      ...p, seq,
      pageFrom: pageStarts ? pageAt(p.start, pageStarts) : null,
      pageTo: pageStarts ? pageAt(Math.max(p.start, p.end - 1), pageStarts) : null,
      text: readable(body.slice(p.start, p.end)),
    }));
}

/** Splits by the order's own paragraph numbers; falls back to layout when there are fewer than three. */
export function splitParagraphs(body: string, pageStarts: number[] | null): SplitParagraph[] {
  const kept = inSequence(candidates(body));
  if (kept.length < 3) return splitByLayout(body, pageStarts);
  const raw: Omit<SplitParagraph, 'seq' | 'pageFrom' | 'pageTo' | 'text'>[] = [];
  if (kept[0].at > 0) raw.push({ label: 'head', numbered: false, start: 0, end: kept[0].at });
  kept.forEach((c, i) => raw.push({ label: c.label, numbered: true, start: c.at, end: i + 1 < kept.length ? kept[i + 1].at : body.length }));
  const last = raw[raw.length - 1];
  const t = tailStart(body, last.start, last.end);
  if (t !== null) { raw.push({ label: 'tail', numbered: false, start: t, end: last.end }); last.end = t; }
  return finish(body, raw, pageStarts);
}

/**
 * Unnumbered orders: a paragraph ends at a line that finishes a sentence and is clearly shorter than
 * the usual line, or at a blank line that is not just a page break inside a sentence.
 */
export function splitByLayout(body: string, pageStarts: number[] | null): SplitParagraph[] {
  const lines: { start: number; end: number }[] = [];
  let pos = 0;
  for (const l of body.split('\n')) { lines.push({ start: pos, end: pos + l.length }); pos += l.length + 1; }
  const lengths = lines.map((l) => l.end - l.start).filter((n) => n > 20).sort((a, b) => a - b);
  const usual = lengths.length ? lengths[Math.floor(lengths.length * 0.75)] : 80;
  const raw: Omit<SplitParagraph, 'seq' | 'pageFrom' | 'pageTo' | 'text'>[] = [];
  let start = 0; let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const text = body.slice(lines[i].start, lines[i].end).trim();
    const next = i + 1 < lines.length ? body.slice(lines[i + 1].start, lines[i + 1].end).trim() : '';
    const ends = /[.:;]["”’)]?$/.test(text) && text.length < usual * 0.8 && /^[“"(A-Z0-9]/.test(next);
    const blankBreak = text === '' && /[.:]["”’)]?\s*$/.test(body.slice(Math.max(0, lines[i].start - 3), lines[i].start));
    if ((ends || blankBreak || i === lines.length - 1) && lines[i].end > start) {
      raw.push({ label: `U${++n}`, numbered: false, start, end: i === lines.length - 1 ? body.length : lines[i].end });
      start = lines[i].end + 1;
    }
  }
  return finish(body, raw, pageStarts).map((p, i) => ({ ...p, label: `U${i + 1}` }));
}
