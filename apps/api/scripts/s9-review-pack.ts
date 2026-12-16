/**
 * Section 9 pilot, step 3: the owner's review pack. Picks about 30 paragraphs from the Supreme Court
 * Section 9 orders and writes one self-contained HTML page with:
 *   - the issue map (each point to confirm or correct);
 *   - each paragraph: order, paragraph number, pages, the text, the suggested role and issue points,
 *     and controls to confirm or correct them, plus "use in the test set?".
 * Answers are kept in the browser and exported as a JSON file for `pnpm s9:review-import`.
 *
 *   pnpm s9:paragraphs            (first: makes paragraphs.json)
 *   pnpm s9:review-pack [-- --out <file.html>] [-- --count 30]
 *
 * The selection is by code, so it can be repeated; no model is used.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { S9_ISSUES, S9_ISSUE_MAP_VERSION, type S9IssueKey } from '../src/caselaw/s9/issue-map';
import { ROLE_LABELS, PARAGRAPH_ROLES, type ParagraphRole } from '../src/caselaw/s9/roles';
import { SPLITTER_VERSION } from '../src/caselaw/s9/paragraphs';
import { checkSection10A, checkThreshold, earliestFilingDate, limitation } from '../src/caselaw/s9/dates';

const arg = (name: string) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const SRC = join(homedir(), 'Documents', 'AG Insolvency', 's9-pilot', 'paragraphs.json');
const OUT = arg('--out') ?? join(homedir(), 'Documents', 'AG Insolvency', 's9-pilot', 's9-review-pack.html');
const COUNT = Number(arg('--count') ?? 30);
const LIB = process.env.CASELAW_LIBRARY_DIR ?? join(homedir(), 'Documents', 'AG Insolvency Library');

interface Para { seq: number; label: string; numbered: boolean; pageFrom: number | null; pageTo: number | null; text: string; role: { role: ParagraphRole; confidence: string; reasons: string[] }; issues: { key: S9IssueKey; score: number; words: string[] }[] }
interface Order { id: string; storageKey: string | null; orderDate: string; subject: string; machineRead: boolean; pageMethod: string; paragraphs: Para[] }

/** How many paragraphs each point gets in a pack of 30; scaled for other sizes. */
const QUOTA: Record<S9IssueKey, number> = { 'pre-existing-dispute': 7, 'demand-notice': 4, 'operational-debt': 4, limitation: 4, default: 3, threshold: 2, 'section-10a': 3, 'abuse-of-process': 3 };
/** Leading cases named in the issue map: picked first when they have a fitting paragraph. */
const LEADING = /Mobilox|Transmission Corporation|Kay Bouvet|S\.S\. Engineers|Consolidated Construction|Macquarie|Surendra Trading|B\.K\. Educational|Sesh Nath|Dena Bank|Ramesh Kymal|Ganesh Benzoplast|Visa Coke|GLS Films|Modern Asset/i;

const shortName = (s: string) => s.replace(/^\s*In the matter of\s*/i, '').replace(/\s*[[(]?\s*(?:Civil Appeal|CIVIL APPEAL|Civil appeal|CIVILAPPEAL|SLP|Writ Petition|Contempt|Diary).*$/s, '').replace(/[,\s]+$/, '').trim();

function pick(orders: Order[]) {
  const seenText = new Set<string>();
  const perOrder = new Map<string, number>();
  const chosen: { order: Order; para: Para; issue: S9IssueKey }[] = [];
  const scale = COUNT / 30;
  for (const issue of S9_ISSUES.map((i) => i.key)) {
    const want = Math.max(1, Math.round(QUOTA[issue] * scale));
    const pool = orders.flatMap((o) => o.paragraphs.map((p) => ({ order: o, para: p })))
      .filter(({ para }) => para.numbered && para.text.length >= 250 && para.text.length <= 4000 && para.issues.some((i) => i.key === issue))
      .map((x) => {
        const hit = x.para.issues.find((i) => i.key === issue)!;
        let score = Math.min(hit.score, 4) + (x.para.issues[0].key === issue ? 2 : 0);
        if (LEADING.test(x.order.subject)) score += 3;
        if (x.para.role.role === 'HOLDING') score += x.para.role.confidence === 'high' ? 3 : 2;
        if (x.para.role.role === 'UNCLEAR' || x.para.role.role === 'OTHER') score -= 2;
        return { ...x, score };
      })
      .sort((a, b) => b.score - a.score);
    const take = (filter: (x: (typeof pool)[number]) => boolean, n: number) => {
      let got = 0;
      for (const x of pool) {
        if (got >= n) break;
        const key = x.para.text.slice(0, 300);
        if (seenText.has(key) || !filter(x) || (perOrder.get(x.order.id) ?? 0) >= 3) continue;
        seenText.add(key); perOrder.set(x.order.id, (perOrder.get(x.order.id) ?? 0) + 1);
        chosen.push({ order: x.order, para: x.para, issue }); got++;
      }
      return got;
    };
    // One slot for a paragraph that is not a holding (argument, quoted case, remark), so the role
    // suggestions get checked too; the rest go to the strongest paragraphs.
    const other = want >= 3 ? take((x) => ['COUNSEL_ARGUMENT', 'QUOTED_CASE', 'PASSING_REMARK', 'FACTS'].includes(x.para.role.role), 1) : 0;
    take(() => true, want - other);
  }
  return chosen;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function html(chosen: ReturnType<typeof pick>, made: string) {
  const issueOptions = S9_ISSUES.map((i) => ({ key: i.key, label: i.label }));
  const items = chosen.map((c, n) => {
    const id = `${c.order.id}:${c.para.seq}`;
    const pdf = c.order.storageKey ? `${pathToFileURL(resolve(LIB, 'vault', c.order.storageKey)).href}${c.para.pageFrom ? `#page=${c.para.pageFrom}` : ''}` : '';
    const pages = c.para.pageFrom ? (c.para.pageFrom === c.para.pageTo ? `p. ${c.para.pageFrom}` : `pp. ${c.para.pageFrom}-${c.para.pageTo}`) : 'page not known';
    const suggestedIssues = c.para.issues.map((i) => i.key);
    return `
<section class="item" data-id="${esc(id)}" data-label="${esc(c.para.label)}" data-role="${c.para.role.role}" data-issues="${esc(suggestedIssues.join(','))}">
  <header><span class="n">${n + 1}</span> <b>${esc(shortName(c.order.subject))}</b> <span class="muted">(SC, ${c.order.orderDate})</span>
  · para <b>${esc(c.para.label)}</b> · ${pages}${pdf ? ` · <a href="${esc(pdf)}" target="_blank">open PDF</a>` : ''}
  ${c.order.machineRead ? '<span class="warn">machine-read text</span>' : ''} <span class="muted">picked for: ${esc(S9_ISSUES.find((i) => i.key === c.issue)!.label)}</span></header>
  <blockquote>${esc(c.para.text)}</blockquote>
  <div class="row"><span class="lbl">Suggested role</span> <b>${esc(ROLE_LABELS[c.para.role.role])}</b> <span class="muted">(${c.para.role.confidence}; ${esc(c.para.role.reasons.join('; '))})</span></div>
  <div class="row"><span class="lbl">Role is</span>
    <label><input type="radio" name="role-${n}" value="ok"> as suggested</label>
    <label><input type="radio" name="role-${n}" value="fix"> other:</label>
    <select data-k="role" disabled><option value="">— correct to —</option>${PARAGRAPH_ROLES.filter((r) => r !== c.para.role.role).map((r) => `<option value="${r}">${esc(ROLE_LABELS[r])}</option>`).join('')}</select></div>
  <div class="row"><span class="lbl">Issue points</span> ${issueOptions.map((o) => `<label class="chk"><input type="checkbox" value="${o.key}"${suggestedIssues.includes(o.key) ? ' checked' : ''}> ${esc(o.label)}</label>`).join(' ')}
    <span class="muted">(ticked = suggested: ${esc(c.para.issues.map((i) => `${i.key}: ${i.words.slice(0, 3).join(', ')}`).join(' | ') || 'none')})</span></div>
  <div class="row"><span class="lbl">Test set?</span>
    <label><input type="radio" name="test-${n}" value="yes"> yes, a good authority on this point</label>
    <label><input type="radio" name="test-${n}" value="no"> no</label>
    <input class="note" data-k="note" placeholder="note (optional): e.g. holding is in para 40, not here"></div>
</section>`;
  }).join('\n');

  const example = {
    threshold: checkThreshold(5_000_000, '2019-12-01', '2020-06-01'),
    s10a: checkSection10A('2020-04-30', '2020-05-11'),
    notice: earliestFilingDate('2024-01-01'),
    lim: limitation('2018-01-01'),
  };
  const map = S9_ISSUES.map((i, n) => `
<section class="issue" data-key="${i.key}">
  <h3>${n + 1}. ${esc(i.label)} <span class="muted">(${esc(i.provisions.join(', '))})</span></h3>
  <p><i>${esc(i.question)}</i></p>
  <ul>${i.ingredients.map((g) => `<li><b>${g.code}</b> ${esc(g.text)}${g.source ? ` <span class="muted">[${esc(g.source)}]</span>` : ''}${g.computed ? ' <span class="tag">computed by code</span>' : ''}</li>`).join('')}</ul>
  <p class="muted">Leading cases to check: ${esc(i.candidateAuthorities.join('; ') || 'none named')}. Key words that find it: ${esc(i.keyWords)}</p>
  <div class="row"><label><input type="radio" name="map-${n}" value="ok"> correct as written</label>
  <label><input type="radio" name="map-${n}" value="fix"> needs change:</label> <input class="note wide" data-k="note" placeholder="what to change, add or remove"></div>
</section>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Section 9 pilot: review pack (${made.slice(0, 10)})</title>
<style>
body{font:15px/1.5 Georgia,'Times New Roman',serif;max-width:1050px;margin:24px auto;padding:0 16px;color:#1d1d1d;background:#fbfaf7}
h1{font-size:24px;margin:0 0 4px} h2{font-size:19px;margin:32px 0 8px;border-bottom:1px solid #ccc} h3{font-size:16px;margin:8px 0}
.muted{color:#6b6b6b;font-size:13px} .warn{background:#fde2c8;padding:1px 6px;border-radius:3px;font-size:12px} .tag{background:#e3ecf7;padding:0 5px;border-radius:3px;font-size:12px}
.item,.issue{background:#fff;border:1px solid #ddd;border-radius:6px;padding:12px 14px;margin:14px 0}
.item.done,.issue.done{border-left:5px solid #3c8d4a} .n{display:inline-block;min-width:24px;background:#333;color:#fff;text-align:center;border-radius:3px;font-size:13px}
blockquote{margin:8px 0;padding:8px 12px;background:#f6f4ee;border-left:3px solid #b9a77a;max-height:260px;overflow:auto;white-space:pre-wrap}
.row{margin:6px 0;font-size:14px} .lbl{display:inline-block;min-width:110px;font-weight:bold} label{margin-right:10px} .chk{display:inline-block;margin:2px 8px 2px 0}
.note{width:420px;font:inherit;font-size:13px;padding:2px 4px} .note.wide{width:560px}
.bar{position:sticky;top:0;background:#fbfaf7;padding:8px 0;border-bottom:1px solid #ccc;z-index:2} button{font:inherit;padding:4px 12px;margin-right:8px}
</style></head><body>
<div class="bar"><b>Section 9 pilot: review pack</b> · <span id="progress"></span> · reviewer <input id="who" placeholder="your name" style="width:140px">
<button id="export">Download answers</button><span class="muted">Answers are saved in this browser as you go.</span></div>
<h1>Section 9 pilot: review pack</h1>
<p class="muted">Made ${esc(made)} by code (splitter ${SPLITTER_VERSION}, issue map ${S9_ISSUE_MAP_VERSION}). Every role and issue point below is a <b>suggestion by keyword rules</b>; no AI model was used. Nothing is treated as correct until you confirm it.</p>
<p>What to do: (A) read the issue map and mark each point "correct" or say what to change; (B) for each paragraph, confirm or correct the role, untick or tick issue points, and say whether it belongs in the test set. Then press <b>Download answers</b> and send the file back. About 30–45 minutes.</p>
<h2>A. The Section 9 issue map</h2>
<p class="muted">Dates, periods and amounts are worked out by code, never by a model. Examples from the code: a Rs 50 lakh default of 01.12.2019 filed on 01.06.2020 meets the threshold by default date (Rs 1 lakh) but not by filing date (Rs 1 crore) — the governing date is shown both ways (TH-2). A default of 30.04.2020 is inside the s.10A period: ${example.s10a.inPeriod ? 'yes' : 'no'}. Notice delivered 01.01.2024: earliest filing ${example.notice.earliestFiling}. Default 01.01.2018: last day to file ${example.lim.lastDay} (${esc(example.lim.working.join(' '))})</p>
${map}
<h2>B. Paragraphs from Supreme Court orders (${chosen.length})</h2>
<p class="muted">Paragraph numbers are the court's own; pages are PDF pages. Text is as stored in the library (from the PDF, not OCR, for all of these). Open the PDF to check a quote.</p>
${items}
<script>
const KEY='s9-review-pack-${made}';
const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const who=document.getElementById('who'); who.value=state.who||''; who.oninput=()=>{state.who=who.value;save();};
function save(){localStorage.setItem(KEY,JSON.stringify(state));progress();}
function progress(){const items=[...document.querySelectorAll('.item,.issue')];let d=0;items.forEach(el=>{const done=el.classList.contains('item')?!!el.querySelector('input[name^="role"]:checked'):!!el.querySelector('input[name^="map"]:checked');el.classList.toggle('done',done);if(done)d++;});document.getElementById('progress').textContent=d+' of '+items.length+' answered';}
document.querySelectorAll('.issue').forEach((el,i)=>{const k='map:'+el.dataset.key;const s=state[k]||{};
  el.querySelectorAll('input[type=radio]').forEach(r=>{r.checked=s.verdict===r.value;r.onchange=()=>{s.verdict=r.value;state[k]=s;save();};});
  const note=el.querySelector('[data-k=note]');note.value=s.note||'';note.oninput=()=>{s.note=note.value;state[k]=s;save();};});
document.querySelectorAll('.item').forEach(el=>{const k='para:'+el.dataset.id;const s=state[k]||{};
  const sel=el.querySelector('select[data-k=role]');
  el.querySelectorAll('input[name^="role"]').forEach(r=>{r.checked=s.roleVerdict===r.value;r.onchange=()=>{s.roleVerdict=r.value;sel.disabled=r.value!=='fix';state[k]=s;save();};});
  sel.disabled=s.roleVerdict!=='fix';sel.value=s.roleFix||'';sel.onchange=()=>{s.roleFix=sel.value;state[k]=s;save();};
  const boxes=[...el.querySelectorAll('input[type=checkbox]')];
  if(s.issues)boxes.forEach(b=>b.checked=s.issues.includes(b.value));
  boxes.forEach(b=>b.onchange=()=>{s.issues=boxes.filter(x=>x.checked).map(x=>x.value);state[k]=s;save();});
  el.querySelectorAll('input[name^="test"]').forEach(r=>{r.checked=s.test===r.value;r.onchange=()=>{s.test=r.value;state[k]=s;save();};});
  const note=el.querySelector('[data-k=note]');note.value=s.note||'';note.oninput=()=>{s.note=note.value;state[k]=s;save();};});
document.getElementById('export').onclick=()=>{
  const out={pack:KEY,issueMap:'${S9_ISSUE_MAP_VERSION}',reviewer:state.who||'',exportedAt:new Date().toISOString(),map:[],paragraphs:[]};
  document.querySelectorAll('.issue').forEach(el=>{const s=state['map:'+el.dataset.key]||{};out.map.push({key:el.dataset.key,verdict:s.verdict||null,note:s.note||''});});
  document.querySelectorAll('.item').forEach(el=>{const s=state['para:'+el.dataset.id]||{};const [caseLawId,seq]=el.dataset.id.split(':');
    const suggested=el.dataset.issues?el.dataset.issues.split(','):[];const issues=s.issues||suggested;
    out.paragraphs.push({caseLawId,seq:+seq,label:el.dataset.label,suggestedRole:el.dataset.role,role:s.roleVerdict==='ok'?el.dataset.role:(s.roleVerdict==='fix'?(s.roleFix||null):null),suggestedIssues:suggested,issues:s.roleVerdict?issues:null,testSet:s.test||null,note:s.note||''});});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{type:'application/json'}));a.download='s9-review-answers-'+new Date().toISOString().slice(0,10)+'.json';a.click();};
progress();
</script>
</body></html>`;
}

const data = JSON.parse(readFileSync(SRC, 'utf8')) as { made: string; orders: Order[] };
const chosen = pick(data.orders);
writeFileSync(OUT, html(chosen, new Date().toISOString().slice(0, 16).replace('T', ' ')));
const byIssue: Record<string, number> = {}; const byRole: Record<string, number> = {};
for (const c of chosen) { byIssue[c.issue] = (byIssue[c.issue] ?? 0) + 1; byRole[c.para.role.role] = (byRole[c.para.role.role] ?? 0) + 1; }
console.log(JSON.stringify({ paragraphs: chosen.length, orders: new Set(chosen.map((c) => c.order.id)).size, byIssue, byRole }));
for (const c of chosen) console.log(`${c.issue.padEnd(21)} ${c.para.role.role.padEnd(16)} ${shortName(c.order.subject).slice(0, 50).padEnd(50)} para ${c.para.label} p.${c.para.pageFrom}`);
console.log(`Written: ${OUT}`);
