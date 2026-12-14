import { describe, expect, it } from 'vitest';
import { IBC_AMENDMENT_ACT_2026 } from './amendments/ibc-amendment-act-2026';
import { applySteps, locate, wordsNotInAct } from './law-amend';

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
    const r = applySteps(S9, s9.steps);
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
});
