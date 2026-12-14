/**
 * Section 9 pilot: reads the owner's answers from the review pack ("Download answers") into
 * case_law_paragraphs. A paragraph whose role and issue points were accepted as suggested becomes
 * CONFIRMED; one that was changed becomes CORRECTED. Unanswered paragraphs are left SUGGESTED.
 *
 *   pnpm s9:review-import -- <answers.json>            shows what would change; writes nothing
 *   pnpm s9:review-import -- <answers.json> --write    stores the answers
 *
 * Each paragraph is matched by order and position and checked against its label, so answers are
 * never applied to a paragraph that a later split has moved. The issue-map verdicts are printed for
 * the developer to carry into caselaw/s9/issue-map.ts (the map lives in code).
 */
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { PARAGRAPH_ROLES } from '../src/caselaw/s9/roles';
import { S9_ISSUE_KEYS } from '../src/caselaw/s9/issue-map';

interface Answers {
  pack: string; reviewer: string; exportedAt: string;
  map: { key: string; verdict: 'ok' | 'fix' | null; note: string }[];
  paragraphs: { caseLawId: string; seq: number; label: string; suggestedRole: string; role: string | null; suggestedIssues: string[]; issues: string[] | null; testSet: 'yes' | 'no' | null; note: string }[];
}

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
const WRITE = process.argv.includes('--write');

export function decide(p: Answers['paragraphs'][number]): { status: 'CONFIRMED' | 'CORRECTED'; role: string; issues: string[] } | null {
  if (!p.role) return null;
  if (!(PARAGRAPH_ROLES as readonly string[]).includes(p.role)) throw new Error(`Unknown role ${p.role}`);
  const issues = [...(p.issues ?? p.suggestedIssues)].sort();
  for (const i of issues) if (!S9_ISSUE_KEYS.includes(i as never)) throw new Error(`Unknown issue ${i}`);
  const same = p.role === p.suggestedRole && issues.join() === [...p.suggestedIssues].sort().join();
  return { status: same ? 'CONFIRMED' : 'CORRECTED', role: p.role, issues };
}

async function main() {
  if (!file) throw new Error('Give the answers file: pnpm s9:review-import -- <answers.json> [--write]');
  const a = JSON.parse(readFileSync(file, 'utf8')) as Answers;
  if (!a.reviewer.trim()) throw new Error('The answers carry no reviewer name; fill it in at the top of the pack and download again.');
  console.log(`Answers from ${a.reviewer}, exported ${a.exportedAt} (${a.pack}).`);
  for (const m of a.map) console.log(`issue map ${m.key}: ${m.verdict ?? 'not answered'}${m.note ? ` — ${m.note}` : ''}`);
  const prisma = new PrismaClient();
  let done = 0; let skipped = 0;
  for (const p of a.paragraphs) {
    const d = decide(p);
    if (!d && p.testSet === null && !p.note) { skipped++; continue; }
    const row = await prisma.caseLawParagraph.findUnique({ where: { caseLawId_seq: { caseLawId: p.caseLawId, seq: p.seq } } });
    if (!row || row.label !== p.label) { console.log(`NOT APPLIED ${p.caseLawId}:${p.seq} (para ${p.label}): the stored paragraph is ${row ? `para ${row.label}` : 'missing'}.`); continue; }
    console.log(`${WRITE ? 'store' : 'would store'} para ${p.label} of ${p.caseLawId.slice(0, 8)}: ${d ? `${d.status} ${d.role} [${d.issues.join(', ')}]` : 'note only'}${p.testSet ? `, test set: ${p.testSet}` : ''}`);
    if (WRITE) {
      await prisma.caseLawParagraph.update({ where: { id: row.id }, data: {
        ...(d ? { reviewStatus: d.status, role: d.role, issues: d.issues } : {}),
        inTestSet: p.testSet === null ? undefined : p.testSet === 'yes',
        reviewNote: p.note || undefined, reviewedBy: a.reviewer.trim(), reviewedAt: new Date(a.exportedAt),
      } });
    }
    done++;
  }
  console.log(`${done} paragraphs ${WRITE ? 'stored' : 'to store (dry run; add --write)'}; ${skipped} not answered.`);
  await prisma.$disconnect();
}

if (require.main === module) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
