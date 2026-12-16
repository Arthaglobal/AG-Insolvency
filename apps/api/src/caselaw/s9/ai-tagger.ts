/**
 * AI suggestion of paragraph roles and issue points (Section 9 pilot, step 2: "AI suggests, rules
 * check"). Model policy:
 *  - the model ID and effort come from ai_route_settings (rule 3), never from code;
 *  - every answer is stored as a SUGGESTION with the model that answered, the effort and the time (rule 2);
 *  - nothing here produces a date, amount or other statutory figure (rule 1);
 *  - the route is off (enabled = false) until the owner approves a paid run, and a cost estimate comes first.
 *
 * The model answers in a fixed JSON shape; the answer is then checked by code (validateAnswer) and
 * compared with the rules' suggestion (compareWithRules) so the reviewer sees where the two differ.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import { S9_ISSUES, S9_ISSUE_KEYS } from './issue-map';
import { PARAGRAPH_ROLES, ROLE_LABELS, type ParagraphRole } from './roles';

export const S9_AI_ROUTE = 'caselaw.s9-paragraph-roles';
export const S9_PROMPT_VERSION = 's9-ai-prompt-1';

export interface RouteSetting { route: string; modelId: string; effort: string; maxTokens: number; enabled: boolean }

/** USD per million tokens, for the estimate only (Anthropic list prices, Dec 2026). */
export const PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-fable-5-2': { input: 8, output: 40 },
};

const ROLES_FOR_MODEL = PARAGRAPH_ROLES.filter((r) => r !== 'UNCLEAR');

export const AnswerSchema = z.object({
  paragraphs: z.array(z.object({
    label: z.string(),
    role: z.enum(PARAGRAPH_ROLES),
    issues: z.array(z.enum(S9_ISSUE_KEYS as [string, ...string[]])),
    confidence: z.enum(['high', 'medium', 'low']),
    note: z.string(),
  })),
});
export type Answer = z.infer<typeof AnswerSchema>;

/** Stable instructions (cached between requests): roles, issue points, how to answer. */
export function systemPrompt(): string {
  const roles = ROLES_FOR_MODEL.map((r) => `- ${r}: ${ROLE_LABELS[r]}`).join('\n');
  const issues = S9_ISSUES.map((i) => `- ${i.key}: ${i.label}. ${i.question}`).join('\n');
  return `You help a Chartered Accountant review Indian Supreme Court judgments under the Insolvency and Bankruptcy Code, 2016, for a reply to an operational creditor's Section 9 application.

For each paragraph you are given, say what the paragraph is doing (its role) and which Section 9 issue points it actually discusses. Your answer is a suggestion that a person will check; say so in the note when you are unsure.

Roles:
${roles}
- UNCLEAR: you cannot tell.

Guidance on roles:
- HOLDING is the court's own reasoning or ruling on a point it decides. A paragraph that reports what counsel argued is COUNSEL_ARGUMENT even if it is well put. An extract from an earlier judgment is QUOTED_CASE, even when this court relies on it; the paragraph where the court applies it is HOLDING.
- PASSING_REMARK is something the court says that was not needed for its decision. Use it only when the paragraph shows that (for example "we need not decide", "it may be noted", a point left open).
- QUOTED_LAW is the text of a statute, rule, regulation or notification set out in the judgment.
- OPERATIVE_ORDER is the final direction (allowed, dismissed, set aside, costs, pending applications).

Section 9 issue points (use only these keys, and only when the paragraph discusses the point, not when a word merely appears):
${issues}

Answer for every paragraph, using its label exactly as given. In "note" give one short sentence on why, quoting at most a few words from the paragraph. Do not state dates, amounts or periods that are not in the paragraph.`;
}

export interface ParagraphIn { label: string; text: string }

export function userPrompt(order: { subject: string; orderDate: string }, paras: ParagraphIn[]): string {
  const body = paras.map((p) => `<paragraph label="${p.label}">\n${p.text}\n</paragraph>`).join('\n');
  return `Judgment: ${order.subject} (${order.orderDate}).\n\n${body}`;
}

/** Splits an order's paragraphs into requests of at most `maxChars` characters of text. */
export function batches(paras: ParagraphIn[], maxChars = 60_000): ParagraphIn[][] {
  const out: ParagraphIn[][] = []; let cur: ParagraphIn[] = []; let size = 0;
  for (const p of paras) {
    if (cur.length && size + p.text.length > maxChars) { out.push(cur); cur = []; size = 0; }
    cur.push(p); size += p.text.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Cost estimate without calling the API: about 3.5 characters a token for this English legal text,
 * and an allowance per paragraph for the answer and the model's thinking. Measure on a few orders
 * before trusting it (model policy rule 4).
 */
export function estimateCost(modelId: string, orders: { paras: ParagraphIn[] }[], outputTokensPerParagraph = 150) {
  const price = PRICES[modelId];
  if (!price) throw new Error(`No price recorded for ${modelId}.`);
  const sys = Math.ceil(systemPrompt().length / 3.5);
  let input = 0; let output = 0; let requests = 0;
  for (const o of orders) {
    for (const b of batches(o.paras)) {
      requests++;
      input += sys + Math.ceil(b.reduce((n, p) => n + p.text.length + 40, 200) / 3.5);
      output += b.length * outputTokensPerParagraph;
    }
  }
  const usd = (input * price.input + output * price.output) / 1e6;
  return { modelId, requests, inputTokens: input, outputTokens: output, usd: Math.round(usd * 100) / 100 };
}

/** Code check of the model's answer: every label answered once, nothing invented. */
export function validateAnswer(answer: Answer, labels: string[]): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const want = new Set(labels); const seen = new Set<string>();
  for (const p of answer.paragraphs) {
    if (!want.has(p.label)) problems.push(`answer for a label not asked: ${p.label}`);
    if (seen.has(p.label)) problems.push(`label answered twice: ${p.label}`);
    seen.add(p.label);
    if (/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|(?:rs\.?|₹)\s*\d/i.test(p.note)) problems.push(`note for ${p.label} states a date or amount`);
  }
  for (const l of labels) if (!seen.has(l)) problems.push(`no answer for ${l}`);
  return { ok: problems.length === 0, problems };
}

/** Where the model and the rules disagree, for the reviewer to look at first. */
export function compareWithRules(ai: { role: ParagraphRole; issues: string[] }, rules: { role: ParagraphRole; issues: string[] }): string[] {
  const out: string[] = [];
  if (ai.role !== rules.role && rules.role !== 'UNCLEAR') out.push(`role: AI ${ai.role}, rules ${rules.role}`);
  const onlyAi = ai.issues.filter((i) => !rules.issues.includes(i));
  const onlyRules = rules.issues.filter((i) => !ai.issues.includes(i));
  if (onlyAi.length) out.push(`issues only AI: ${onlyAi.join(', ')}`);
  if (onlyRules.length) out.push(`issues only rules: ${onlyRules.join(', ')}`);
  return out;
}

export interface AiResult {
  answer: Answer | null;
  /** The model that answered, as the API reported it. */
  modelId: string;
  effort: string;
  at: Date;
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
  problems: string[];
}

/**
 * One request to the model for one batch of paragraphs. The caller must have checked that the route
 * is enabled and that the owner approved the run; this function only refuses a disabled route.
 */
export async function suggestWithModel(client: Anthropic, setting: RouteSetting, order: { subject: string; orderDate: string }, paras: ParagraphIn[]): Promise<AiResult> {
  if (!setting.enabled) throw new Error(`AI route ${setting.route} is switched off (ai_route_settings.enabled = false).`);
  const at = new Date();
  const response = await client.messages.parse({
    model: setting.modelId,
    max_tokens: setting.maxTokens,
    thinking: { type: 'adaptive' },
    output_config: { effort: setting.effort as 'low' | 'medium' | 'high' | 'xhigh' | 'max', format: zodOutputFormat(AnswerSchema) },
    system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userPrompt(order, paras) }],
  });
  const base = { modelId: response.model, effort: setting.effort, at, inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0), outputTokens: response.usage.output_tokens, stopReason: response.stop_reason ?? null };
  if (response.stop_reason === 'refusal') return { ...base, answer: null, problems: ['the model declined to answer'] };
  if (response.stop_reason === 'max_tokens') return { ...base, answer: null, problems: ['the answer was cut off (max_tokens)'] };
  const answer = response.parsed_output ?? null;
  if (!answer) return { ...base, answer: null, problems: ['the answer could not be read as JSON'] };
  const v = validateAnswer(answer, paras.map((p) => p.label));
  return { ...base, answer, problems: v.problems };
}
