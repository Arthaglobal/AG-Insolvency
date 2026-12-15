// Law library (register AGI-045): pure rules for reading IBBI's Legal Framework pages, naming what
// each entry is, and working out which words of a provision were in force on a given date.
// No network, no database: everything here is tested on saved pages and sample text.
import { isIbbiUrl } from '../ibbi/ibbi-rules';

export type LawSection = 'act' | 'rules' | 'regulations' | 'notifications' | 'circulars' | 'other-authorities';

/** IBBI's Legal Framework listing pages. The regulations page is called "updated" on IBBI. */
export const LAW_PAGES: Record<LawSection, string> = {
  act: 'https://ibbi.gov.in/legal-framework/act',
  rules: 'https://ibbi.gov.in/legal-framework/rules',
  regulations: 'https://ibbi.gov.in/legal-framework/updated',
  notifications: 'https://ibbi.gov.in/legal-framework/notifications',
  circulars: 'https://ibbi.gov.in/legal-framework/circulars',
  'other-authorities': 'https://ibbi.gov.in/legal-framework/other-authorities',
};
/** Order in which the law is collected: the Act, then rules (the AAA Rules among them), regulations, notifications, circulars. */
export const LAW_SECTIONS: LawSection[] = ['act', 'rules', 'regulations', 'notifications', 'circulars', 'other-authorities'];

export interface ListingEntry {
  section: LawSection;
  /** ISO date shown in IBBI's Date column. */
  listedOn: string;
  title: string;
  url: string;
  language: 'en' | 'hi';
  /** Size as IBBI shows it, e.g. "1.88 MB"; null when not shown. */
  sizeText: string | null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, '0');

function validIso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** "06 Apr, 2026" → 2026-04-06. */
export function parseListedDate(raw: string): string | null {
  const m = raw.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})/);
  if (!m) return null;
  const mon = MONTHS[m[2].toLowerCase()];
  return mon ? validIso(Number(m[3]), mon, Number(m[1])) : null;
}

/** "12.08.2021", "24-09-2020", "16/09/2020", "31-01-24" (20xx), "31 Dec 2017", "29 September 2017" → ISO. */
export function parseDmy(raw: string): string | null {
  const m = raw.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/);
  if (m) return validIso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  return parseListedDate(raw);
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
const textOf = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** href="x", href='x' or href=x (IBBI writes all three). */
function hrefs(html: string): string[] {
  return [...html.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map((m) => decodeEntities(m[1] ?? m[2] ?? m[3] ?? '').trim());
}

function absolute(href: string, base: string): string | null {
  try {
    const u = new URL(href, base);
    return isIbbiUrl(u.href) ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Reads one Legal Framework listing page. IBBI uses three layouts: the PDF link in its own
 * "PDF (English)" / "PDF (Hindi)" columns (Act, Regulations, Circulars), or on the subject itself
 * (Rules, Notifications). Commented-out old links are ignored.
 */
export function parseLawListing(html: string, pageUrl: string, section: LawSection): { entries: ListingEntry[]; pages: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');
  const table = clean.match(/<table[\s\S]*?<\/table>/i)?.[0];
  if (!table) return { entries: [], pages: [], warnings: ['No table found on the page (IBBI may have changed its layout).'] };
  const headers = [...(table.match(/<thead[\s\S]*?<\/thead>/i)?.[0] ?? '').matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => textOf(m[1]).toLowerCase());
  const dateCol = Math.max(0, headers.findIndex((h) => h === 'date'));
  const subjectCol = headers.findIndex((h) => h === 'subject');
  const body = table.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0] ?? table;
  const entries: ListingEntry[] = [];
  const seen = new Set<string>();
  for (const row of body.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (cells.length < 3) continue;
    const listedOn = parseListedDate(textOf(cells[dateCol] ?? ''));
    const sCol = subjectCol >= 0 ? subjectCol : 2;
    const title = textOf(cells[sCol] ?? '').replace(/\s*\(\s*[\d.]+\s*[KMG]B\s*\)\s*$/i, '').trim();
    if (!listedOn || !title) { warnings.push(`A row could not be read: ${textOf(row).slice(0, 120)}`); continue; }
    cells.forEach((cell, i) => {
      if (i < sCol) return;
      const head = headers[i] ?? '';
      const language: 'en' | 'hi' = /hindi/.test(head) ? 'hi' : 'en';
      for (const h of hrefs(cell)) {
        if (!/\.pdf(\?|#|$)/i.test(h)) continue;
        const url = absolute(h, pageUrl);
        if (!url) { warnings.push(`Skipped a link outside ibbi.gov.in: ${h.slice(0, 120)}`); continue; }
        if (seen.has(url)) continue;
        seen.add(url);
        const size = textOf(cell).match(/\(\s*([\d.]+\s*[KMG]B)\s*\)/i);
        entries.push({ section, listedOn, title, url, language, sizeText: size ? size[1].replace(/\s+/g, ' ') : null });
      }
    });
  }
  const pages = [...new Set(hrefs(clean).filter((h) => /[?&]page=\d+/.test(h)).map((h) => absolute(h, pageUrl)).filter((u): u is string => !!u && new URL(u).pathname === new URL(pageUrl).pathname))];
  return { entries, pages, warnings };
}

// ---------------------------------------------------------------------------------------------
// What an entry is
// ---------------------------------------------------------------------------------------------

export type DocKind = 'PRINCIPAL' | 'CONSOLIDATED' | 'AMENDMENT' | 'ORDINANCE' | 'BILL' | 'CORRIGENDUM' | 'NOTIFICATION' | 'CIRCULAR' | 'ORDER' | 'OTHER';

export interface KnownInstrument { key: string; kind: 'ACT' | 'RULES' | 'REGULATIONS'; shortTitle: string; authority: 'PARLIAMENT' | 'MCA' | 'IBBI'; match: RegExp }

/**
 * The instruments the practice works with, with short keys. Anything else on the rules and
 * regulations pages still gets a key, made from the name in brackets (see instrumentKeyFor).
 * Order matters: the first match wins ("Voluntary Liquidation" before "Liquidation").
 */
export const KNOWN_INSTRUMENTS: KnownInstrument[] = [
  { key: 'ibc-2016', kind: 'ACT', shortTitle: 'Insolvency and Bankruptcy Code, 2016', authority: 'PARLIAMENT', match: /Insolvency\s+and\s+Bankr\w*\s+Code/i },
  { key: 'aaa-rules-2016', kind: 'RULES', shortTitle: 'Application to Adjudicating Authority Rules, 2016', authority: 'MCA', match: /\(\s*Application\s+to\s+Adjudicating\s+Authority\)/i },
  { key: 'pg-aaa-irp-rules-2019', kind: 'RULES', shortTitle: 'AAA Rules for Personal Guarantors (insolvency resolution), 2019', authority: 'MCA', match: /Application\s+to\s+Adjudicating\s+Authority\s+for\s+Insolvency\s+Resolution\s+Process\s+for\s+Personal\s+Guarantors/i },
  { key: 'pg-aaa-bankruptcy-rules-2019', kind: 'RULES', shortTitle: 'AAA Rules for Personal Guarantors (bankruptcy), 2019', authority: 'MCA', match: /Application\s+to\s+Adjudicating\s+Authority\s+for\s+Bankruptcy\s+Process\s+for\s+Personal\s+Guarantors/i },
  { key: 'fsp-rules-2019', kind: 'RULES', shortTitle: 'Financial Service Providers Rules, 2019', authority: 'MCA', match: /Financial\s+Service\s+Providers\s+and\s+Application/i },
  { key: 'prepack-rules-2021', kind: 'RULES', shortTitle: 'Pre-packaged Insolvency Resolution Process Rules, 2021', authority: 'MCA', match: /pre-packaged\s+insolvency\s+resolution\s+process\)\s*(\(Amendment\)\s*)?Rules/i },
  { key: 'rv-rules-2017', kind: 'RULES', shortTitle: 'Companies (Registered Valuers and Valuation) Rules, 2017', authority: 'MCA', match: /Registered\s+Valuers\s+and\s+Valuation/i },
  { key: 'cirp-regulations-2016', kind: 'REGULATIONS', shortTitle: 'CIRP Regulations, 2016', authority: 'IBBI', match: /\(\s*Insolvency\s+Resolution\s+Process\s+for\s+Corporate\s+Persons\)/i },
  { key: 'voluntary-liquidation-regulations-2017', kind: 'REGULATIONS', shortTitle: 'Voluntary Liquidation Process Regulations, 2017', authority: 'IBBI', match: /\(\s*Voluntary\s+Liquidation\s+Process\)/i },
  { key: 'liquidation-regulations-2016', kind: 'REGULATIONS', shortTitle: 'Liquidation Process Regulations, 2016', authority: 'IBBI', match: /\(\s*Liquidation\s+Process\)/i },
  { key: 'fast-track-regulations-2017', kind: 'REGULATIONS', shortTitle: 'Fast Track Insolvency Resolution Process Regulations, 2017', authority: 'IBBI', match: /\(\s*Fast\s+Track\s+Insolvency\s+Resolution\s+Process/i },
  { key: 'prepack-regulations-2021', kind: 'REGULATIONS', shortTitle: 'Pre-packaged Insolvency Resolution Process Regulations, 2021', authority: 'IBBI', match: /\(\s*Pre-packaged\s+Insolvency\s+Resolution\s+Process\)\s*(\([^)]*Amendment\)\s*)?Regulations/i },
  { key: 'ip-regulations-2016', kind: 'REGULATIONS', shortTitle: 'Insolvency Professionals Regulations, 2016', authority: 'IBBI', match: /\(\s*Insolvency\s+Professionals?\s*\)/i },
  { key: 'ipa-regulations-2016', kind: 'REGULATIONS', shortTitle: 'Insolvency Professional Agencies Regulations, 2016', authority: 'IBBI', match: /\(\s*Insolvency\s+Professional\s+Agencies\)/i },
  { key: 'model-bye-laws-regulations-2016', kind: 'REGULATIONS', shortTitle: 'Model Bye-Laws and Governing Board of IPAs Regulations, 2016', authority: 'IBBI', match: /\(\s*Model\s+Bye-Laws/i },
  { key: 'iu-regulations-2017', kind: 'REGULATIONS', shortTitle: 'Information Utilities Regulations, 2017', authority: 'IBBI', match: /\(\s*Information\s+Utilities\)/i },
  { key: 'grievance-regulations-2017', kind: 'REGULATIONS', shortTitle: 'Grievance and Complaint Handling Procedure Regulations, 2017', authority: 'IBBI', match: /\(\s*Grievance\s+and\s+Complaint/i },
  { key: 'inspection-regulations-2017', kind: 'REGULATIONS', shortTitle: 'Inspection and Investigation Regulations, 2017', authority: 'IBBI', match: /\(\s*Inspection\s+and\s+Investigation\)/i },
  { key: 'pg-irp-regulations-2019', kind: 'REGULATIONS', shortTitle: 'Insolvency Resolution Process for Personal Guarantors Regulations, 2019', authority: 'IBBI', match: /\(\s*Insolvency\s+Resolution\s+Process\s+for\s+Personal\s+Guarantors/i },
  { key: 'pg-bankruptcy-regulations-2019', kind: 'REGULATIONS', shortTitle: 'Bankruptcy Process for Personal Guarantors Regulations, 2019', authority: 'IBBI', match: /\(\s*Bankruptcy\s+Process\s+for\s+Personal\s+Guarantors/i },
];

const slug = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * The instrument an entry belongs to, or null (most notifications and circulars). Unknown rules and
 * regulations get a key from the first name in brackets that is not "(Amendment)", e.g.
 * "IBBI (Annual Report) Rules, 2020" → rules-annual-report.
 */
export function instrumentKeyFor(section: LawSection, title: string): { key: string; known: KnownInstrument | null } | null {
  if (/^Bill\b/i.test(title) && section !== 'act') return null;
  const known = KNOWN_INSTRUMENTS.find((k) => k.match.test(title));
  if (known && (section !== 'notifications' && section !== 'circulars' && section !== 'other-authorities' || known.kind !== 'ACT')) return { key: known.key, known };
  if (section !== 'rules' && section !== 'regulations') return null;
  const names = [...title.matchAll(/\(\s*([^()]{3,200}?)\s*\)/g)].map((m) => m[1]).filter((n) => !/amendment|upto|up to/i.test(n));
  if (!names.length || !/\b(Rules|Regulations|Scheme)\b/i.test(title)) return null;
  return { key: `${section}-${slug(names[0]).slice(0, 80)}`, known: null };
}

/** Section numbers named in a title: "section 4", "section 5(15)", "section 14(3)(a)", "sections 30 and 31". */
export function provisionRefsIn(title: string): string[] {
  const out: string[] = [];
  for (const m of title.matchAll(/\bsections?\s+(\d{1,3}[A-Z]{0,2}(?:\(\d{1,3}[A-Za-z]?\))*(?:\([a-z]{1,4}\))?)((?:\s*(?:,|and|or|&)\s*\d{1,3}[A-Z]{0,2}(?:\(\d{1,3}\))*)*)/gi)) {
    out.push(m[1]);
    for (const more of (m[2] ?? '').matchAll(/\d{1,3}[A-Z]{0,2}(?:\(\d{1,3}\))*/g)) out.push(more[0]);
  }
  for (const m of title.matchAll(/\bregulation\s+(\d{1,3}[A-Z]{0,2})/gi)) out.push(`reg ${m[1]}`);
  return [...new Set(out)];
}

export interface Classified { docKind: DocKind; instrumentKey: string | null; asAmendedUpto: string | null; provisionRefs: string[] }

export function classifyEntry(e: Pick<ListingEntry, 'section' | 'title'>): Classified {
  const t = e.title;
  const upto = t.match(/\(\s*(?:amended|amendment)?\s*up\s*to\s+([^)]{6,25})\)/i);
  let docKind: DocKind;
  if (/^Bill\b/i.test(t)) docKind = 'BILL';
  else if (/corrigend/i.test(t)) docKind = 'CORRIGENDUM';
  else if (upto && parseDmy(upto[1])) docKind = 'CONSOLIDATED';
  else if (/Ordinance/i.test(t) && e.section === 'act') docKind = 'ORDINANCE';
  else if (e.section === 'circulars') docKind = 'CIRCULAR';
  else if (e.section === 'notifications' || e.section === 'other-authorities') docKind = /\bOrder\b/.test(t) ? 'ORDER' : 'NOTIFICATION';
  else if (/Amendment/i.test(t)) docKind = 'AMENDMENT';
  else if (/\b(Removal of Difficulties|Adaptation of Central Laws)\)?\s*Order/i.test(t)) docKind = 'ORDER';
  else if (/\b(Act|Rules|Regulations|Code|Scheme)\b,?\s*(19|20)\d{2}\.?$/i.test(t)) docKind = 'PRINCIPAL';
  else docKind = 'OTHER';
  const provisionRefs = provisionRefsIn(t);
  let instrumentKey = instrumentKeyFor(e.section, t)?.key ?? null;
  // A notification or circular made under a section of the Code belongs with the Code.
  if (!instrumentKey && provisionRefs.some((r) => !r.startsWith('reg ')) && /Insolvency\s+and\s+Bankr\w*\s+Code|\bIBC\b/i.test(t)) instrumentKey = 'ibc-2016';
  return { docKind, instrumentKey, asAmendedUpto: upto ? parseDmy(upto[1]) : null, provisionRefs };
}

/** Provisions the Section 9 pilot needs first (owner's decisions 6-9, 13 Dec 2026). */
export const PILOT_PROVISIONS: Record<string, string[] | 'ALL'> = {
  'ibc-2016': ['3', '4', '5', '8', '9', '10A', '65'],
  'aaa-rules-2016': 'ALL',
};

/** Whether an entry matters to the Section 9 pilot: the Code and AAA Rules, and notifications under the pilot sections. */
export function isPilot(c: Classified & { title?: string }): boolean {
  if (c.docKind === 'BILL') return false;
  const secs = PILOT_PROVISIONS['ibc-2016'] as string[];
  const named = c.provisionRefs.some((r) => secs.includes(r.replace(/\(.*$/, '')));
  // Commencement of an amending Act (notification under section 1(2) of that Act) decides in-force dates.
  if (c.title && /sub-section\s*\(2\)\s*of\s*section\s*1\b|commencement\s+of\s+(the\s+)?(provisions|sections)/i.test(c.title)) return true;
  // A notification or circular about the Code belongs to the pilot only when it names a pilot section.
  if (c.instrumentKey === 'ibc-2016' && ['NOTIFICATION', 'CIRCULAR', 'ORDER', 'OTHER'].includes(c.docKind)) return named;
  if (c.instrumentKey && c.instrumentKey in PILOT_PROVISIONS) return true;
  return named;
}

/** Where a copy is kept in the library: vault/law/<section>/<year>/<date>-<title>-<hash>.pdf. */
export function lawStorageKey(section: LawSection, listedOn: string, title: string, sha256: string): string {
  return `law/${section}/${listedOn.slice(0, 4)}/${listedOn}-${slug(title).slice(0, 60).replace(/-$/, '')}-${sha256.slice(0, 12)}.pdf`;
}

// ---------------------------------------------------------------------------------------------
// Provisions and the law as on a date
// ---------------------------------------------------------------------------------------------

/** 10 → 1000, 10A → 1001, 10AA → 1027 (after 10Z): orders sections as the Code numbers them. */
export function provisionSortKey(ref: string): number {
  const m = ref.match(/^(\d{1,3})([A-Z]{0,2})$/);
  if (!m) return Number.MAX_SAFE_INTEGER;
  const letters = m[2];
  const extra = letters.length === 0 ? 0 : letters.length === 1 ? letters.charCodeAt(0) - 64 : 26 + (letters.charCodeAt(0) - 64) * 26 + (letters.charCodeAt(1) - 64);
  return Number(m[1]) * 1000 + extra;
}

export interface SplitProvision { ref: string; heading: string; body: string; footnotes?: string[] }

const FOOTNOTE = /^\s*\d{1,2}\s+(Subs|Ins|Omitted|Omit|Added|Inserted|Substituted|Re-?numbered|The\s+words|Vide|Words|Clause|Sub-?section|Section|Proviso|Explanation|Rule|Regulation|Corrected)\b/i;
const PAGE_NO = /^\s*\d{1,3}\s*$/;
const CLAUSE = /^\s*\(\s*[0-9a-zA-Z]{1,5}\s*\)/;

/**
 * Takes the page furniture out of a provision's text: page numbers, and the amendment footnotes
 * ("1 Subs. by Act No. 26 of 2018, sec. 6 ... (w.e.f. 6-6-2018).") that the PDF prints at the foot
 * of each page. The footnotes are kept apart: their "w.e.f." dates help a person confirm when
 * words came into force.
 */
export function separateFootnotes(raw: string): { body: string; footnotes: string[] } {
  const lines = raw.split('\n');
  const keep: string[] = [];
  const footnotes: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (PAGE_NO.test(l)) continue;
    if (!FOOTNOTE.test(l)) { keep.push(l); continue; }
    let acc = l.trim();
    let n = 0;
    while (n < 4 && i + 1 < lines.length && !/\)\s*\.?\s*$/.test(acc) && !FOOTNOTE.test(lines[i + 1]) && !PAGE_NO.test(lines[i + 1]) && !CLAUSE.test(lines[i + 1]) && !/^\s*(?:\d{1,2}\s*\[\s*)?\d{1,3}[A-Z]{0,2}\s*\.\s+[A-Z]/.test(lines[i + 1])) {
      acc += ' ' + lines[++i].trim(); n++;
    }
    footnotes.push(acc.replace(/\s+/g, ' '));
  }
  return { body: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), footnotes };
}

/** A line that starts a form or a schedule: the numbered provisions end there. */
const PART_BREAK = /^[ \t]*(?:FORM[ \t]+(?:No\.?[ \t]*)?\d{1,2}[A-Z]?|(?:THE[ \t]+)?(?:(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH)[ \t]+)?SCHEDULE)[ \t]*$/gim;
function nextBreak(text: string, from: number): number {
  PART_BREAK.lastIndex = from;
  const m = PART_BREAK.exec(text);
  return m ? m.index : text.length;
}

const START = /^[ \t]*(?:\d{1,2}\s*\[\s*)?(\d{1,3}(?: \d{1,2})?[A-Z]{0,2})\s*\.[ \t]+(?:\d{1,2}\s*\[\s*)?([A-Z].*)$/;
const HEAD_END = /^(.{2,250}?)\s*\.\s*\]?\s*(?:[–—-]+\s*(.*))?$/;

/**
 * Splits the text of an Act, rules or regulations into numbered provisions. A provision starts at a
 * line "9. Application for initiation ... by operational" whose heading ends, on that line or the
 * next, with a full stop and an optional dash ("creditor. –"); India Code's "4. Application of this
 * Part.—(1) This Part ..." on one line works too, and so does an inserted one with its footnote mark
 * ("3 [ 10A . Suspension of ..."), and one whose number the PDF splits with a space ("2 39. Power to
 * make rules", read as 239; if 239 would be out of order, as 39). Numbers must rise (with no jump of more than 60), so schedules
 * and stray numbered lines are not taken for sections; amendment footnotes are set apart
 * (separateFootnotes). The text is a machine reading of the PDF: stored UNCONFIRMED until a person
 * checks it.
 */
export function splitProvisions(text: string): SplitProvision[] {
  const lines = text.split('\n');
  const offsets: number[] = [];
  let pos = 0;
  for (const l of lines) { offsets.push(pos); pos += l.length + 1; }
  const starts: { ref: string; heading: string; at: number; bodyAt: number }[] = [];
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(START);
    if (!m || FOOTNOTE.test(lines[i])) continue;
    const inOrder = (r: string) => { const k = provisionSortKey(r); return k > last && !(last >= 0 && k - last > 60_000); };
    const ref = [m[1].replace(' ', ''), m[1].split(' ').pop()!].find(inOrder);
    if (!ref) continue;
    const key = provisionSortKey(ref);
    let head = m[2].trim();
    let h = head.match(HEAD_END);
    let used = 1;
    if ((!h || head.length < 3) && i + 1 < lines.length && !CLAUSE.test(lines[i + 1])) {
      head = `${head} ${lines[i + 1].trim()}`;
      h = head.match(HEAD_END);
      used = 2;
    }
    if (!h) continue;
    const heading = h[1].replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim();
    if (heading.length < 3) continue;
    last = key;
    const restOnLine = h[2]?.trim() ?? '';
    const bodyAt = restOnLine ? offsets[i + used - 1] + lines[i + used - 1].lastIndexOf(restOnLine) : (offsets[i + used] ?? text.length);
    starts.push({ ref, heading, at: offsets[i], bodyAt });
  }
  return starts.map((s, i) => {
    const end = Math.min(i + 1 < starts.length ? starts[i + 1].at : text.length, nextBreak(text, s.bodyAt));
    const { body, footnotes } = separateFootnotes(text.slice(s.bodyAt, end));
    return { ref: s.ref, heading: s.heading, body, footnotes };
  });
}

/** Forms: a line reading "FORM 5", "Form 5" or "FORM No. 5" starts each one; a SCHEDULE line ends the last. */
export function splitForms(text: string): SplitProvision[] {
  const starts: RegExpMatchArray[] = [];
  let last = -1;
  for (const m of text.matchAll(/^[ \t]*FORM[ \t]+(?:No\.?[ \t]*)?(\d{1,2})([A-Z]?)[ \t]*$/gim)) {
    const key = Number(m[1]) * 100 + (m[2] ? m[2].toUpperCase().charCodeAt(0) - 64 : 0);
    if (key <= last) continue;
    last = key;
    starts.push(m);
  }
  return starts.map((m, i) => {
    const bodyAt = m.index! + m[0].length;
    const end = i + 1 < starts.length ? starts[i + 1].index! : (() => { const s = /^[ \t]*(?:THE[ \t]+)?SCHEDULE[ \t]*$/gim; s.lastIndex = bodyAt; return s.exec(text)?.index ?? text.length; })();
    const body = text.slice(bodyAt, end).trim();
    // The form's name is its first line in capitals ("FORM OF DEMAND NOTICE ..."), else its first line.
    const first = body.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 3).slice(0, 6);
    const caps = first.find((l) => l.length > 10 && !/^\(?see\b/i.test(l) && l === l.toUpperCase());
    const heading = (caps ?? first[0] ?? '').replace(/^\d{1,2}\s*\[\s*/, '').replace(/^\(|\)$/g, '');
    return { ref: `Form ${m[1]}${m[2].toUpperCase()}`, heading, body };
  });
}

/**
 * Same words, ignoring how the PDF spaced them ("In solvency", "corporat e") and the footnote
 * numbers, which are renumbered from one consolidation to the next ("3 [ payment ]").
 */
export const wordsKey = (s: string) => s.replace(/\d{1,2}\s*\[/g, '[').replace(/\s+/g, '').toLowerCase();
const sameWords = (a: string, b: string) => wordsKey(a) === wordsKey(b);

export interface Period { from: string; to: string | null; heading: string; body: string; sourceUpto: string; footnotes: string[] }

/**
 * Builds the periods of one provision from successive consolidated versions ("upto" dates, any
 * order). Consecutive versions with the same words are one period. A period starts on its version's
 * "upto" date: the date of the last amendment in it, which is only approximately when the new words
 * came into force; a person confirms each date against the commencement notification.
 * A provision missing from a version ends the period before it.
 */
export function periodsFromConsolidations(versions: { upto: string; provision: SplitProvision | null }[]): Period[] {
  const sorted = [...versions].sort((a, b) => a.upto.localeCompare(b.upto));
  const out: Period[] = [];
  for (const v of sorted) {
    const cur = out[out.length - 1];
    if (!v.provision) { if (cur && cur.to === null) cur.to = v.upto; continue; }
    if (cur && cur.to === null && sameWords(cur.body, v.provision.body)) continue;
    if (cur && cur.to === null) cur.to = v.upto;
    out.push({ from: v.upto, to: null, heading: v.provision.heading, body: v.provision.body, sourceUpto: v.upto, footnotes: v.provision.footnotes ?? [] });
  }
  return out;
}

export interface Dated { inForceFrom: string; inForceTo: string | null }

/** The text in force on a date: from ≤ date < to. Null before the first period or in a gap. */
export function textAsOn<T extends Dated>(texts: T[], date: string): T | null {
  return texts.find((t) => t.inForceFrom <= date && (t.inForceTo === null || date < t.inForceTo)) ?? null;
}

/** Periods that overlap (the database refuses them too); returns the pairs, for a clear message. */
export function overlaps(texts: Dated[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.inForceFrom < (b.inForceTo ?? '9999-12-31') && b.inForceFrom < (a.inForceTo ?? '9999-12-31')) out.push([i, j]);
  }
  return out;
}

/** What a download run would do with an entry, given what the library already holds. */
export function planAction(entry: ListingEntry, held: { sha256: string | null; attempts: number } | undefined, maxAttempts = 3): 'DOWNLOAD' | 'HELD' | 'GAVE_UP' | 'SKIP_HINDI' {
  if (entry.language !== 'en') return 'SKIP_HINDI';
  if (!held) return 'DOWNLOAD';
  if (held.sha256) return 'HELD';
  return held.attempts >= maxAttempts ? 'GAVE_UP' : 'DOWNLOAD';
}

// ---------------------------------------------------------------------------------------------
// Confirming texts (the confirmation screen)
// ---------------------------------------------------------------------------------------------

export interface PeriodRow { id: string; inForceFrom: string; inForceTo: string | null; status: string }

/**
 * Moving the start of one period also moves the end of the period before it, so the periods still
 * meet without a gap or an overlap. Returns the updates in an order the database accepts (the
 * shrinking one first), or the reason it cannot be done. A confirmed period is never moved: reopen
 * it first.
 */
export function planStartChange(periods: PeriodRow[], id: string, newFrom: string): { ok: true; updates: { id: string; inForceFrom?: string; inForceTo?: string }[] } | { ok: false; reason: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newFrom) || Number.isNaN(Date.parse(newFrom))) return { ok: false, reason: 'Give the date as YYYY-MM-DD.' };
  const sorted = [...periods].sort((a, b) => a.inForceFrom.localeCompare(b.inForceFrom));
  const i = sorted.findIndex((p) => p.id === id);
  if (i < 0) return { ok: false, reason: 'No such period for this provision.' };
  const cur = sorted[i];
  const prev = i > 0 ? sorted[i - 1] : null;
  if (newFrom === cur.inForceFrom) return { ok: true, updates: [] };
  if (cur.status === 'CONFIRMED' || prev?.status === 'CONFIRMED') return { ok: false, reason: 'A confirmed period cannot be moved. Reopen it (and the one before it) first.' };
  if (cur.inForceTo !== null && newFrom >= cur.inForceTo) return { ok: false, reason: `The period must start before it ends (${cur.inForceTo}).` };
  if (prev && newFrom <= prev.inForceFrom) return { ok: false, reason: `The period must start after the one before it starts (${prev.inForceFrom}).` };
  if (!prev) return { ok: true, updates: [{ id, inForceFrom: newFrom }] };
  return newFrom < cur.inForceFrom
    ? { ok: true, updates: [{ id: prev.id, inForceTo: newFrom }, { id, inForceFrom: newFrom }] }
    : { ok: true, updates: [{ id, inForceFrom: newFrom }, { id: prev.id, inForceTo: newFrom }] };
}

/** "w.e.f. 04 - 04 - 2021" and "w.r.e.f. 23-11-2017" dates in footnotes, as ISO dates: evidence for the in-force date. */
export function wefDates(footnotes: string): string[] {
  const out: string[] = [];
  for (const m of footnotes.matchAll(/w\s*\.?\s*(?:r\s*\.?\s*)?e\s*\.?\s*f\s*\.?\s*[:,]?\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{4})/gi)) {
    const d = parseDmy(`${m[1]}-${m[2]}-${m[3]}`);
    if (d && !out.includes(d)) out.push(d);
  }
  return out.sort();
}

/**
 * Whether a period can be merged into the one just before it (same law, PDF differences only):
 * there must be one that ends where this one starts, and neither may be confirmed. The database
 * function agi_law_merge_period checks the same and does the merge.
 */
export function canMerge(periods: PeriodRow[], id: string): { ok: true; intoId: string } | { ok: false; reason: string } {
  const cur = periods.find((p) => p.id === id);
  if (!cur) return { ok: false, reason: 'No such period for this provision.' };
  const prev = periods.find((p) => p.inForceTo === cur.inForceFrom);
  if (!prev) return { ok: false, reason: 'There is no period just before this one to merge it into.' };
  if (cur.status === 'CONFIRMED' || prev.status === 'CONFIRMED') return { ok: false, reason: 'A confirmed period cannot be merged. Reopen it first.' };
  return { ok: true, intoId: prev.id };
}
