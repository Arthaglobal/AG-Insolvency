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
  /** Look for `find` only after these words (to reach the right clause). */
  after?: string;
  /** Look for `find` only before these words. */
  before?: string;
  /** Put the inserted words on a line of their own (a new clause, proviso or Explanation). */
  ownLine?: boolean;
}

export interface ProvisionAmendment {
  ref: string;
  /** The sections of the amending Act that amend this provision (for the note). */
  actSections: string;
  /** In force from (ISO date), from the commencement notification; null when enacted but not yet in force. */
  inForceFrom: string | null;
  steps: AmendStep[];
  /** A new heading, where the Act substitutes the marginal heading. */
  heading?: string;
}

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
export function locate(body: string, step: Pick<AmendStep, 'find' | 'after' | 'before'>): { start: number; end: number } | { problem: string } {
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
  if (hits.length !== 1) return { problem: `"${step.find}" found ${hits.length} times${step.after || step.before ? ' in the part searched' : ''} (needed once)` };
  return { start: map[hits[0]], end: map[hits[0] + needle.length - 1] + 1 };
}

/** Applies the steps in order. Any step that cannot be placed is reported, and the text is not changed by it. */
export function applySteps(body: string, steps: AmendStep[]): { body: string; problems: string[] } {
  let out = body;
  const problems: string[] = [];
  for (const s of steps) {
    const at = locate(out, s);
    if ('problem' in at) { problems.push(`${s.act}: ${at.problem}`); continue; }
    const text = s.text ?? '';
    if (s.op !== 'omit' && !text.trim()) { problems.push(`${s.act}: no new words given`); continue; }
    // A new clause, proviso or Explanation goes on a line of its own, without blank lines around it.
    const lineBefore = (i: number) => i === 0 || out[i - 1] === '\n';
    const piece = s.ownLine ? `${lineBefore(s.op === 'insertBefore' ? at.start : at.end) ? '' : '\n'}${text.trim()}\n` : text;
    if (s.op === 'replace') out = out.slice(0, at.start) + text + out.slice(at.end);
    else if (s.op === 'omit') out = out.slice(0, at.start) + out.slice(at.end);
    else if (s.op === 'insertBefore') out = out.slice(0, at.start) + piece + (s.ownLine ? '' : ' ') + out.slice(at.start);
    else out = out.slice(0, at.end) + (s.ownLine ? '' : ' ') + piece + out.slice(at.end);
  }
  return { body: out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'), problems };
}

/** Steps whose new words are not found verbatim (spaces aside) in the amending Act's own text. */
export function wordsNotInAct(steps: AmendStep[], actText: string): string[] {
  const act = sqOnly(actText);
  return steps.filter((s) => s.text && !act.includes(sqOnly(s.text))).map((s) => s.act);
}
