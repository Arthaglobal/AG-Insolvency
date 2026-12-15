import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyEntry, isPilot, LAW_PAGES, lawStorageKey, overlaps, parseDmy, parseLawListing, parseListedDate, periodsFromConsolidations, planAction,
  canMerge, planStartChange, provisionRefsIn, provisionSortKey, splitForms, splitProvisions, textAsOn, wefDates, wordsKey,
} from './law-rules';

const page = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('dates', () => {
  it('reads IBBI listing dates and dd.mm.yyyy dates', () => {
    expect(parseListedDate(' 06 Apr, 2026 ')).toBe('2026-04-06');
    expect(parseListedDate('31 Feb, 2026')).toBeNull();
    expect(parseDmy('12.08.2021')).toBe('2021-08-12');
    expect(parseDmy('24-09-2020')).toBe('2020-09-24');
    expect(parseDmy('32-01-2020')).toBeNull();
  });
});

describe('parseLawListing on saved IBBI pages (14 Dec 2026)', () => {
  it('Act page: links in the PDF (English) column, the commented-out old links ignored', () => {
    const r = parseLawListing(page('act-page-1.html'), LAW_PAGES.act, 'act');
    expect(r.warnings).toEqual([]);
    expect(r.entries.filter((e) => e.language === 'en')).toHaveLength(20);
    expect(r.entries.filter((e) => e.language === 'hi').length).toBeGreaterThan(0);
    expect(r.entries[0]).toMatchObject({ listedOn: '2026-04-06', title: 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026', language: 'en', url: 'https://ibbi.gov.in/uploads/legalframwork/2026-04-07-115842-i5nsk-7ed69ef2a4d23a8b0d472cc0fcd55e79.pdf' });
    expect(r.entries.every((e) => e.url.startsWith('https://ibbi.gov.in/'))).toBe(true);
    expect(r.pages).toEqual(['https://ibbi.gov.in/legal-framework/act?page=2']);
  });

  it('Rules page: unquoted links on the subject, sizes and odd file names kept', () => {
    const r = parseLawListing(page('rules-page-1.html'), LAW_PAGES.rules, 'rules');
    expect(r.entries).toHaveLength(20);
    const aaa = r.entries.find((e) => e.title.startsWith('The Insolvency and Bankruptcy (Application to Adjudicating Authority) Rules, 2016 (upto 24-09-2020)'));
    expect(aaa).toMatchObject({ listedOn: '2020-09-24', sizeText: '199.97 KB' });
    // A file name with spaces and colons becomes a proper address.
    expect(r.entries.some((e) => e.url.includes('Service%20amendment_2019-07-12%2015:28:50.pdf'))).toBe(true);
    expect(r.entries.every((e) => !/&nbsp;|\(\d/.test(e.title.slice(-8)))).toBe(true);
  });

  it('Notifications page: the s.4 threshold notification of 24 March 2020', () => {
    const r = parseLawListing(page('notifications-page-3.html'), LAW_PAGES.notifications, 'notifications');
    const s4 = r.entries.find((e) => e.listedOn === '2020-03-24');
    expect(s4?.title).toBe('Notification under section 4 of the Insolvency and Bankrutpcy Code, 2016');
    expect(classifyEntry(s4!)).toMatchObject({ docKind: 'NOTIFICATION', instrumentKey: 'ibc-2016', provisionRefs: ['4'] });
    expect(isPilot(classifyEntry(s4!))).toBe(true);
    expect(r.pages.length).toBeGreaterThan(1);
  });

  it('Circulars page: English and Hindi columns told apart', () => {
    const r = parseLawListing(page('circulars-page-1.html'), LAW_PAGES.circulars, 'circulars');
    expect(r.entries.filter((e) => e.language === 'en')).toHaveLength(20);
    expect(r.entries.some((e) => e.language === 'hi')).toBe(true);
    expect(r.entries[0]).toMatchObject({ listedOn: '2026-10-30', language: 'en', sizeText: '108.18 KB' });
  });

  it('Regulations ("updated") page: the principal regulations of 2016', () => {
    const r = parseLawListing(page('regulations-page-8.html'), LAW_PAGES.regulations, 'regulations');
    const cirp = r.entries.find((e) => /Corporate Persons/.test(e.title))!;
    expect(classifyEntry(cirp)).toMatchObject({ docKind: 'PRINCIPAL', instrumentKey: 'cirp-regulations-2016' });
  });

  it('refuses links to other websites and reports a page without a table', () => {
    const html = '<table><thead><tr><th>Sr. No.</th><th>Date</th><th>Subject</th></tr></thead><tbody><tr><td>1</td><td>01 Jan, 2024</td><td><a href="https://example.com/x.pdf">X</a></td></tr></tbody></table>';
    const r = parseLawListing(html, LAW_PAGES.rules, 'rules');
    expect(r.entries).toEqual([]);
    expect(r.warnings[0]).toMatch(/outside ibbi.gov.in/);
    expect(parseLawListing('<p>maintenance</p>', LAW_PAGES.rules, 'rules').warnings[0]).toMatch(/No table/);
  });
});

describe('classifyEntry', () => {
  const c = (section: Parameters<typeof classifyEntry>[0]['section'], title: string) => classifyEntry({ section, title });
  it('names the Code, its amendments, ordinances, bills and consolidations', () => {
    expect(c('act', 'The Insolvency and Bankruptcy Code, 2016')).toMatchObject({ docKind: 'PRINCIPAL', instrumentKey: 'ibc-2016' });
    expect(c('act', 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026')).toMatchObject({ docKind: 'AMENDMENT', instrumentKey: 'ibc-2016' });
    expect(c('act', 'The Insolvency and Bankruptcy Code (Amendment) Ordinance, 2020')).toMatchObject({ docKind: 'ORDINANCE', instrumentKey: 'ibc-2016' });
    expect(c('act', 'Bill - The Insolvency and Bankruptcy Code (Amendment) Bill, 2025 (as introduced in Lok Sabha)').docKind).toBe('BILL');
    expect(c('act', 'Corrigenda - The Insolvency and Bankruptcy Code (Amendment) Ordinance, 2021').docKind).toBe('CORRIGENDUM');
    expect(c('act', 'The Insolvency and Bankrutpcy Code, 2016 (Upto 06.08.2019)')).toMatchObject({ docKind: 'CONSOLIDATED', instrumentKey: 'ibc-2016', asAmendedUpto: '2019-08-06' });
    expect(c('act', 'Insolvency and Bankruptcy Code (Removal of Difficulties) Order, 2017').docKind).toBe('ORDER');
  });

  it('tells the AAA Rules apart from the personal-guarantor rules', () => {
    expect(c('rules', 'The Insolvency and Bankruptcy (Application to Adjudicating Authority) Rules, 2016 (upto 24-09-2020)')).toMatchObject({ docKind: 'CONSOLIDATED', instrumentKey: 'aaa-rules-2016', asAmendedUpto: '2020-09-24' });
    expect(c('rules', 'The Insolvency and Bankruptcy (Application to Adjudicating Authority) (Amendment) Rules, 2020')).toMatchObject({ docKind: 'AMENDMENT', instrumentKey: 'aaa-rules-2016' });
    expect(c('rules', 'The Insolvency and Bankruptcy (Application to Adjudicating Authority for Insolvency Resolution Process for Personal Guarantors to Corporate Debtors) Rules, 2019').instrumentKey).toBe('pg-aaa-irp-rules-2019');
    expect(c('rules', 'The Insolvency and Bankruptcy Board of India (Annual Report) Rules, 2020 (Amended upto 16-09-2020)').instrumentKey).toBe('rules-annual-report');
  });

  it('names the regulations, voluntary liquidation before liquidation', () => {
    expect(c('regulations', 'IBBI (Voluntary Liquidation Process) Regulations, 2017 (Amended upto 02-06-2026)').instrumentKey).toBe('voluntary-liquidation-regulations-2017');
    expect(c('regulations', 'IBBI (Liquidation Process) Regulations, 2016 (Amended upto 22-09-2026)')).toMatchObject({ instrumentKey: 'liquidation-regulations-2016', asAmendedUpto: '2026-09-22' });
    expect(c('regulations', 'IBBI (Pre-Packaged Insolvency Resolution Process) Regulations, 2021 (Amended upto 02-06-2026)').instrumentKey).toBe('prepack-regulations-2021');
  });

  it('reads the older ways IBBI wrote titles and "upto" dates (dry run, 14 Dec 2026)', () => {
    expect(c('regulations', 'IBBI (Insolvency Resolution Process for Corporate Persons) Regulations, 2016 ( Amended upto 05 Oct 2017)')).toMatchObject({ docKind: 'CONSOLIDATED', instrumentKey: 'cirp-regulations-2016', asAmendedUpto: '2017-10-05' });
    expect(c('regulations', 'IBBI (Fast Track Insolvency Resolution Process for Corporate Persons) Regulations, 2017(Amended upto 31 Dec 2017)')).toMatchObject({ instrumentKey: 'fast-track-regulations-2017', asAmendedUpto: '2017-12-31' });
    expect(c('regulations', 'Insolvency and Bankruptcy Board of India( Information Utilities) Regulations, 2017 ( Amended upto 29 September 2017)')).toMatchObject({ instrumentKey: 'iu-regulations-2017', asAmendedUpto: '2017-09-29' });
    expect(c('regulations', 'IBBI (Voluntary Liquidation Process) Regulations, 2017 (Amended upto 31-01-24)').asAmendedUpto).toBe('2024-01-31');
    expect(c('regulations', 'IBBI (Insolvency Professionals) Regulations, 2016 (Amendment upto 20-07-2023)')).toMatchObject({ docKind: 'CONSOLIDATED', asAmendedUpto: '2023-07-20' });
    expect(c('regulations', 'IBBI (Insolvency Professional) Regulations, 2016 (Amended upto 11.10.2018)').instrumentKey).toBe('ip-regulations-2016');
  });

  it('takes notifications into the pilot set only for pilot sections or commencement', () => {
    expect(isPilot({ ...c('notifications', 'Notification under Section 14(3)(a) of IBC for contracts'), title: 'x' })).toBe(false);
    expect(isPilot(c('notifications', 'Notification under section 10A of the Insolvency and Bankruptcy Code, 2016'))).toBe(true);
    const t = 'Notification under sub-section (2) of section 1 of the Insolvency and Bankruptcy Code (Amendment) Act, 2026.';
    expect(isPilot({ ...c('notifications', t), title: t })).toBe(true);
    expect(provisionRefsIn('Application under sections 7 or 9 of the Code')).toEqual(['7', '9']);
  });

  it('leaves Bills out of the pilot set', () => {
    expect(isPilot(c('act', 'Bill - The Insolvency and Bankruptcy Code (Amendment) Bill, 2025 (as introduced in Lok Sabha)'))).toBe(false);
    expect(isPilot(c('act', 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026'))).toBe(true);
  });

  it('reads the sections a title speaks of', () => {
    expect(provisionRefsIn('Notification under section 5(15) of the Insolvency and Bankruptcy Code, 2016')).toEqual(['5(15)']);
    expect(provisionRefsIn('Notification under Section 14(3)(a) of IBC for contracts')).toEqual(['14(3)(a)']);
    expect(provisionRefsIn('Clarification regarding resolution plan under section 30 and 31 of IBC, 2016')).toEqual(['30', '31']);
    expect(provisionRefsIn('Commencement of levy of fee for delayed filing of Forms under Regulation 47B')).toEqual(['reg 47B']);
    expect(c('circulars', 'Due diligence by Insolvency Professionals').instrumentKey).toBeNull();
  });
});

describe('storage and plan', () => {
  it('keeps law files under law/<section>/<year>/', () => {
    expect(lawStorageKey('act', '2026-04-06', 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026', 'ab'.repeat(32)))
      .toBe('law/act/2026/2026-04-06-the-insolvency-and-bankruptcy-code-amendment-act-2026-abababababab.pdf');
  });
  it('downloads only what is new, in English, and gives up after three failures', () => {
    const e = { section: 'act' as const, listedOn: '2026-04-06', title: 'x', url: 'https://ibbi.gov.in/a.pdf', language: 'en' as const, sizeText: null };
    expect(planAction(e, undefined)).toBe('DOWNLOAD');
    expect(planAction(e, { sha256: 'x', attempts: 1 })).toBe('HELD');
    expect(planAction(e, { sha256: null, attempts: 3 })).toBe('GAVE_UP');
    expect(planAction({ ...e, language: 'hi' }, undefined)).toBe('SKIP_HINDI');
  });
});

const CODE_2019 = `
THE INSOLVENCY AND BANKRUPTCY CODE, 2016
3. Definitions.—In this Code, unless the context otherwise requires,—
(1) "Board" means the Insolvency and Bankruptcy Board of India;
4. Application of this Part.—(1) This Part shall apply to matters relating to the insolvency and liquidation of corporate debtors where the minimum amount of the default is one lakh rupees:
Provided that the Central Government may, by notification, specify the minimum amount of default of higher value which shall not be more than one crore rupees.
1. Subs. by Act 26 of 2018, s. 3, for certain words (w.e.f. 6-6-2018).
9. Application for initiation of corporate insolvency resolution process by operational creditor.—(1) After the expiry of the period of ten days from the date of delivery of the notice ...
1[10A. Suspension of initiation of corporate insolvency resolution process.—Notwithstanding anything contained in sections 7, 9 and 10 ...
11. Persons not entitled to make application.—The following persons shall not be entitled ...
`;

describe('splitProvisions', () => {
  it('splits sections, keeps inserted ones and ignores footnotes', () => {
    const p = splitProvisions(CODE_2019);
    expect(p.map((x) => x.ref)).toEqual(['3', '4', '9', '10A', '11']);
    expect(p[1].heading).toBe('Application of this Part');
    expect(p[1].body).toMatch(/^\(1\) This Part shall apply/);
    expect(p[3].heading).toBe('Suspension of initiation of corporate insolvency resolution process');
    expect(p[2].body).not.toMatch(/10A\./);
  });
  it('orders 10, 10A, 10AA, 11', () => {
    expect(['11', '10AA', '10', '10A'].sort((a, b) => provisionSortKey(a) - provisionSortKey(b))).toEqual(['10', '10A', '10AA', '11']);
  });
  it('splits forms in a schedule', () => {
    const f = splitForms('SCHEDULE\nFORM 5\n(See sub-rule (1) of rule 6)\nAPPLICATION BY OPERATIONAL CREDITOR\nPart I\nFORM 6\n(See rule 7)\nAPPLICATION BY CORPORATE APPLICANT');
    expect(f.map((x) => x.ref)).toEqual(['Form 5', 'Form 6']);
    expect(f[0].heading).toBe('APPLICATION BY OPERATIONAL CREDITOR');
    expect(f[0].body).toMatch(/OPERATIONAL CREDITOR/);
  });
});

// As pdf.js reads IBBI's consolidated Code (Upto 12.08.2021): headings end with a full stop and a
// dash or a line break, a heading may wrap, inserted sections carry a footnote mark, and the
// amendment footnotes and page numbers sit in the middle of the text.
const IBBI_LAYOUT = `
4.   Application of this Part.   –
(1)   This   Part shall apply to matters relating to the insolvency and liquidation of corporate
debtors where the minimum amount of the default is one lakh rupees:
1 [Provided further that the Central Government may, by notification, specify such amount.]
1   Ins. by   Act   N o .   26   of   2021,   sec.2   (w.e.f. 04 - 04 - 2021).
8.   In solvency resolution by operational   creditor .   -
(1)   An operational creditor may, on the occurrence of a default, deliver a demand notice
9. Application for initiation of corporate insolvency resolution process by operational
creditor.   –
(1)   After the expiry of the period of ten days from the date of delivery of the no tice or
(b)   there has been   1 [ p ayment ]   of the unpaid operational debt;
2   Subs. by Act No. 26 of 2018, sec. 6 (a) (ii), for the words   “ such other information or as may be specified”
(w.e .f.   6 - 6 - 2018 ).

18
(c)   the creditor has not delivered the invoice;
13. Declaration of moratorium and public   announcement.   -
16.
3 [ 10A . Suspension of   initiation   of corporate insolvency resolution process.
Not withstanding anything contained in sections 7, 9   and   10, no application shall be filed
14.   Moratorium.   -
(1) Subject to provisions of sub-sections (2) and (3)
THE FIRST SCHEDULE
(See section 245)
`;

describe('splitProvisions on the IBBI layout', () => {
  const p = splitProvisions(IBBI_LAYOUT);
  it('finds the sections, joins a wrapped heading and drops a stray number', () => {
    expect(p.map((x) => x.ref)).toEqual(['4', '8', '9', '13', '14']);
    expect(p[1].heading).toBe('In solvency resolution by operational creditor');
    expect(p[2].heading).toBe('Application for initiation of corporate insolvency resolution process by operational creditor');
    expect(p[2].body).toMatch(/^\(1\) +After the expiry/);
  });
  it('sets the footnotes and page numbers apart from the words', () => {
    expect(p[0].footnotes).toEqual(['1 Ins. by Act N o . 26 of 2021, sec.2 (w.e.f. 04 - 04 - 2021).']);
    expect(p[0].body).not.toMatch(/Ins\. by/);
    expect(p[2].footnotes).toEqual(['2 Subs. by Act No. 26 of 2018, sec. 6 (a) (ii), for the words “ such other information or as may be specified” (w.e .f. 6 - 6 - 2018 ).']);
    expect(p[2].body).not.toMatch(/\n18\n/);
    expect(p[2].body).toMatch(/has not delivered the invoice/);
  });
  it('ends the last section at a schedule', () => {
    expect(p[4].body).not.toMatch(/SCHEDULE/);
  });
  it('treats differently spaced words and renumbered footnote marks as the same words', () => {
    expect(wordsKey('the no tice  3 [ p ayment ]')).toBe(wordsKey('the notice 1 [payment]'));
  });
  it('reads an inserted section when it is numbered in order', () => {
    const q = splitProvisions('10. Initiation by corporate applicant.   -\n(1) Where\n3 [ 10A . Suspension of initiation of corporate insolvency resolution process.\nNotwithstanding anything\n11. Persons not entitled to make application.   -\nThe following');
    expect(q.map((x) => x.ref)).toEqual(['10', '10A', '11']);
    expect(q[1].body).toBe('Notwithstanding anything');
  });
  it('reads a section whose number the PDF splits with a space, in order only', () => {
    const q = splitProvisions('238A. Limitation.   -\nThe provisions of the Limitation Act\n2 39.   Power to make   rules.   -\n(1) The Central Government may\n240. Power to make regulations.   -\n(1) The Board may');
    expect(q.map((x) => x.ref)).toEqual(['238A', '239', '240']);
    expect(q[0].body).toBe('The provisions of the Limitation Act');
    expect(q[1].heading).toBe('Power to make rules');
    const r = splitProvisions('38. Consolidation of claims.   -\n(1) The liquidator\n2 39. Verification of claims.   -\n(1) The liquidator shall');
    expect(r.map((x) => x.ref)).toEqual(['38', '39']);
  });
  it('reads forms written "Form 1" or "FORM 2" and names them by their capital-letter title', () => {
    const f = splitForms('Form 1\n(See sub-rule (1) of rule 4)\nAPPLICATION BY FINANCIAL CREDITOR\nx\nForm 2 of the Rules\nFORM 2\n(See rule 9)\nWRITTEN COMMUNICATION BY PROPOSED IRP\nSCHEDULE\nfees');
    expect(f.map((x) => [x.ref, x.heading])).toEqual([['Form 1', 'APPLICATION BY FINANCIAL CREDITOR'], ['Form 2', 'WRITTEN COMMUNICATION BY PROPOSED IRP']]);
    expect(f[1].body).not.toMatch(/fees/);
  });
});

describe('the law as on a date', () => {
  const s4 = (body: string) => ({ ref: '4', heading: 'Application of this Part', body });
  const periods = periodsFromConsolidations([
    { upto: '2020-06-05', provision: s4('one lakh rupees, higher value not more than one crore') },
    { upto: '2016-05-28', provision: s4('one lakh rupees') },
    { upto: '2018-06-06', provision: s4('one   lakh rupees') },
    { upto: '2018-08-17', provision: s4('one lakh rupees, higher value not more than one crore') },
  ]);
  it('joins versions with the same words and closes each period at the next change', () => {
    expect(periods.map((p) => [p.from, p.to])).toEqual([['2016-05-28', '2018-08-17'], ['2018-08-17', null]]);
  });
  it('answers "as on" a date with at most one text', () => {
    const texts = periods.map((p) => ({ inForceFrom: p.from, inForceTo: p.to, body: p.body }));
    expect(textAsOn(texts, '2017-01-01')?.body).toBe('one lakh rupees');
    expect(textAsOn(texts, '2018-08-17')?.body).toMatch(/one crore/);
    expect(textAsOn(texts, '2015-01-01')).toBeNull();
    expect(overlaps(texts)).toEqual([]);
    expect(overlaps([{ inForceFrom: '2020-01-01', inForceTo: null }, { inForceFrom: '2021-01-01', inForceTo: '2022-01-01' }])).toEqual([[0, 1]]);
  });
  it('ends a period when the provision disappears (omitted)', () => {
    const p = periodsFromConsolidations([{ upto: '2020-01-01', provision: s4('a') }, { upto: '2021-01-01', provision: null }]);
    expect(p).toEqual([{ from: '2020-01-01', to: '2021-01-01', heading: 'Application of this Part', body: 'a', sourceUpto: '2020-01-01', footnotes: [] }]);
  });
});

describe('confirming texts', () => {
  const periods = [
    { id: 'a', inForceFrom: '2018-06-06', inForceTo: '2020-06-05', status: 'UNCONFIRMED' },
    { id: 'b', inForceFrom: '2020-06-05', inForceTo: '2021-04-04', status: 'UNCONFIRMED' },
    { id: 'c', inForceFrom: '2021-04-04', inForceTo: null, status: 'UNCONFIRMED' },
  ];
  it('moves a start earlier: the previous period is shortened first', () => {
    expect(planStartChange(periods, 'b', '2020-03-25')).toEqual({ ok: true, updates: [{ id: 'a', inForceTo: '2020-03-25' }, { id: 'b', inForceFrom: '2020-03-25' }] });
  });
  it('moves a start later: this period is shortened first', () => {
    expect(planStartChange(periods, 'c', '2021-08-12')).toEqual({ ok: true, updates: [{ id: 'c', inForceFrom: '2021-08-12' }, { id: 'b', inForceTo: '2021-08-12' }] });
  });
  it('moves the first period alone', () => {
    expect(planStartChange(periods, 'a', '2016-12-01')).toEqual({ ok: true, updates: [{ id: 'a', inForceFrom: '2016-12-01' }] });
  });
  it('refuses a start outside its neighbours, a bad date, or a confirmed period', () => {
    expect(planStartChange(periods, 'b', '2021-04-04').ok).toBe(false);
    expect(planStartChange(periods, 'b', '2018-06-06').ok).toBe(false);
    expect(planStartChange(periods, 'b', '25-03-2020').ok).toBe(false);
    expect(planStartChange(periods.map((p) => (p.id === 'a' ? { ...p, status: 'CONFIRMED' } : p)), 'b', '2020-03-25')).toMatchObject({ ok: false, reason: /confirmed/ });
  });
  it('merges a period only into an unconfirmed one just before it', () => {
    expect(canMerge(periods, 'b')).toEqual({ ok: true, intoId: 'a' });
    expect(canMerge(periods, 'a')).toMatchObject({ ok: false, reason: /no period just before/ });
    expect(canMerge(periods.map((p) => (p.id === 'b' ? { ...p, status: 'CONFIRMED' } : p)), 'c')).toMatchObject({ ok: false, reason: /confirmed/ });
    expect(canMerge(periods, 'zz').ok).toBe(false);
  });
  it('reads w.e.f. dates from footnotes', () => {
    expect(wefDates('1 Ins. by Act N o . 26 of 2021, sec.2 (w.e.f. 04 - 04 - 2021). | 2 Subs. by Act No. 8 of 2018 (w.r.e.f. 23 - 11 - 2017). | (w.e .f.   6 - 6 - 2018 ).')).toEqual(['2017-11-23', '2018-06-06', '2021-04-04']);
  });
});
