// Applying an amending Act to the text of a provision (law library, AGI-045).
//
// The amending Act says what to change in words ("in clause (11), the following proviso shall be
// inserted"). A person (or Claude, for a person to check) writes each change down as a step: the
// words in the provision to act on, and the new words. This code then does the editing: it finds
// the words exactly once (ignoring the PDF's stray spaces), refuses the whole provision if any step
// cannot be placed, and checks that every new word was copied verbatim from the amending Act. The
// result is a draft text, UNCONFIRMED until a person checks it against the Act.

export interface AmendStep {
  /** The clause of the amending Act that makes this change, e.g. "3(c)". */
  act: string;
  op: 'replace' | 'insertBefore' | 'insertAfter' | 'omit';
  /** Words in the provision to replace, omit, or insert next to (spaces and line breaks ignored). */
  find: string;
  /** The new words (replace, insert), copied from the amending Act without its outer quotation marks. */
  text?: string;
  /** Or: the new words quoted from the amending Act itself, from these first words to these last words. */
  quote?: Quote;
  /** Look for `find` only after these words (to reach the right clause). */
  after?: string;
  /** Look for `find` only before these words. */
  before?: string;
  /** The span runs from `find` through the first following occurrence of these words (a whole sub-section). */
  through?: string;
  /** The span runs from `find` up to (not including) these words, e.g. the next sub-section; END_OF_TEXT for the end. */
  upTo?: string;
  /** Replace every occurrence of `find` in the part searched (the Act says "wherever they occur"). */
  all?: boolean;
  /** Put the inserted words on a line of their own (a new clause, proviso or Explanation). */
  ownLine?: boolean;
}

/** A passage of the amending Act, from its first words to its last words (inclusive). */
export interface Quote { from: string; to: string }

export interface ProvisionAmendment {
  ref: string;
  /** amend (default): editing steps; substitute: the whole section replaced; insert: a new section; omit: the section omitted. */
  kind?: 'amend' | 'substitute' | 'insert' | 'omit';
  /** For substitute and insert: the new section, quoted from the Act (its number is kept). */
  body?: Quote;
  /** The sections of the amending Act that amend this provision (for the note). */
  actSections: string;
  /** In force from (ISO date), from the commencement notification; null when enacted but not yet in force. */
  inForceFrom: string | null;
  steps?: AmendStep[];
  /** A new heading, where the Act substitutes the marginal heading. */
  heading?: string;
  /** A part of the amendment to this provision that is not yet in force (written in the note). */
  pending?: string;
  /** When the steps were written down (dd.mm.yyyy), if not the day the Act's file was written. */
  drafted?: string;
}

/** Stands for the end of the provision's text, as `find` (insertAfter) or `upTo`. */
export const END_OF_TEXT = 'END_OF_TEXT';

export interface AmendingAct {
  /** The amending Act's title as listed in the library (law_documents.title). */
  title: string;
  /** Commencement: notification and date, for the note on each period. */
  commencement: string;
  provisions: ProvisionAmendment[];
}

/** Quotation marks and dashes as one form each, for comparing words. */
function normChar(c: string): string {
  if (c === '–' || c === '—' || c === '‐' || c === '−') return '-';
  return c;
}

/** The text without whitespace, with a map from each kept character to its place in the original. */
export function squeeze(s: string): { sq: string; map: number[] } {
  let sq = '';
  const map: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (/\s/.test(s[i])) continue;
    sq += normChar(s[i]);
    map.push(i);
  }
  return { sq, map };
}
const sqOnly = (s: string) => squeeze(s).sq;

function occurrences(hay: string, needle: string, from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = hay.indexOf(needle, from); i >= 0 && i + needle.length <= to; i = hay.indexOf(needle, i + 1)) out.push(i);
  return out;
}

/** Where `find` stands in `body` (original indices, end exclusive), or why it cannot be placed. */
export function locate(body: string, step: Pick<AmendStep, 'find' | 'after' | 'before' | 'through' | 'all' | 'upTo'>): { start: number; end: number } | { problem: string } {
  if (step.find === END_OF_TEXT) { const e = body.trimEnd().length; return { start: e, end: e }; }
  const { sq, map } = squeeze(body);
  let from = 0;
  let to = sq.length;
  if (step.after) {
    const a = occurrences(sq, sqOnly(step.after), 0, sq.length);
    if (a.length !== 1) return { problem: `"${step.after}" found ${a.length} times (needed once)` };
    from = a[0] + sqOnly(step.after).length;
  }
  if (step.before) {
    const b = occurrences(sq, sqOnly(step.before), from, sq.length);
    if (b.length < 1) return { problem: `"${step.before}" not found after the starting point` };
    to = b[0];
  }
  const needle = sqOnly(step.find);
  if (!needle) return { problem: 'nothing to find' };
  const hits = occurrences(sq, needle, from, to);
  if (step.through && hits.length === 1) {
    const z = sqOnly(step.through);
    const e = sq.indexOf(z, hits[0] + needle.length);
    if (e < 0 || e + z.length > to) return { problem: `"${step.through}" not found after "${step.find}"` };
    return { start: map[hits[0]], end: map[e + z.length - 1] + 1 };
  }
  if (step.upTo && hits.length === 1) {
    if (step.upTo === END_OF_TEXT) return { start: map[hits[0]], end: body.trimEnd().length };
    const z = sqOnly(step.upTo);
    const e = sq.indexOf(z, hits[0] + needle.length);
    if (e < 0) return { problem: `"${step.upTo}" not found after "${step.find}"` };
    return { start: map[hits[0]], end: map[e] };
  }
  if (hits.length !== 1) return { problem: `"${step.find}" found ${hits.length} times${step.after || step.before ? ' in the part searched' : ''} (needed once)` };
  return { start: map[hits[0]], end: map[hits[0] + needle.length - 1] + 1 };
}

/** Applies the steps in order. Any step that cannot be placed is reported, and the text is not changed by it. */
export function applySteps(body: string, steps: AmendStep[]): { body: string; problems: string[] } {
  let out = body;
  const problems: string[] = [];
  for (const s of steps) {
    if (s.all) {
      // Every occurrence in the part searched, last first so that earlier places do not move.

      const { sq, map } = squeeze(out);
      let from = 0; let to = sq.length;
      if (s.after) { const a = occurrences(sq, sqOnly(s.after), 0, sq.length); if (a.length !== 1) { problems.push(`${s.act}: "${s.after}" found ${a.length} times (needed once)`); continue; } from = a[0] + sqOnly(s.after).length; }
      if (s.before) { const b = occurrences(sq, sqOnly(s.before), from, sq.length); if (!b.length) { problems.push(`${s.act}: "${s.before}" not found`); continue; } to = b[0]; }
      const needle = sqOnly(s.find);
      const hits = occurrences(sq, needle, from, to);
      if (!hits.length) { problems.push(`${s.act}: "${s.find}" not found`); continue; }
      for (const h of hits.reverse()) { out = out.slice(0, map[h]) + (s.op === 'omit' ? '' : (s.text ?? '')) + out.slice(map[h + needle.length - 1] + 1); }
      continue;
    }
    const at = locate(out, s);
    if ('problem' in at) { problems.push(`${s.act}: ${at.problem}`); continue; }
    const text = s.text ?? '';
    if (s.op !== 'omit' && !text.trim()) { problems.push(`${s.act}: no new words given`); continue; }
    // A new clause, proviso or Explanation goes on a line of its own, without blank lines around it.
    const lineBefore = (i: number) => i === 0 || out[i - 1] === '\n';
    const piece = s.ownLine ? `${lineBefore(s.op === 'insertBefore' ? at.start : at.end) ? '' : '\n'}${text.trim()}\n` : text;
    if (s.op === 'replace') out = out.slice(0, at.start) + (s.upTo ? `${text.trim()}\n` : text) + out.slice(at.end);
    else if (s.op === 'omit') out = out.slice(0, at.start) + out.slice(at.end);
    else if (s.op === 'insertBefore') out = out.slice(0, at.start) + piece + (s.ownLine ? '' : ' ') + out.slice(at.start);
    else if (s.find === END_OF_TEXT) out = `${out.slice(0, at.end)}\n${text.trim()}${out.slice(at.end)}`;
    else out = out.slice(0, at.end) + (s.ownLine ? '' : ' ') + piece + out.slice(at.end);
  }
  return { body: out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'), problems };
}

/** Steps whose new words are not found verbatim (spaces aside) in the amending Act's own text. */
export function wordsNotInAct(steps: AmendStep[], actText: string): string[] {
  const act = sqOnly(actText);
  return steps.filter((s) => s.text && !s.quote && !act.includes(sqOnly(s.text))).map((s) => s.act);
}

/**
 * A passage of the amending Act: from the first words to the last (spaces ignored), as the Gazette
 * prints it, without the Act's outer quotation marks, and with "( 1 )" written "(1)".
 */
export function quoteFromAct(actText: string, q: Quote): string | { problem: string } {
  const { sq, map } = squeeze(actText);
  const a = sqOnly(q.from);
  const starts = occurrences(sq, a, 0, sq.length);
  if (starts.length !== 1) return { problem: `quote start "${q.from}" found ${starts.length} times in the Act (needed once)` };
  const z = sqOnly(q.to);
  const end = sq.indexOf(z, starts[0]);
  if (end < 0) return { problem: `quote end "${q.to}" not found after "${q.from}"` };
  let s = actText.slice(map[starts[0]], map[end + z.length - 1] + 1);
  s = s.replace(/^[\s“‘"']+/, '').replace(/[\s”’"']+$/, '');
  s = s.replace(/\(\s*([0-9A-Za-z]{1,6})\s*\)/g, '($1)').replace(/(\d[A-Z]?) \.(?=\s)/g, '$1.').replace(/ \. ([–—-])/g, '.$1').replace(/ ,/g, ',');
  return s.trim();
}

/** Fills in the steps' and body's quoted words from the Act; reports quotes that cannot be found. */
export function resolveQuotes(p: ProvisionAmendment, actText: string): { steps: AmendStep[]; body: string | null; problems: string[] } {
  const problems: string[] = [];
  const steps = (p.steps ?? []).map((s) => {
    if (!s.quote) return s;
    const q = quoteFromAct(actText, s.quote);
    if (typeof q !== 'string') { problems.push(`${s.act}: ${q.problem}`); return s; }
    return { ...s, text: q };
  });
  let body: string | null = null;
  if (p.body) {
    const q = quoteFromAct(actText, p.body);
    if (typeof q !== 'string') problems.push(`body: ${q.problem}`); else body = q;
  }
  return { steps, body, problems };
}

export type Draft =
  | { action: 'note'; line: string }
  | { action: 'period'; body: string; omitted: boolean; changes: string }
  | { action: 'refuse'; why: string };

/** One line per change, for the note on the new period. */
function describe(steps: AmendStep[]): string {
  return steps.map((s) => {
    const w = s.text ?? s.find;
    const verb = s.op === 'replace' ? 'substitutes' : s.op === 'omit' ? 'omits' : 'inserts';
    return `${s.act} ${verb} "${w.slice(0, 80).replace(/\s+/g, ' ')}${w.length > 80 ? '…' : ''}"`;
  }).join(' | ');
}

/** A substituted or inserted section as the Act prints it, without its own number ("12A. "). */
export function withoutNumber(ref: string, body: string): string {
  const esc = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return body.replace(new RegExp(`^${esc}\\s*\\.\\s*`), '').trim();
}

/**
 * What the amending Act does to one provision, worked out without touching the database: a note
 * (not yet in force), a new period's words, or the reason it cannot be done. `openBody` is the
 * provision's words now (null when the library has no such provision).
 */
export function draftAmendment(p: ProvisionAmendment, openBody: string | null, actText: string, how: string, commencement: string): Draft {
  const kind = p.kind ?? 'amend';
  if (p.inForceFrom === null) {
    if (openBody === null) return { action: 'refuse', why: 'not yet in force, and no text of this provision is held to note it on' };
    return { action: 'note', line: `Amended by ${how}, which is not yet in force (not among the provisions notified by ${commencement}).` };
  }
  if (kind === 'insert' && openBody !== null) return { action: 'refuse', why: 'the Act inserts this section, but the library already holds a text of it' };
  if (kind !== 'insert' && openBody === null) return { action: 'refuse', why: 'no text of this provision is held' };
  if (kind === 'omit') return { action: 'period', body: `[Omitted by ${how}.]`, omitted: true, changes: `${p.actSections} omits the section` };
  const r = resolveQuotes(p, actText);
  if (r.problems.length) return { action: 'refuse', why: r.problems.join('; ') };
  if (kind === 'substitute' || kind === 'insert') {
    if (!r.body) return { action: 'refuse', why: 'no words of the new section given' };
    return { action: 'period', body: withoutNumber(p.ref, r.body), omitted: false, changes: `${p.actSections} ${kind === 'insert' ? 'inserts' : 'substitutes'} the section` };
  }
  const bad = wordsNotInAct(r.steps, actText);
  if (bad.length) return { action: 'refuse', why: `new words of ${bad.join(', ')} not found verbatim in the Act` };
  const a = applySteps(openBody!, r.steps);
  if (a.problems.length) return { action: 'refuse', why: a.problems.join('; ') };
  const pend = p.pending ? `\nNot yet in force: ${p.pending}` : '';
  return { action: 'period', body: a.body, omitted: false, changes: describe(r.steps) + pend };
}
