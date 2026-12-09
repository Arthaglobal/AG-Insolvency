/**
 * IBBI's Orders section (https://ibbi.gov.in/en/orders/<forum>?page=N): orders of the Supreme Court,
 * High Courts, NCLAT, NCLT, DRAT, DRTs, IBBI, IPA/RVO and other courts under the Code, from 2016.
 * Pure: no network. The service reads listing pages politely, a few at a time, newest first, and
 * keeps the index; PDFs are fetched only when someone asks for one.
 *
 * Page as observed on 6 December 2026: a table with columns "Orders Date", "Subject", "Orders"
 * (PDF link with size) and "Remarks" (Allowed, Dismissed, Stay Order, Limitation, Others …), about
 * 20 rows a page, newest first; ?page=N paginates. IBBI says these are not authenticated copies.
 */
import { isIbbiUrl } from '../ibbi/ibbi-rules';

export const FORUMS = ['supreme-court', 'high-courts', 'nclat', 'nclt', 'drat', 'drt', 'ibbi', 'ipa-rvo', 'other-courts'] as const;
export type Forum = (typeof FORUMS)[number];
export const FORUM_LABEL: Record<Forum, string> = {
  'supreme-court': 'Supreme Court', 'high-courts': 'High Courts', nclat: 'NCLAT', nclt: 'NCLT', drat: 'DRAT', drt: 'DRTs', ibbi: 'IBBI', 'ipa-rvo': 'IPA / RVO', 'other-courts': 'Other courts',
};
/** IBBI's own path for each forum. TO CHECK against the live site; the parser tolerates either spelling. */
export const FORUM_PATH: Record<Forum, string> = {
  'supreme-court': 'supreme-court', 'high-courts': 'high-courts', nclat: 'nclat', nclt: 'nclt', drat: 'drat', drt: 'drts', ibbi: 'ibbi', 'ipa-rvo': 'ipa-rvo', 'other-courts': 'other-courts',
};
export const listingUrl = (forum: Forum, page: number) => `https://ibbi.gov.in/en/orders/${FORUM_PATH[forum]}${page > 1 ? `?page=${page}` : ''}`;

export interface OrderRow {
  orderDate: string; // ISO
  subject: string;
  /** Case number(s) in square brackets, when present. */
  caseNo: string | null;
  /** "A vs. B" split out when present. */
  parties: string | null;
  pdfUrl: string | null;
  pdfSizeKb: number | null;
  remarks: string | null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const text = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** "10 Oct, 2025" / "10 Oct 2025" / "10-10-2025" → ISO. */
export function parseOrderDate(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
  if (m) { const mo = MONTHS[m[2].toLowerCase().slice(0, 3)]; if (!mo) return null; return `${m[3]}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const d = s.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return d ? `${d[3]}-${d[2]}-${d[1]}` : null;
}

export function splitSubject(subject: string): { parties: string | null; caseNo: string | null } {
  const s = subject.replace(/^in\s+the\s+matter\s+of\s+/i, '').trim();
  const br = s.match(/\[([^\]]+)\]\s*$/);
  const caseNo = br ? br[1].trim() : null;
  const parties = (br ? s.slice(0, br.index) : s).trim().replace(/[,\s]+$/, '') || null;
  return { parties, caseNo };
}

export function parseListing(html: string, pageUrl: string): { rows: OrderRow[]; hasNext: boolean; warnings: string[] } {
  const rows: OrderRow[] = [];
  const warnings: string[] = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length < 2) continue;
    const texts = cells.map(text);
    const dateIdx = texts.findIndex((t) => parseOrderDate(t) !== null);
    if (dateIdx < 0) continue;
    const orderDate = parseOrderDate(texts[dateIdx])!;
    const subject = texts[dateIdx + 1] ?? '';
    if (!subject) continue;
    // The link is an href on some pages and inside an onclick or data attribute on others: take the
    // first address in the row that ends in .pdf.
    const href = tr[1].match(/<a\b[^>]*href\s*=\s*["']([^"']+\.pdf[^"']*)["']/i)?.[1]
      ?? tr[1].match(/((?:https?:)?\/\/[^\s"'<>()]+?\.pdf|\/?uploads\/[^\s"'<>()]+?\.pdf)/i)?.[1] ?? null;
    let pdfUrl: string | null = null;
    if (href) { try { const u = new URL(decode(href), pageUrl).toString(); pdfUrl = isIbbiUrl(u) ? u : null; } catch { pdfUrl = null; } }
    const size = tr[1].match(/\(\s*([\d.]+)\s*(KB|MB)\s*\)/i);
    const pdfSizeKb = size ? Math.round(Number(size[1]) * (size[2].toUpperCase() === 'MB' ? 1024 : 1)) : null;
    const remarks = texts.slice(dateIdx + 2).map((t) => t.replace(/\(\s*[\d.]+\s*(KB|MB)\s*\)/i, '').trim()).filter((t) => t && !/^download$|^view$/i.test(t)).pop() ?? null;
    const { parties, caseNo } = splitSubject(subject);
    rows.push({ orderDate, subject: subject.replace(/\(\s*[\d.]+\s*(KB|MB)\s*\)/i, '').trim(), caseNo, parties, pdfUrl, pdfSizeKb, remarks });
  }
  if (!rows.length) warnings.push('No order rows were found on this page; IBBI may have changed the layout or the list may have ended.');
  const hasNext = /rel\s*=\s*["']next["']|[?&]page=\d+[^>]*>\s*(?:›|»|next)/i.test(html) || /class\s*=\s*["'][^"']*pager[^"']*next/i.test(html);
  return { rows, hasNext, warnings };
}

/** Sections of the Code that a subject or remark mentions, for tagging: "Section 7", "s. 12A", "u/s 9". */
export function sectionsMentioned(s: string): string[] {
  const out = new Set<string>();
  for (const m of s.matchAll(/\b(?:section|sec\.?|s\.|u\/s)\s*(\d{1,3}[A-Z]?)(?:\s*\((\d+)\))?/gi)) out.add(m[2] ? `${m[1].toUpperCase()}(${m[2]})` : m[1].toUpperCase());
  return [...out];
}

export function searchProblems(q: { from: string | null; to: string | null }): string[] {
  const out: string[] = [];
  for (const [k, v] of [['from', q.from], ['to', q.to]] as const) if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) out.push(`Give the ${k} date as YYYY-MM-DD.`);
  if (q.from && q.to && q.from > q.to) out.push('The from date is after the to date.');
  return out;
}
