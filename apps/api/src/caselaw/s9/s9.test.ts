import { describe, expect, it } from 'vitest';
import { batches, compareWithRules, estimateCost, systemPrompt, validateAnswer } from './ai-tagger';
import { addYears, checkSection10A, checkThreshold, earliestFilingDate, filedTooEarly, limitation, thresholdOn } from './dates';
import { S9_ISSUES, suggestS9Issues } from './issue-map';
import { pageAt, pageStartsByAnchors, pageStartsFromBreaks, pageStartsFromPageTexts, quoteFound, readable, splitParagraphs } from './paragraphs';
import { suggestRole } from './roles';
import { cleanText } from '../text-rules';

describe('Section 9 dates and amounts (code, not a model)', () => {
  it('threshold: Rs 1 lakh before 24.03.2020, Rs 1 crore from that day', () => {
    expect(thresholdOn('2020-03-23')).toBe(100_000);
    expect(thresholdOn('2020-03-24')).toBe(10_000_000);
    const c = checkThreshold(5_000_000, '2019-12-01', '2020-06-01');
    expect(c.byDefaultDate.met).toBe(true);
    expect(c.byFilingDate.met).toBe(false);
    expect(c.readingsDiffer).toBe(true);
  });
  it('s.10A covers defaults from 25.03.2020 to 24.03.2021 only', () => {
    expect(checkSection10A('2020-03-24').inPeriod).toBe(false);
    expect(checkSection10A('2020-03-25').inPeriod).toBe(true);
    expect(checkSection10A('2021-03-24').inPeriod).toBe(true);
    expect(checkSection10A('2021-03-25').inPeriod).toBe(false);
    expect(checkSection10A('2020-04-30', '2020-05-11').filedBeforeInsertion).toBe(true);
  });
  it('demand notice: ten clear days, the day of delivery left out', () => {
    expect(earliestFilingDate('2024-01-01')).toMatchObject({ lastDayToReply: '2024-01-11', earliestFiling: '2024-01-12' });
    expect(filedTooEarly('2024-01-01', '2024-01-11')).toBe(true);
    expect(filedTooEarly('2024-01-01', '2024-01-12')).toBe(false);
  });
  it('limitation: three years from default when the COVID exclusion does not reach it', () => {
    const r = limitation('2015-06-10', { filingDate: '2018-06-10' });
    expect(r.lastDay).toBe('2018-06-10'); expect(r.covidApplied).toBe(false); expect(r.inTime).toBe(true);
    expect(limitation('2015-06-10', { filingDate: '2018-06-11' }).inTime).toBe(false);
  });
  it('limitation: days left on 15.03.2020 run again from 01.03.2022', () => {
    // Default 01.01.2018: ordinary end 01.01.2021; 293 days (15.03.2020 to 01.01.2021) were left.
    const r = limitation('2018-01-01');
    expect(r.covidApplied).toBe(true);
    expect(r.lastDay).toBe('2022-12-18');
  });
  it('limitation: at least 90 days from 01.03.2022 when little was left', () => {
    // Default 20.03.2017: ordinary end 20.03.2020, only 6 days left on 15.03.2020.
    expect(limitation('2017-03-20').lastDay).toBe('2022-05-30');
  });
  it('limitation: a period starting inside the excluded time runs from 01.03.2022', () => {
    expect(limitation('2021-06-01').lastDay).toBe('2025-02-28');
  });
  it('limitation: an acknowledgement in time starts a fresh period; a late one does nothing', () => {
    expect(limitation('2014-01-01', { acknowledgements: ['2016-06-30'] }).lastDay).toBe('2019-06-30');
    const late = limitation('2014-01-01', { acknowledgements: ['2017-02-01'] });
    expect(late.lastDay).toBe('2017-01-01');
    expect(late.working.join(' ')).toMatch(/no effect/);
  });
  it('rejects impossible dates', () => {
    expect(() => limitation('2021-02-30')).toThrow();
    expect(addYears('2020-02-29', 1)).toBe('2021-02-28');
  });
});

describe('Section 9 issue map', () => {
  it('has every point the pilot names, all unverified', () => {
    expect(S9_ISSUES.map((i) => i.key)).toEqual(['pre-existing-dispute', 'operational-debt', 'default', 'demand-notice', 'threshold', 'limitation', 'section-10a', 'abuse-of-process']);
    expect(S9_ISSUES.every((i) => i.status === 'UNVERIFIED' && i.ingredients.length >= 3)).toBe(true);
  });
  it('one strong word or two weak words suggest a point', () => {
    const keys = (t: string) => suggestS9Issues(t).map((h) => h.key);
    expect(keys('There was a pre-existing dispute between the parties.')).toContain('pre-existing-dispute');
    expect(keys('The dispute was raised.')).not.toContain('pre-existing-dispute');
    expect(keys('The dispute was referred to arbitration.')).toContain('pre-existing-dispute');
    expect(keys('The application is barred by limitation under Article 137.')).toContain('limitation');
    expect(keys('No application can be filed for a default under Section 10A.')).toContain('section-10a');
    expect(keys('The goods were supplied as ordered.')).toEqual([]);
  });
});

describe('Paragraph splitting', () => {
  const order = [
    'IN THE SUPREME COURT OF INDIA', 'CIVIL APPEAL NO. 1 OF 2020', 'J U D G M E N T',
    '1. The appellant supplied goods to the respondent.',
    'The invoices were not paid.',
    '2. The respondent replied to the demand notice dated',
    '3 January 2017, raising a dispute.', '', '2',
    '3. Section 9 reads as follows:',
    '“9. Application for initiation of corporate insolvency resolution process by operational creditor.— (1) After the expiry',
    'of the period of ten days ...”',
    '3.1 The Adjudicating Authority must reject the application.',
    '4. In our view the dispute is not spurious. We hold that the application was rightly rejected.',
    '5. The appeal is accordingly dismissed. No order as to costs.',
    '.....................J.', '(A. JUDGE)', 'NEW DELHI;', 'JANUARY 1, 2021.',
  ].join('\n');
  const starts = pageStartsFromBreaks(order, 2)!;
  const paras = splitParagraphs(order, starts);

  it('follows the court\'s numbering, skipping a quoted section heading and a date line', () => {
    expect(paras.map((p) => p.label)).toEqual(['head', '1', '2', '3', '3.1', '4', '5', 'tail']);
  });
  it('gives page numbers and drops the page-number line from the text', () => {
    const p2 = paras.find((p) => p.label === '2')!;
    expect([p2.pageFrom, p2.pageTo]).toEqual([1, 1]);
    expect(paras.find((p) => p.label === '3')!.pageFrom).toBe(2);
    expect(p2.text).toBe('2. The respondent replied to the demand notice dated 3 January 2017, raising a dispute.');
    expect(paras.find((p) => p.label === '4')!.pageFrom).toBe(2);
  });
  it('offsets point at the stored text, so quotes can be checked word for word', () => {
    const p4 = paras.find((p) => p.label === '4')!;
    expect(order.slice(p4.start, p4.end)).toContain('We hold that the application');
    expect(quoteFound('the dispute is  not spurious', order.slice(p4.start, p4.end))).toBe(true);
    expect(quoteFound('the dispute is spurious', order.slice(p4.start, p4.end))).toBe(false);
  });
  it('reads "2.This", "(2)", spaced "2 3 ." and bare "5 On" numbering', () => {
    const labels = (t: string) => splitParagraphs(t, null).filter((p) => p.numbered).map((p) => p.label);
    expect(labels('ORDER\n1.This appeal arises.\n2.We heard counsel.\n3.The appeal is allowed.')).toEqual(['1', '2', '3']);
    expect(labels('ORDER\n(1) This appeal arises.\n(2) We heard counsel.\n(3) The appeal is allowed.')).toEqual(['1', '2', '3']);
    expect(labels('ORDER\n1 . First.\n2 . Second.\n3 . Third.\n4 . Fourth.\n5 . Fifth.\n6 . Sixth.\n7 . Seventh.\n8 . Eighth.\n9 . Ninth.\n1 0 . Tenth.\n1 1 . Eleventh.')).toHaveLength(11);
    expect(labels('JUDGMENT\n1 The appeal arises.\n2 The facts are these.\n3 On 28 April 2020, a notice was sent.\n4 We hold so.')).toEqual(['1', '2', '3', '4']);
  });
  it('does not take a footnote at a page foot for a paragraph', () => {
    const t = 'JUDGMENT\n1 The appeal arises from an order of the NCLAT which held\nthat the debt was due.\n2 The facts are these, briefly stated by us here so that the\ncontext is clear\n3 NCLAT order of 2019\n\n2\nto the reader.\n3 We now turn to the question of the dispute.\n4 The appeal is dismissed.';
    const p = splitParagraphs(t, null).filter((x) => x.numbered);
    expect(p.map((x) => x.label)).toEqual(['1', '2', '3', '4']);
    expect(p[2].text.startsWith('3 We now turn')).toBe(true);
  });
  it('splits an unnumbered order by its layout', () => {
    const t = ['UPON hearing the counsel the Court made the following', 'O R D E R', 'Heard learned counsel for the parties at some length on the question raised in the appeal before', 'us today.', 'The appeal is dismissed as the dispute was pre-existing and the Tribunal was right in holding', 'so.', 'Pending applications, if any, stand disposed of.'].join('\n');
    const p = splitParagraphs(t, null);
    expect(p.every((x) => /^U\d+$/.test(x.label))).toBe(true);
    expect(p.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Page starts', () => {
  const pages = ['Page one text.\nMore of one.', '2\nPage two   starts here.', '3\nPage three.'];
  const body = cleanText(pages.join('\n\n'));
  it('exact from the page texts when they reproduce the stored body', () => {
    const s = pageStartsFromPageTexts(body, pages)!;
    expect(s).toHaveLength(3);
    expect(body.slice(s[1], s[1] + 10)).toBe('2\nPage two');
    expect(pageAt(s[2] + 1, s)).toBe(3);
  });
  it('by anchors when only the spacing differs', () => {
    const stored = body.replace('two starts', 'two  starts').replace('Page one', 'Page  one');
    expect(pageStartsFromPageTexts(stored, pages)).toBeNull();
    const s = pageStartsByAnchors(stored, pages)!;
    expect(stored.slice(s[1], s[1] + 3)).toBe('2\nP');
  });
  it('from blank lines only when there is one per page', () => {
    expect(pageStartsFromBreaks(body, 3)).toHaveLength(3);
    expect(pageStartsFromBreaks(body, 4)).toBeNull();
  });
  it('readable text joins lines and drops page-number lines', () => {
    expect(readable('one\ntwo\n\n12\nthree')).toBe('one two three');
  });
});

describe('Paragraph roles (rules)', () => {
  const mid = { label: '10', position: 0.6, fromEnd: 8 };
  it('holding', () => expect(suggestRole('In our view, the existence of a dispute must be pre-existing. We hold accordingly.', mid).role).toBe('HOLDING'));
  it('counsel\'s argument', () => expect(suggestRole('Shri X, learned senior counsel for the appellant, submitted that the notice was defective.', mid).role).toBe('COUNSEL_ARGUMENT'));
  it('the court answering counsel is a holding', () => expect(suggestRole('The learned counsel for the appellant submitted that the debt was disputed. We are unable to accept this. In our view the dispute is spurious.', mid).role).toBe('HOLDING'));
  it('operative order near the end', () => {
    const r = suggestRole('The appeal is accordingly allowed. No order as to costs.', { label: '30', position: 1, fromEnd: 0 });
    expect(r).toMatchObject({ role: 'OPERATIVE_ORDER', confidence: 'high' });
  });
  it('quoted law', () => expect(suggestRole('Section 8 of the Code reads as follows: (1) An operational creditor may ...', mid).role).toBe('QUOTED_LAW'));
  it('quoted case', () => expect(suggestRole('In Mobilox v. Kirusa, (2018) 1 SCC 353, this Court held as follows: "..."', mid).role).toBe('QUOTED_CASE'));
  it('facts early in the order', () => expect(suggestRole('The respondent issued a demand notice dated 23.12.2016 to the appellant.', { label: '2', position: 0.1, fromEnd: 20 }).role).toBe('FACTS'));
  it('passing remark is always low confidence', () => {
    const r = suggestRole('We may add that we need not go into the question of limitation.', mid);
    expect(r).toMatchObject({ role: 'PASSING_REMARK', confidence: 'low' });
  });
  it('cause title and signatures', () => {
    expect(suggestRole('IN THE SUPREME COURT', { label: 'head', position: 0, fromEnd: 9 }).role).toBe('OTHER');
    expect(suggestRole('...J.', { label: 'tail', position: 1, fromEnd: 0 }).role).toBe('OTHER');
  });
  it('says unclear rather than guess', () => expect(suggestRole('The matter is of some importance.', mid).role).toBe('UNCLEAR'));
});

describe('AI route checks (no API call)', () => {
  it('the instructions list every role and issue key', () => {
    const s = systemPrompt();
    for (const k of ['HOLDING', 'QUOTED_CASE', 'pre-existing-dispute', 'section-10a']) expect(s).toContain(k);
  });
  it('validates that every paragraph is answered once and no figures are stated', () => {
    const ok = validateAnswer({ paragraphs: [{ label: '1', role: 'FACTS', issues: [], confidence: 'high', note: 'facts' }] }, ['1']);
    expect(ok.ok).toBe(true);
    const bad = validateAnswer({ paragraphs: [{ label: '2', role: 'FACTS', issues: [], confidence: 'high', note: 'notice of 23.12.2016' }] }, ['1']);
    expect(bad.problems).toEqual(['answer for a label not asked: 2', 'note for 2 states a date or amount', 'no answer for 1']);
  });
  it('shows where the model and the rules differ', () => {
    expect(compareWithRules({ role: 'HOLDING', issues: ['limitation'] }, { role: 'QUOTED_CASE', issues: ['limitation', 'default'] }))
      .toEqual(['role: AI HOLDING, rules QUOTED_CASE', 'issues only rules: default']);
  });
  it('batches paragraphs and estimates cost before any run', () => {
    const paras = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), text: 'x'.repeat(20_000) }));
    expect(batches(paras, 60_000).map((b) => b.length)).toEqual([3, 3, 3, 1]);
    const e = estimateCost('claude-opus-5-5', [{ paras }]);
    expect(e.requests).toBe(4);
    expect(e.usd).toBeGreaterThan(0);
    expect(() => estimateCost('unknown-model', [{ paras }])).toThrow();
  });
});
