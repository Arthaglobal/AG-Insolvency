/**
 * Reading an order's text: which sections of the Code it cites, and whether the PDF was scanned
 * (too little text for its pages) so that it needs OCR. Pure functions, tested in text-rules.test.ts.
 */

/** References to other statutes that must not be counted as sections of the Code. */
const OTHER_ACT = /^\s*(?:,|and|\(\w+\))*\s*(?:of|under)\s+the\s+(?:Limitation Act|Companies Act|Code of Civil Procedure|CPC|Civil Procedure|Indian Penal Code|IPC|Bharatiya|SARFAESI|Securitisation|Recovery of Debts|RDB|RDDBFI|Arbitration|Negotiable Instruments|Income[- ]tax|Indian Contract|Contract Act|Transfer of Property|Specific Relief|Evidence Act|Constitution|Prevention of Money|PMLA|Central Goods|CGST|GST|Real Estate|RERA|Indian Stamp|Stamp Act|Partnership Act|Sale of Goods|Banking Regulation|Reserve Bank|Foreign Exchange|FEMA|SEBI|Securities and Exchange Board|Employees' Provident|EPF|Industrial Disputes Act|Customs|Excise|Electricity Act|Factories Act|Industrial Disputes|Payment of Gratuity|Employees|Provident|General Clauses|Trade Marks|Copyright|Patents|Benami|Black Money|LLP|Limited Liability)/i;
const CODE_REF = /^\s*(?:,|and|\(\w+\))*\s*(?:of|under)\s+the\s+(?:Insolvency and Bankruptcy Code|IBC|I\s*&\s*B Code|Code)\b/i;

/** "7", "10A", "30(2)", "30(2)(b)", "238A" → normalised; null when not a plausible section of the Code. */
export function normaliseSection(raw: string): string | null {
  // Sections of the Code carry at most one capital letter (10A, 12A, 29A, 54A–54P, 240A); sub-sections
  // are short: (2), (2A), (b), (iii). A four-digit "sub-section" is a year.
  const m = raw.replace(/\s+/g, '').match(/^(\d{1,3})([A-Pa-p]?)((?:\((?:\d{1,2}[A-Za-z]?|[a-z]{1,4})\))*)$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n < 1 || n > 255) return null;
  return `${n}${m[2].toUpperCase()}${m[3].toLowerCase()}`;
}

/**
 * Sections of the Code cited in a text, most cited first. A section counts when written as
 * "Section 7", "Sec. 9", "S. 12A", "u/s 29A" or "Sections 7 and 9", unless the words right after it
 * name another statute ("Section 18 of the Limitation Act"). Sub-sections are kept ("30(2)") and
 * also counted toward the main section ("30"), so a search for 30 finds them.
 */
export function sectionsInText(text: string, limit = 12): string[] {
  return [...sectionCounts(text).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true })).slice(0, limit).map(([s]) => s);
}

/** Weighted counts of the Code's sections cited in a text (see sectionsInText for the rules). */
export function sectionCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  // An order that never names the Code (a SEBI or SARFAESI matter listed by IBBI) cites another statute's sections.
  if (!/Insolvency\s+(?:and|&)\s+Bankruptcy\s+Code|\bIBC\b|\bI\s*&\s*B\s+Code\b/i.test(text)) return counts;
  const add = (s: string, w = 1) => counts.set(s, (counts.get(s) ?? 0) + w);
  // A section number tied to another statute anywhere in the order ("Section 13(2) of the SARFAESI
  // Act") makes its bare mentions doubtful; tied to the Code anywhere, it is kept.
  const otherAct = new Set<string>(); const codeRef = new Set<string>();
  const re = /\b(?:sections?|secs?\.?|s\.|u\/s\.?)\s*((?:\d{1,3}[A-Z]{0,2}(?:\s*\(\s*\w{1,4}\s*\))*(?:\s*(?:,|and|&|to|\/|or)\s*)?)+)/gi;
  for (const m of text.matchAll(re)) {
    const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 80);
    const parts = m[1].split(/\s*(?:,|and|&|to|\/|or)\s*/i).map((p) => p.trim()).filter(Boolean);
    const secs = parts.map(normaliseSection).filter((x): x is string => Boolean(x));
    if (OTHER_ACT.test(after)) { for (const x of secs) otherAct.add(x.replace(/\(.*$/, '')); continue; }
    const code = CODE_REF.test(after);
    const weight = code ? 2 : 1;
    for (const s of secs) {
      const main = s.replace(/\(.*$/, '');
      if (code) codeRef.add(main);
      add(s, weight);
      if (main !== s) add(main, weight);
    }
  }
  for (const k of [...counts.keys()]) { const main = k.replace(/\(.*$/, ''); if (otherAct.has(main) && !codeRef.has(main)) counts.delete(k); }
  return counts;
}

/** Definitions and procedural sections cited in almost every order: key only when discussed at length. */
const COMMON = new Set(['3', '5', '60', '238', '239', '240', '242']);

/**
 * The sections an order is mainly about (main sections only, at most `limit`): the provision named
 * in its title first ("application under section 7"), then sections the text cites at least twice
 * (a definition or procedural section at least four times), most cited first.
 */
export function keySections(text: string, subjectSections: string[], limit = 5): string[] {
  const counts = sectionCounts(text);
  const out: string[] = [];
  for (const s of subjectSections.map((x) => x.replace(/\(.*$/, ''))) if (!out.includes(s)) out.push(s);
  const mains = [...counts.entries()].filter(([s]) => !s.includes('('))
    .filter(([s, n]) => n >= (COMMON.has(s) ? 4 : 2))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }));
  for (const [s] of mains) { if (out.length >= limit) break; if (!out.includes(s)) out.push(s); }
  return out.slice(0, limit);
}

/** A PDF whose text averages under 200 characters a page was almost certainly scanned. */
export function looksScanned(chars: number, pages: number): boolean {
  if (pages <= 0) return chars < 200;
  return chars / pages < 200;
}

/** Collapses the whitespace pdf text extraction leaves behind; keeps paragraph breaks. */
export function cleanText(raw: string): string {
  return raw.replace(/\r/g, '').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').replace(/\u0000/g, '').trim();
}

/** The library folder key for an order's PDF: forum/year/date-hash.pdf. */
export function libraryKey(forum: string, orderDate: string, sha256: string): string {
  return `caselaw/${forum}/${orderDate.slice(0, 4)}/${orderDate}-${sha256.slice(0, 16)}.pdf`;
}

/** Bytes to gigabytes, one decimal. */
export const gb = (bytes: number) => Math.round((bytes / 1024 ** 3) * 10) / 10;

/**
 * Joins the cleaned text of each page with a blank line and records where each page starts (a
 * character offset into the joined text), so a search hit can say which page it is on.
 */
export function joinPages(pages: string[]): { text: string; pageStarts: number[] } {
  const pageStarts: number[] = []; let text = '';
  pages.forEach((p, i) => {
    if (i > 0) text += '\n\n';
    pageStarts.push(text.length);
    text += cleanText(p ?? '');
  });
  return { text, pageStarts };
}
