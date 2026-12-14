import { describe, expect, it } from 'vitest';
import { IBC_AMENDMENT_ACT_2026 } from './amendments/ibc-amendment-act-2026';
import { applySteps, draftAmendment, END_OF_TEXT, locate, quoteFromAct, withoutNumber, wordsNotInAct } from './law-amend';

// Shaped like IBBI's consolidated text of section 9 (stray spaces inside words, footnote marks).
const S9 = `(3)   The operational creditor shall, along with the application furnish -
(e) any other proof confirming that there is no payment of an unpaid operational
debt by the corporate debtor or such other information, as may be prescribed . ]
(5)   The Adjudicating Authority shall ...
Provided that   Adjudicating Authority, shall before rejecting ... from the   a djudicating   Authori ty.
(6) The corporate insolvency resolution process shall commence from the date of
admission of the application under sub - section   (5)   of this section.`;

describe('applying an amending Act', () => {
  it('finds words across line breaks and stray spaces', () => {
    const at = locate(S9, { find: 'from the adjudicating Authority.' });
    expect('problem' in at).toBe(false);
  });
  it('substitutes words and inserts a proviso on its own line (Act 6 of 2026, s.5)', () => {
    const s9 = IBC_AMENDMENT_ACT_2026.provisions.find((p) => p.ref === '9')!;
    const r = applySteps(S9, s9.steps ?? []);
    expect(r.problems).toEqual([]);
    expect(r.body).toContain('or any other information, as may be specified . ]');
    expect(r.body).toMatch(/Authori ty\.\nProvided further that if the Adjudicating Authority has not passed an order[^\n]*writing\.\n\(6\) The corporate/);
  });
  it('refuses a step whose words are missing or found twice, and leaves the text alone', () => {
    const r = applySteps(S9, [
      { act: 'x', op: 'replace', find: 'no such words', text: 'y' },
      { act: 'y', op: 'omit', find: 'Adjudicating Authority' },
    ]);
    expect(r.problems).toEqual(['x: "no such words" found 0 times (needed once)', 'y: "Adjudicating Authority" found 2 times (needed once)']);
    expect(r.body).toBe(S9);
  });
  it('searches only after and before the given words', () => {
    expect(locate(S9, { find: 'Adjudicating Authority', before: 'Provided' })).toMatchObject({ start: S9.indexOf('Adjudicating Authority shall') });
    expect(locate(S9, { find: 'Adjudicating Authority', after: 'Provided that' })).toMatchObject({ start: S9.indexOf('Adjudicating Authority, shall') });
    expect(locate(S9, { find: 'Adjudicating Authority' })).toHaveProperty('problem');
  });
  it('flags new words that are not in the Act', () => {
    const act = 'shall be substituted, namely: “any other information, as may be specified”';
    expect(wordsNotInAct([{ act: '5(a)', op: 'replace', find: 'a', text: 'any other  information, as may be specified' }, { act: '5(z)', op: 'replace', find: 'a', text: 'made-up words' }], act)).toEqual(['5(z)']);
  });
  it('replaces a whole sub-section up to the next one, and every occurrence when the Act says "wherever"', () => {
    const body = '(1) old words of one.\n(2) two, period of one year.\n(3) three, period of two years.';
    const r = applySteps(body, [
      { act: 'a', op: 'replace', find: '(1) old', upTo: '(2) two', text: '(1) new words.' },
      { act: 'b', op: 'replace', find: 'period of', after: '(2)', all: true, text: 'period starting from' },
      { act: 'c', op: 'insertAfter', find: END_OF_TEXT, text: '(4) four.' },
    ]);
    expect(r.problems).toEqual([]);
    expect(r.body).toBe('(1) new words.\n(2) two, period starting from one year.\n(3) three, period starting from two years.\n(4) four.');
  });
  it('omits a span from its first words through its last', () => {
    const r = applySteps('(4) text:\n1 [ Provided that x. ]\n(5) next', [{ act: 'a', op: 'omit', find: '1 [ Provided that', through: ']' }]);
    expect(r.body).toBe('(4) text:\n\n(5) next');
  });
  it('quotes the Act from first to last words, without its quotation marks and with tidy brackets', () => {
    const act = 'namely: —\n“( 2A ) The Adjudicating Authority shall pass\nan order under sub-section ( 1 ).”;\n( d ) next';
    expect(quoteFromAct(act, { from: '( 2A ) The Adjudicating', to: 'sub-section ( 1 ).' })).toBe('(2A) The Adjudicating Authority shall pass\nan order under sub-section (1).');
    expect(quoteFromAct(act, { from: 'not there', to: 'x' })).toHaveProperty('problem');
  });
  it('drafts a substituted section without its number, an omission, and only a note when not in force', () => {
    const act = '“12A. ( 1 ) New words of the section.”';
    const sub = draftAmendment({ ref: '12A', actSections: 's.8', inForceFrom: '2026-05-26', kind: 'substitute', body: { from: '12A. ( 1 ) New', to: 'section.' } }, 'old', act, 'Act (s.8)', 'S.O.');
    expect(sub).toMatchObject({ action: 'period', body: '(1) New words of the section.', omitted: false });
    expect(draftAmendment({ ref: '38', actSections: 's.25', inForceFrom: '2026-05-26', kind: 'omit' }, 'old', act, 'Act (s.25)', 'S.O.')).toMatchObject({ action: 'period', omitted: true });
    expect(draftAmendment({ ref: '11', actSections: 's.7', inForceFrom: null, steps: [] }, 'old', act, 'Act (s.7)', 'S.O.')).toMatchObject({ action: 'note' });
    expect(draftAmendment({ ref: '28A', actSections: 's.17', inForceFrom: '2026-05-26', kind: 'insert', body: { from: 'x', to: 'y' } }, 'held', act, 'Act', 'S.O.')).toMatchObject({ action: 'refuse' });
    expect(withoutNumber('54A', '54A . (1) x')).toBe('(1) x');
  });
});
