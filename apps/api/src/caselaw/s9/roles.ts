/**
 * Suggests what a paragraph of a judgment is doing (its role), by rules. A suggestion only: the
 * reviewer confirms or corrects every role (decision 7), and an AI suggestion, when one is run, is
 * checked against these rules (decision: "AI suggests, rules check").
 *
 * PASSING_REMARK (obiter) cannot be told reliably from words alone; the rules only flag the phrases
 * that usually introduce one, always at low confidence.
 */

export const PARAGRAPH_ROLES = [
  'HOLDING',          // the court's own ruling or reasoning on a point it decides
  'PASSING_REMARK',   // said by the way; not needed for the decision (obiter)
  'COUNSEL_ARGUMENT', // what counsel argued, as reported by the court
  'FACTS',            // the facts and the history of the proceedings
  'QUOTED_LAW',       // the text of a statute, rule, regulation or notification set out
  'QUOTED_CASE',      // an extract from, or summary of, an earlier judgment
  'OPERATIVE_ORDER',  // the final directions: allowed, dismissed, set aside, costs
  'OTHER',            // cause title, headings, signatures
  'UNCLEAR',          // the rules could not tell
] as const;
export type ParagraphRole = (typeof PARAGRAPH_ROLES)[number];

export const ROLE_LABELS: Record<ParagraphRole, string> = {
  HOLDING: 'Holding (the court\'s ruling)',
  PASSING_REMARK: 'Passing remark (obiter)',
  COUNSEL_ARGUMENT: 'Counsel\'s argument',
  FACTS: 'Facts / history',
  QUOTED_LAW: 'Quoted law (statute, rule)',
  QUOTED_CASE: 'Quoted earlier judgment',
  OPERATIVE_ORDER: 'Operative order',
  OTHER: 'Other (title, heading, signature)',
  UNCLEAR: 'Unclear',
};

export interface RoleSuggestion {
  role: ParagraphRole;
  confidence: 'high' | 'medium' | 'low';
  /** The rules that fired, e.g. "holding: 'we hold'". */
  reasons: string[];
}

export interface ParagraphContext {
  label: string;
  /** seq / (count - 1): 0 at the start of the order, 1 at the end. */
  position: number;
  /** How many paragraphs follow this one (0 for the last). */
  fromEnd: number;
}

interface Rule { role: ParagraphRole; weight: number; re: RegExp; name: string }

const RULES: Rule[] = [
  // Holding: the court speaking in its own voice and deciding.
  { role: 'HOLDING', weight: 3, re: /\bwe (?:therefore |thus |accordingly )?hold\b/i, name: 'we hold' },
  { role: 'HOLDING', weight: 3, re: /\bwe are (?:therefore |thus )?(?:clearly )?of the (?:considered )?(?:view|opinion)\b/i, name: 'we are of the view' },
  { role: 'HOLDING', weight: 3, re: /\bin our (?:considered )?(?:view|opinion)\b/i, name: 'in our view' },
  { role: 'HOLDING', weight: 2, re: /\b(?:it is|it becomes) (?:thus |therefore |now |quite )?clear (?:that|from)\b/i, name: 'it is clear that' },
  { role: 'HOLDING', weight: 2, re: /\bit (?:follows|is evident|is obvious) that\b/i, name: 'it follows that' },
  { role: 'HOLDING', weight: 3, re: /\bwe (?:answer|conclude|find that|find no|are unable to (?:accept|agree)|do not (?:agree|accept)|cannot (?:agree|accept)|reject)\b/i, name: 'we conclude / reject' },
  { role: 'HOLDING', weight: 2, re: /\b(?:cannot be accepted|is (?:wholly )?(?:untenable|unsustainable|without (?:any )?merit)|must (?:therefore )?fail)\b/i, name: 'cannot be accepted' },
  { role: 'HOLDING', weight: 2, re: /\b(?:to sum up|for (?:all )?(?:these|the above|the aforesaid) reasons|in (?:the )?(?:light|view) of the above|this being the (?:position|case)|we must,? therefore)\b/i, name: 'for these reasons' },
  { role: 'HOLDING', weight: 2, re: /\bthe (?:law|position|legal position) (?:is|stands) (?:now |thus )?(?:well[- ])?(?:settled|clear)\b/i, name: 'the law is settled' },
  { role: 'HOLDING', weight: 1, re: /\b(?:all that the adjudicating authority is to see|the adjudicating authority (?:has|is) (?:only )?to (?:see|examine|satisfy))\b/i, name: 'what the Authority must see' },

  // Passing remark (obiter): low weight; a lawyer decides.
  { role: 'PASSING_REMARK', weight: 2, re: /\b(?:incidentally|en passant|we may (?:also )?(?:add|observe|note|mention|point out)|it may (?:also )?be (?:noted|mentioned|observed|pointed out)|we need not|we refrain|without expressing any (?:opinion|view)|(?:is|are) left open|(?:though|although) (?:it is )?not necessary)\b/i, name: 'by-the-way phrase' },

  // Counsel's argument.
  { role: 'COUNSEL_ARGUMENT', weight: 3, re: /\blearned (?:senior |additional )?(?:counsel|advocate|solicitor general|attorney general|amicus)\b[^.]{0,200}\b(?:submit|contend|argu|urg|rel(?:y|ied)|point(?:ed)? out|refer|counter|stress|emphasi)/i, name: 'learned counsel submitted' },
  { role: 'COUNSEL_ARGUMENT', weight: 2, re: /\b(?:it (?:was|is) (?:further )?(?:submitted|contended|argued|urged)|(?:his|her|their) (?:submission|contention|argument) (?:is|was))\b/i, name: 'it was submitted' },
  { role: 'COUNSEL_ARGUMENT', weight: 2, re: /\b(?:Shri|Mr\.|Ms\.|Smt\.|Dr\.)\s+[A-Z][\w.]*(?:\s+[A-Z][\w.]*){0,3},?\s+(?:learned )?(?:senior )?(?:counsel|advocate)\b/, name: 'named counsel' },

  // Facts and history.
  { role: 'FACTS', weight: 2, re: /\b(?:demand notice|notice) dated\b|\b(?:by|vide) (?:an |its |the )?(?:order|judgment) dated\b/i, name: 'notice / order dated' },
  { role: 'FACTS', weight: 1, re: /\b(?:filed|issued|sent|served|raised|executed|entered into|admitted|dismissed|rejected)\b[^.]{0,80}\b(?:on|dated)\s+\d{1,2}/i, name: 'act on a date' },
  { role: 'FACTS', weight: 1, re: /\b(?:the (?:appellant|respondent|corporate debtor|operational creditor)) (?:was|had|is) (?:engaged|incorporated|a company|awarded|supplied|issued)\b/i, name: 'party background' },
  { role: 'FACTS', weight: 2, re: /\bthe (?:brief |relevant |admitted )?facts\b|\baggrieved by\b|\bthe present appeal (?:arises|is directed|raises)\b/i, name: 'facts heading' },

  // Quoted law.
  { role: 'QUOTED_LAW', weight: 3, re: /\b(?:section|sections|rule|regulation|article|clause)\s+[\dA-Z()]+[^.]{0,120}\b(?:reads?|read) as (?:follows|under)\b/i, name: 'section reads as follows' },
  { role: 'QUOTED_LAW', weight: 2, re: /\b(?:Explanation\.?\s*[—–-]|Provided (?:further )?that)\b/, name: 'proviso / explanation' },
  { role: 'QUOTED_LAW', weight: 2, re: /\b(?:are|is) (?:extracted|reproduced|set out) (?:hereunder|below|as under)\b/i, name: 'reproduced below' },

  // Quoted earlier judgment.
  { role: 'QUOTED_CASE', weight: 3, re: /\b(?:this court|the court|it was|the bench)\b[^.]{0,80}\b(?:held|observed|opined)\b[^.]{0,40}(?:as (?:follows|under)|thus)\s*:/i, name: 'held as follows:' },
  { role: 'QUOTED_CASE', weight: 2, re: /\(\d{4}\)\s*\d+\s*SCC\s*\d+|\[\d{4}\]\s*\d+\s*S\.?C\.?R\.?\s*\d+|\d{4}\s*SCC\s*OnLine\s*\w+\s*\d+|AIR\s*\d{4}\s*SC\s*\d+/, name: 'law report citation' },
  { role: 'QUOTED_CASE', weight: 1, re: /\bin\s+[A-Z][\w.&' ]{2,60}\s+v(?:s)?\.?\s+[A-Z][\w.&' ]{2,60}/, name: 'case name' },

  // Operative order.
  { role: 'OPERATIVE_ORDER', weight: 3, re: /\b(?:the )?(?:civil )?(?:appeals?|petitions?|applications?|writ petitions?)\s+(?:is|are|stands?)\s+(?:accordingly\s+|hereby\s+)?(?:allowed|dismissed|disposed of|partly allowed)\b/i, name: 'appeal allowed / dismissed' },
  { role: 'OPERATIVE_ORDER', weight: 3, re: /\bno order as to costs\b|\bpending (?:interlocutory )?applications?(?:,)? if any\b/i, name: 'costs / pending applications' },
  { role: 'OPERATIVE_ORDER', weight: 2, re: /\b(?:impugned (?:judgment|order)[^.]{0,80}\b(?:is|are|stands?) (?:hereby )?(?:set aside|upheld|affirmed|quashed))|\bwe (?:accordingly |therefore )?(?:allow|dismiss|set aside|quash|remand|direct)\b/i, name: 'set aside / we allow' },
];

/** Share of lines that look like statute text: (a), (i), (1), "Provided", "Explanation". */
function statuteLineShare(raw: string): number {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return 0;
  const hits = lines.filter((l) => /^\(?(?:[a-z]{1,2}|[ivx]{1,5}|\d{1,2}[A-Z]?)\)\s|^(?:Provided|Explanation)\b|^\d{1,3}[A-Z]{0,2}\.\s+[A-Z][^.]{2,100}[—–]/.test(l)).length;
  return hits / lines.length;
}

export function suggestRole(text: string, ctx: ParagraphContext, raw = text): RoleSuggestion {
  if (ctx.label === 'head') return { role: 'OTHER', confidence: 'high', reasons: ['cause title (text before paragraph 1)'] };
  if (ctx.label === 'tail') return { role: 'OTHER', confidence: 'high', reasons: ['signature block'] };
  const score = new Map<ParagraphRole, number>();
  const reasons = new Map<ParagraphRole, string[]>();
  const add = (role: ParagraphRole, w: number, why: string) => {
    score.set(role, (score.get(role) ?? 0) + w);
    reasons.set(role, [...(reasons.get(role) ?? []), why]);
  };
  for (const r of RULES) {
    const m = text.match(r.re);
    if (m) add(r.role, r.weight, `${r.name}: "${m[0].slice(0, 60)}"`);
  }
  const share = statuteLineShare(raw);
  if (share >= 0.3) add('QUOTED_LAW', 3, `${Math.round(share * 100)}% of lines look like statute text`);
  // Where the paragraph sits in the order.
  if ((score.get('OPERATIVE_ORDER') ?? 0) > 0) {
    if (ctx.fromEnd <= 2) add('OPERATIVE_ORDER', 2, 'among the last paragraphs');
    else score.set('OPERATIVE_ORDER', (score.get('OPERATIVE_ORDER') ?? 0) - 2);
  }
  if ((score.get('FACTS') ?? 0) > 0 && ctx.position <= 0.35) add('FACTS', 1, 'early in the order');
  if ((score.get('HOLDING') ?? 0) > 0 && ctx.position >= 0.5) add('HOLDING', 1, 'in the later half');
  // The court answering counsel is the court speaking: a holding phrase outweighs a report of argument.
  if ((score.get('HOLDING') ?? 0) >= 3 && (score.get('COUNSEL_ARGUMENT') ?? 0) > 0 && /\b(?:we|this court)\b/i.test(text)) {
    add('HOLDING', 1, 'the court answers the argument');
  }
  const ranked = [...score.entries()].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) {
    if (ctx.position <= 0.25) return { role: 'FACTS', confidence: 'low', reasons: ['no rule fired; early in the order'] };
    return { role: 'UNCLEAR', confidence: 'low', reasons: ['no rule fired'] };
  }
  const [top, topScore] = ranked[0];
  const second = ranked[1]?.[1] ?? 0;
  let confidence: RoleSuggestion['confidence'] = topScore >= 4 && topScore >= second * 2 ? 'high' : topScore >= 3 && topScore > second ? 'medium' : 'low';
  if (top === 'PASSING_REMARK') confidence = 'low';
  const why = [...(reasons.get(top) ?? [])];
  if (ranked[1]) why.push(`also: ${ranked[1][0]} (${ranked[1][1]})`);
  return { role: top, confidence, reasons: why };
}
