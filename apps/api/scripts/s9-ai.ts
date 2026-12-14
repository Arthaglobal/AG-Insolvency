/**
 * Section 9 pilot: AI suggestions of paragraph roles and issue points (a PAID run).
 *
 *   pnpm s9:ai                         estimate only: no API call. Reads the paragraphs from the last
 *                                      `pnpm s9:paragraphs` result and prints the expected cost.
 *   pnpm s9:ai -- --run --orders 3     calls the model for the first 3 orders (for measuring cost).
 *                                      Needs: the migration applied, the paragraphs stored, the route
 *                                      switched on in ai_route_settings (the owner's approval), and
 *                                      ANTHROPIC_API_KEY or an `ant auth login` profile.
 *
 * The model and effort are read from ai_route_settings; every answer is stored as a suggestion with
 * the model that answered, the effort, the tokens and the time. Nothing is confirmed by this script.
 */
import Anthropic from '@anthropic-ai/sdk';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { batches, compareWithRules, estimateCost, PRICES, S9_AI_ROUTE, S9_PROMPT_VERSION, suggestWithModel } from '../src/caselaw/s9/ai-tagger';
import type { ParagraphRole } from '../src/caselaw/s9/roles';

const arg = (name: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const RUN = process.argv.includes('--run');
const ORDERS = Number(arg('--orders') ?? (RUN ? 3 : 1000));
const SKIP = (l: string) => l === 'head' || l === 'tail';

async function estimate() {
  const file = join(homedir(), 'Documents', 'AG Insolvency', 's9-pilot', 'paragraphs.json');
  const data = JSON.parse(readFileSync(file, 'utf8')) as { orders: { subject: string; paragraphs: { label: string; text: string }[] }[] };
  const orders = data.orders.slice(0, ORDERS).map((o) => ({ paras: o.paragraphs.filter((p) => !SKIP(p.label)).map((p) => ({ label: p.label, text: p.text })) }));
  for (const model of Object.keys(PRICES)) console.log(JSON.stringify(estimateCost(model, orders)));
  console.log(`Estimate for ${orders.length} orders, from ${file}. No API call was made.`);
}

async function run() {
  const prisma = new PrismaClient();
  const setting = await prisma.aiRouteSetting.findUnique({ where: { route: S9_AI_ROUTE } });
  if (!setting) throw new Error(`No settings row for ${S9_AI_ROUTE}: apply migration 20261214200000_s9_paragraphs first.`);
  if (!setting.enabled) throw new Error(`${S9_AI_ROUTE} is switched off. The owner switches it on (ai_route_settings.enabled) to approve a paid run.`);
  const client = new Anthropic();
  const orders: { id: string; subject: string; order_date: Date }[] = await prisma.$queryRawUnsafe(`
    select c.id, c.subject, c.order_date from case_laws c
     where exists (select 1 from case_law_paragraphs p where p.case_law_id = c.id)
     order by c.order_date limit ${Math.max(1, Math.floor(ORDERS))}`);
  let inTok = 0; let outTok = 0; let paragraphs = 0;
  for (const o of orders) {
    const paras = await prisma.caseLawParagraph.findMany({ where: { caseLawId: o.id, splitterVersion: { not: 'superseded' } }, orderBy: { seq: 'asc' }, include: { suggestions: { where: { source: 'RULES' }, orderBy: { createdAt: 'desc' }, take: 1 } } });
    const byLabel = new Map(paras.map((p) => [p.label, p]));
    for (const b of batches(paras.filter((p) => !SKIP(p.label)).map((p) => ({ label: p.label, text: p.text })))) {
      const r = await suggestWithModel(client, setting, { subject: o.subject.trim(), orderDate: o.order_date.toISOString().slice(0, 10) }, b);
      inTok += r.inputTokens; outTok += r.outputTokens;
      if (r.problems.length) console.log(`${o.subject.slice(15, 60)}: ${r.problems.join('; ')}`);
      for (const a of r.answer?.paragraphs ?? []) {
        const p = byLabel.get(a.label); if (!p) continue;
        const rules = p.suggestions[0];
        const differs = rules ? compareWithRules({ role: a.role as ParagraphRole, issues: a.issues }, { role: rules.role as ParagraphRole, issues: rules.issues }) : [];
        await prisma.caseLawParagraphSuggestion.create({ data: {
          paragraphId: p.id, source: 'AI', role: a.role, confidence: a.confidence, reasons: [a.note, ...differs.map((d) => `differs from rules: ${d}`)],
          issues: a.issues, version: S9_PROMPT_VERSION, modelId: r.modelId, effort: r.effort, inputTokens: r.inputTokens, outputTokens: r.outputTokens, createdAt: r.at,
        } });
        paragraphs++;
      }
    }
  }
  const price = PRICES[setting.modelId];
  const usd = price ? (inTok * price.input + outTok * price.output) / 1e6 : NaN;
  console.log(JSON.stringify({ route: S9_AI_ROUTE, model: setting.modelId, effort: setting.effort, orders: orders.length, paragraphs, inputTokens: inTok, outputTokens: outTok, usdAtListPrice: Math.round(usd * 100) / 100, usdPerParagraph: paragraphs ? Math.round((usd / paragraphs) * 10000) / 10000 : null }));
  await prisma.$disconnect();
}

(RUN ? run() : estimate()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
