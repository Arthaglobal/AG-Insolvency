/**
 * IBBI "Corporate Processes" (CIRP Corner) page for a corporate debtor, found by CIN. Pure: no
 * network. The service (ibbi.service.ts) fetches the page politely, one case at a time; this file
 * builds the address, reads the page and decides which links may be downloaded.
 *
 * Page as observed on 5 December 2026: https://ibbi.gov.in/en/claims/claim-process/<CIN> shows the
 * debtor's name, "CIN No: …", section links (Details About CD, Public Announcement, Claims,
 * Invitation for Resolution Plan, Orders, Auction Notice) and a "List of Claims" table with the
 * IRP/RP/liquidator, version and "latest claim as on" date. IBBI may change its pages; the parser
 * is tolerant and reports what it could not read rather than guessing. Use `pnpm ibbi:probe <CIN>`
 * to save a live page as a test fixture when the layout changes.
 *
 * IBBI states that it does not authenticate the court orders it lists, so anything downloaded is
 * labelled an "IBBI copy" until checked against the issuing court or tribunal.
 */

export const IBBI_ORIGIN = 'https://ibbi.gov.in';

export const cirpCornerUrl = (cin: string) => `${IBBI_ORIGIN}/en/claims/claim-process/${encodeURIComponent(cin.trim().toUpperCase())}`;

export type SectionKey = 'DETAILS' | 'PUBLIC_ANNOUNCEMENT' | 'CLAIMS' | 'RESOLUTION_PLAN_INVITATION' | 'ORDERS' | 'AUCTION_NOTICE';

const SECTION_TEXT: [SectionKey, RegExp][] = [
  ['DETAILS', /details\s+about\s+cd/i],
  ['PUBLIC_ANNOUNCEMENT', /public\s+announcement/i],
  ['RESOLUTION_PLAN_INVITATION', /invitation\s+for\s+(eoi|resolution\s+plan)/i],
  ['AUCTION_NOTICE', /auction\s+notice/i],
  ['ORDERS', /^\s*orders\s*$/i],
  ['CLAIMS', /^\s*claims(\s+list)?\s*$/i],
];

export const SECTION_LABEL: Record<SectionKey, string> = {
  DETAILS: 'Details about the corporate debtor',
  PUBLIC_ANNOUNCEMENT: 'Public announcement',
  CLAIMS: 'Claims',
  RESOLUTION_PLAN_INVITATION: 'Invitation for resolution plan (EOI)',
  ORDERS: 'Orders',
  AUCTION_NOTICE: 'Auction notice',
};

export interface CirpLink {
  text: string;
  url: string;
}

export interface ClaimsVersion {
  debtor: string;
  professional: string;
  version: number;
  asOn: string; // ISO date
  viewUrl: string | null;
}

export interface CirpCorner {
  cin: string | null;
  debtorName: string | null;
  sections: Partial<Record<SectionKey, string>>;
  claims: ClaimsVersion[];
  /** PDF links found anywhere in the page body. */
  documents: CirpLink[];
  totalRecords: number | null;
  /** What could not be read, in plain words. */
  warnings: string[];
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const text = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function absolute(href: string, base: string): string | null {
  try {
    return new URL(decode(href.trim()), base).toString();
  } catch {
    return null;
  }
}

/** Only https links on ibbi.gov.in may be fetched or downloaded. */
export function isIbbiUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /^(www\.)?ibbi\.gov\.in$/i.test(u.hostname) && !u.username && !u.password && (u.port === '' || u.port === '443');
  } catch {
    return false;
  }
}

/** dd-mm-yyyy → yyyy-mm-dd; null when not a real date. */
export function isoFromIndian(d: string): string | null {
  const m = d.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Splits the page at "CIN No:": the part just before it holds the breadcrumb with the debtor's
 * name; the part after it holds the case's links and claims table. Scripts, styles, the site menu
 * and the footer ("Subscribe Us" onwards) are left out, so menu links are never taken as case links.
 */
function split(html: string): { head: string; main: string } {
  const h = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const end = h.search(/Subscribe\s+Us|<footer/i);
  const page = end > 0 ? h.slice(0, end) : h;
  const at = page.search(/CIN\s*No\s*:/i);
  if (at < 0) return { head: '', main: page };
  return { head: page.slice(Math.max(0, at - 1500), at), main: page.slice(at) };
}

export function parseCirpCorner(html: string, pageUrl: string): CirpCorner {
  const warnings: string[] = [];
  const { head, main } = split(html);

  const cin = text(main).match(/CIN\s*No\s*:\s*([A-Z0-9-]{8,21})/i)?.[1]?.toUpperCase() ?? null;
  if (!cin) warnings.push('The page does not show a CIN: IBBI may not have a corporate process for this company.');

  // The debtor's name is the last breadcrumb / heading before "CIN No:".
  let debtorName: string | null = null;
  const heads = [...head.matchAll(/<(h[1-6]|li|span|div|strong)[^>]*>([^<]{3,200})<\/\1>/gi)].map((m) => text(m[2])).filter((t) => t && !/^(home|corporate processes)$/i.test(t));
  if (heads.length) debtorName = heads[heads.length - 1];
  if (cin && !debtorName) warnings.push("The debtor's name could not be read from the page.");

  const sections: Partial<Record<SectionKey, string>> = {};
  const documents: CirpLink[] = [];
  const seen = new Set<string>();
  for (const m of main.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(m[1], pageUrl);
    const label = text(m[2]);
    if (!url || !isIbbiUrl(url)) continue;
    const key = SECTION_TEXT.find(([, re]) => re.test(label))?.[0];
    if (key && !sections[key]) sections[key] = url;
    if (/\.pdf(\?|#|$)/i.test(url) && !seen.has(url)) {
      seen.add(url);
      documents.push({ text: label || url.split('/').pop() || 'Document', url });
    }
  }

  // List of Claims: rows of debtor, professional, "Version N", dd-mm-yyyy, View.
  const claims: ClaimsVersion[] = [];
  for (const row of main.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length < 4) continue;
    const cellText = cells.map(text);
    const vIdx = cellText.findIndex((c) => /^version\s*\d+$/i.test(c));
    const dIdx = cellText.findIndex((c) => /^\d{2}-\d{2}-\d{4}$/.test(c));
    if (vIdx < 0 || dIdx < 0) continue;
    const asOn = isoFromIndian(cellText[dIdx]);
    if (!asOn) continue;
    const href = row[1].match(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/i)?.[1];
    const viewUrl = href ? absolute(href, pageUrl) : null;
    claims.push({
      debtor: cellText[0],
      professional: cellText[1] ?? '',
      version: Number(cellText[vIdx].match(/\d+/)![0]),
      asOn,
      viewUrl: viewUrl && isIbbiUrl(viewUrl) ? viewUrl : null,
    });
  }
  claims.sort((a, b) => b.version - a.version);

  const total = text(main).match(/Total\s+Records\s*:\s*(\d+)/i);
  const totalRecords = total ? Number(total[1]) : null;
  if (totalRecords !== null && totalRecords !== claims.length) {
    warnings.push(`IBBI shows ${totalRecords} claims list version(s), but ${claims.length} could be read.`);
  }
  if (cin && Object.keys(sections).length === 0) warnings.push('No section links (public announcement, claims …) were found on the page.');

  return { cin, debtorName, sections, claims, documents, totalRecords, warnings };
}

/** Whether a downloaded file looks like what it claims to be, before storing it. */
export function downloadProblems(f: { url: string; contentType: string; size: number; firstBytes: Buffer }, maxBytes = 25 * 1024 * 1024): string[] {
  const out: string[] = [];
  if (!isIbbiUrl(f.url)) out.push('Only documents on ibbi.gov.in can be attached this way.');
  if (f.size === 0) out.push('IBBI returned an empty file.');
  if (f.size > maxBytes) out.push(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  // Some PDFs carry a few bytes (a byte-order mark, blank lines) before the %PDF- header; readers accept them.
  const isPdf = f.firstBytes.subarray(0, 1024).toString('latin1').includes('%PDF-');
  if (!isPdf) {
    const start = f.firstBytes.subarray(0, 24).toString('latin1').replace(/[^\x20-\x7e]/g, '.');
    out.push(/html/i.test(f.contentType) ? 'IBBI returned a web page instead of a PDF (the link may have changed).' : `The file is not a PDF (type ${f.contentType || 'unknown'}, starts "${start}").`);
  }
  return out;
}

/**
 * Politeness gate: at most one request to IBBI every `minIntervalMs` from this server, and the
 * same CIN page at most once every `cinCooldownMs` (a fresh copy is rarely needed). Pure: callers
 * keep the clock state.
 */
export function nextAllowedAt(lastRequestAt: number | null, lastForCinAt: number | null, now: number, minIntervalMs: number, cinCooldownMs: number): { wait: number; reason: 'OK' | 'INTERVAL' | 'CIN_COOLDOWN' } {
  if (lastForCinAt !== null && now - lastForCinAt < cinCooldownMs) return { wait: cinCooldownMs - (now - lastForCinAt), reason: 'CIN_COOLDOWN' };
  if (lastRequestAt !== null && now - lastRequestAt < minIntervalMs) return { wait: minIntervalMs - (now - lastRequestAt), reason: 'INTERVAL' };
  return { wait: 0, reason: 'OK' };
}

/** Category for a document attached from IBBI, from the section it came from or its link text. */
export function categoryFor(label: string, section?: SectionKey): string {
  if (section === 'PUBLIC_ANNOUNCEMENT' || /public\s+announcement|form\s*a\b/i.test(label)) return 'PUBLIC_ANNOUNCEMENT';
  if (section === 'CLAIMS' || /claim/i.test(label)) return 'CLAIMS_LIST';
  if (section === 'RESOLUTION_PLAN_INVITATION' || /eoi|expression\s+of\s+interest|form\s*g\b|resolution\s+plan/i.test(label)) return 'EOI';
  if (section === 'AUCTION_NOTICE' || /auction/i.test(label)) return 'AUCTION_NOTICE';
  if (section === 'ORDERS' || /order/i.test(label)) return 'ORDER';
  return 'OTHER';
}

export interface SectionDocument extends CirpLink {
  /** Date shown beside the link in the table, when there is one (ISO). */
  dated: string | null;
  /** Other text of the same table row, e.g. the kind of order or notice. */
  context: string | null;
}

/**
 * Reads a section page (Public Announcement, Orders, Invitation for EoI …) one click below the CIN
 * page: every PDF link, with the date and the other text of its table row when it sits in a table.
 * Links to further ibbi.gov.in pages are returned too, so the service can follow one more level.
 */
export function parseSectionPage(html: string, pageUrl: string): { documents: SectionDocument[]; pages: CirpLink[]; warnings: string[] } {
  const { main } = split(html);
  const documents: SectionDocument[] = [];
  const pages: CirpLink[] = [];
  const seen = new Set<string>();
  const addDoc = (url: string, label: string, rowText: string | null) => {
    if (seen.has(url)) return;
    seen.add(url);
    const dated = rowText?.match(/\b(\d{2}-\d{2}-\d{4})\b/)?.[1] ?? null;
    const context = rowText ? rowText.replace(label, '').replace(/\b\d{2}-\d{2}-\d{4}\b/g, '').replace(/\b(view|download|click here)\b/gi, '').replace(/\s+/g, ' ').trim() || null : null;
    documents.push({ text: label || url.split('/').pop() || 'Document', url, dated: dated ? isoFromIndian(dated) : null, context: context && context.length <= 200 ? context : null });
  };
  // Table rows first, so the date and description travel with the link.
  for (const row of main.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowText = text(row[1]);
    for (const m of row[1].matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = absolute(m[1], pageUrl);
      if (!url || !isIbbiUrl(url) || !/\.pdf(\?|#|$)/i.test(url)) continue;
      addDoc(url, text(m[2]), rowText);
    }
  }
  for (const m of main.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(m[1], pageUrl);
    const label = text(m[2]);
    if (!url || !isIbbiUrl(url)) continue;
    if (/\.pdf(\?|#|$)/i.test(url)) addDoc(url, label, null);
    else if (/\/(claims|orders|announcement|eoi|resolution|auction)/i.test(url) && url !== pageUrl && !pages.some((p) => p.url === url)) pages.push({ text: label, url });
  }
  const warnings: string[] = [];
  if (!documents.length) warnings.push('No PDF links on this page. IBBI may list the documents on a further page, or there may be none yet.');
  return { documents, pages, warnings };
}
