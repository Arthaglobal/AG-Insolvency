import { describe, expect, it } from 'vitest';
import { suggestIssues } from './issues';
import { cleanText, keySections, libraryKey, looksScanned, normaliseSection, sectionsInText } from './text-rules';

describe('normaliseSection', () => {
  it('keeps sub-sections and letters', () => {
    expect(normaliseSection('30(2)(b)')).toBe('30(2)(b)');
    expect(normaliseSection('10a')).toBe('10A');
    expect(normaliseSection('238A')).toBe('238A');
  });
  it('refuses numbers outside the Code', () => {
    expect(normaliseSection('0')).toBeNull();
    expect(normaliseSection('420')).toBeNull();
    expect(normaliseSection('15HB')).toBeNull();
    expect(normaliseSection('12(1988)')).toBeNull();
  });
});

describe('sectionsInText', () => {
  it('counts sections of the Code, most cited first', () => {
    const t = 'The application under Section 7 of the IBC was filed. Section 7 requires a default. The Adjudicating Authority considered Sections 9 and 10A. u/s 29A the applicant is ineligible. Section 7(5) applies.';
    const s = sectionsInText(t);
    expect(s[0]).toBe('7');
    expect(s).toContain('9');
    expect(s).toContain('10A');
    expect(s).toContain('29A');
    expect(s).toContain('7(5)');
  });
  it('ignores sections of other statutes', () => {
    const t = 'Section 18 of the Limitation Act extends the period. Section 238A of the Insolvency and Bankruptcy Code applies the Limitation Act. Section 138 of the Negotiable Instruments Act.';
    const s = sectionsInText(t);
    expect(s).toContain('238A');
    expect(s).not.toContain('18');
    expect(s).not.toContain('138');
  });
  it('finds no sections of the Code in an order that never names the Code', () => {
    expect(sectionsInText('Under Section 15HB and Section 11 of the SEBI Act the Board may impose a penalty.')).toEqual([]);
  });
  it('drops bare mentions of a section tied to another statute elsewhere in the order', () => {
    const t = 'The bank issued notice under Section 13(2) of the SARFAESI Act. Later, under Section 13(4), it took possession. The application under Section 7 of the Insolvency and Bankruptcy Code was filed.';
    const s = sectionsInText(t);
    expect(s).toContain('7');
    expect(s).not.toContain('13');
    expect(s).not.toContain('13(4)');
  });
});

describe('looksScanned', () => {
  it('flags pages with little text', () => {
    expect(looksScanned(300, 10)).toBe(true);
    expect(looksScanned(30000, 10)).toBe(false);
  });
});

describe('cleanText and libraryKey', () => {
  it('collapses whitespace', () => {
    expect(cleanText('a  b\r\n\n\n\nc')).toBe('a b\n\nc');
  });
  it('builds a stable key', () => {
    expect(libraryKey('nclat', '2024-03-05', 'abcdef0123456789ffff')).toBe('caselaw/nclat/2024/2024-03-05-abcdef0123456789.pdf');
  });
});

describe('suggestIssues', () => {
  it('suggests limitation and acknowledgement', () => {
    const t = 'The question is limitation. Article 137 applies through Section 238A. The balance sheet entries amount to acknowledgement of debt under Section 18 of the Limitation Act, so the application is not time-barred.';
    const s = suggestIssues(t);
    expect(s).toContain('limitation');
    expect(s).toContain('acknowledgement');
  });
  it('suggests pre-existing dispute', () => {
    const t = 'There was a pre-existing dispute raised before the demand notice; following Mobilox, the existence of a dispute is enough.';
    expect(suggestIssues(t)).toContain('pre-existing-dispute');
  });
});

describe('keySections', () => {
  it('puts the provision in the title first, then sections discussed more than once', () => {
    const t = 'Appeal under Section 61 of the IBC. The CoC approved the plan under Section 30(4); Section 30(2) requires payment to operational creditors. Section 30 was not complied with. Section 53 waterfall. Section 5(8) defines financial debt. Section 31 approval.';
    const k = keySections(t, ['61']);
    expect(k[0]).toBe('61');
    expect(k).toContain('30');
    expect(k).not.toContain('5');
    expect(k).not.toContain('53');
    expect(k.every((s) => !s.includes('('))).toBe(true);
  });
  it('is empty for an order that never names the Code', () => {
    expect(keySections('Section 11 and Section 11 of the SEBI Act', [])).toEqual([]);
  });
});
