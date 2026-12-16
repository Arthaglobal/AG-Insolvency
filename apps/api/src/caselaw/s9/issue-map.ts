/**
 * Section 9 issue map (legal-intelligence pilot, docs/legal-intelligence-design.md, decisions 6-9).
 *
 * The points a corporate debtor raises against an operational creditor's application under s.9 of the
 * Insolvency and Bankruptcy Code, 2016, each with its ingredients or tests and the words that find it in
 * a paragraph of an order.
 *
 * STATUS: every point is UNVERIFIED until the owner confirms it (decision 7). The "candidate authorities"
 * are names to look at, not statements of what those orders hold: the paragraph review settles that.
 * Dates, periods and amounts are never worked out by a model: they come from ./dates.ts.
 *
 * The keys deliberately match the existing order-level keys in ../issues.ts where the point is the same
 * (pre-existing-dispute, operational-debt, demand-notice, threshold, limitation, section-10a), so an
 * order tagged at order level and a paragraph tagged here can be joined.
 */

export type S9IssueKey =
  | 'pre-existing-dispute'
  | 'operational-debt'
  | 'default'
  | 'demand-notice'
  | 'threshold'
  | 'limitation'
  | 'section-10a'
  | 'abuse-of-process';

export interface S9Ingredient {
  /** Short code, e.g. "PD-1", used on the review sheet. */
  code: string;
  /** The test or ingredient, in plain words. */
  text: string;
  /** Provision it comes from (section / rule), when it comes from the text of the law. */
  source?: string;
  /** Worked out by code (./dates.ts), never by a model. */
  computed?: boolean;
}

export interface S9Issue {
  key: S9IssueKey;
  label: string;
  /** Provisions involved (Code unless marked "AAA Rules", "Limitation Act" or "notification"). */
  provisions: string[];
  /** The question the Adjudicating Authority asks. */
  question: string;
  ingredients: S9Ingredient[];
  /** One hit from any of these suggests the point for a paragraph. */
  strong: RegExp[];
  /** Two different hits from these suggest it (on their own they are too common). */
  weak: RegExp[];
  /** The same words in plain English, for the reviewer. */
  keyWords: string;
  /** Supreme Court orders in the library to look at first. Names only; holdings unconfirmed. */
  candidateAuthorities: string[];
  status: 'UNVERIFIED' | 'CONFIRMED';
}

export const S9_ISSUE_MAP_VERSION = 's9-map-2026-12-14';

export const S9_ISSUES: S9Issue[] = [
  {
    key: 'pre-existing-dispute',
    label: 'Pre-existing dispute',
    provisions: ['5(6)', '8(2)(a)', '9(5)(ii)(d)'],
    question: 'Was there a real dispute about the debt (or a pending suit or arbitration) before the demand notice was received?',
    ingredients: [
      { code: 'PD-1', text: 'The dispute existed, or a suit or arbitration was pending, before the corporate debtor received the demand notice or invoice.', source: '8(2)(a)' },
      { code: 'PD-2', text: 'The corporate debtor brought it to the operational creditor\'s notice within 10 days of receiving the demand notice (or it is on record in an information utility).', source: '8(2), 9(5)(ii)(d)' },
      { code: 'PD-3', text: '"Dispute" covers the existence or amount of the debt, the quality of goods or services, or breach of a representation or warranty; the inclusive reading of s.5(6) is for confirmation.', source: '5(6)' },
      { code: 'PD-4', text: 'The Adjudicating Authority does not decide the dispute; it asks only whether there is a plausible contention needing further investigation, and rejects a patently feeble argument or a bare assertion not backed by evidence.' },
      { code: 'PD-5', text: 'A dispute raised for the first time after the notice (an afterthought) does not bar admission.' },
    ],
    strong: [/pre[- ]?existing dispute/i, /pre[- ]?existence of (?:a |the )?dispute/i, /existence of (?:a |the )?dispute/i, /notice of dispute/i, /plausible contention/i, /spurious(?:ly)? (?:dispute|defence)/i, /patently feeble/i, /grain from the chaff/i, /\bMobilox\b/i, /record of dispute/i, /9\s*\(5\)\s*\(ii\)\s*\(d\)/i, /8\s*\(2\)\s*\(a\)/i],
    weak: [/\bdispute(?:s|d)?\b/i, /arbitration/i, /\bsuit\b/i, /quality of (?:the )?(?:goods|services)/i, /bona fide/i, /moonshine/i],
    keyWords: 'pre-existing dispute; existence of a dispute; notice of dispute; record of dispute; plausible contention; spurious defence; patently feeble; grain from the chaff; Mobilox; s.9(5)(ii)(d); s.8(2)(a) — or two of: dispute, arbitration, suit, quality of goods/services, bona fide, moonshine',
    candidateAuthorities: ['Mobilox Innovations v. Kirusa Software (21.09.2017)', 'Transmission Corporation of A.P. v. Equipment Conductors and Cables (23.10.2018)', 'Kay Bouvet Engineering v. Overseas Infrastructure Alliances (10.08.2021)', 'S.S. Engineers v. HPCL (15.07.2022)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'operational-debt',
    label: 'Existence of an operational debt',
    provisions: ['3(6)', '3(11)', '5(20)', '5(21)'],
    question: 'Is the amount claimed an operational debt, and is the applicant an operational creditor?',
    ingredients: [
      { code: 'OD-1', text: 'There is a claim (a right to payment) and a debt: a liability or obligation in respect of a claim that is due from any person.', source: '3(6), 3(11)' },
      { code: 'OD-2', text: 'The claim is in respect of goods or services (including employment), or dues payable to the Government or a local authority under a law.', source: '5(21)' },
      { code: 'OD-3', text: 'The applicant is a person to whom the operational debt is owed, or to whom it has been legally assigned or transferred.', source: '5(20)' },
      { code: 'OD-4', text: 'It is not a financial debt (no disbursal against the consideration for the time value of money).', source: '5(8)' },
    ],
    strong: [/operational debt/i, /5\s*\(\s*21\s*\)/, /5\s*\(\s*20\s*\)/, /goods or services/i, /supply of (?:goods|services|material)/i],
    weak: [/operational creditor/i, /\binvoice/i, /\bclaim\b/i, /advance (?:payment|amount)/i, /security deposit/i, /\bdues\b/i],
    keyWords: 'operational debt; s.5(21); s.5(20); goods or services; supply of goods/services — or two of: operational creditor, invoice, claim, advance payment, security deposit, dues',
    candidateAuthorities: ['Consolidated Construction Consortium v. Hitro Energy Solutions (04.02.2022)', 'Mobilox Innovations v. Kirusa Software (21.09.2017)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'default',
    label: 'Default',
    provisions: ['3(12)', '4', '9(5)(i)(b)'],
    question: 'Did the corporate debtor fail to pay a debt (in whole or part) that had become due and payable, and has it not since been paid?',
    ingredients: [
      { code: 'DF-1', text: 'The whole or part of the debt had become due and payable (date of default fixed by the invoice terms or agreement).', source: '3(12)' },
      { code: 'DF-2', text: 'It was not paid by the corporate debtor.', source: '3(12)' },
      { code: 'DF-3', text: 'The unpaid operational debt has not been repaid before the order on the application.', source: '9(5)(ii)(b)' },
      { code: 'DF-4', text: 'The date of default is fixed from the documents; the code then works out threshold, s.10A and limitation from it.', computed: true },
    ],
    strong: [/date of default/i, /\bin default\b/i, /committed (?:a )?default/i, /3\s*\(\s*12\s*\)/, /due and payable/i, /occurrence of (?:a )?default/i],
    weak: [/\bdefault/i, /non-?payment/i, /\bunpaid\b/i, /\boutstanding\b/i],
    keyWords: 'date of default; in default; committed default; s.3(12); due and payable; occurrence of default — or two of: default, non-payment, unpaid, outstanding',
    candidateAuthorities: ['Innoventive (s.7, for "default" generally; not in the Section 9 set)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'demand-notice',
    label: 'Demand notice: form, service, who may sign, the 10-day wait',
    provisions: ['8(1)', '8(2)', '9(1)', '9(3)', 'AAA Rules r.5 (Forms 3 and 4)', 'AAA Rules r.6 (Form 5)'],
    question: 'Was a proper demand notice or invoice delivered, did 10 days pass without payment or notice of dispute, and is the application complete?',
    ingredients: [
      { code: 'DN-1', text: 'Demand notice in Form 3, or a copy of the invoice with Form 4, delivered to the corporate debtor.', source: '8(1); AAA Rules r.5' },
      { code: 'DN-2', text: 'Mode of delivery and address as rule 5 requires (check the rule\'s text in the law library, unconfirmed).', source: 'AAA Rules r.5(2)' },
      { code: 'DN-3', text: 'Signed by the operational creditor or a person authorised to act for it; whether a lawyer may send it is a question for the authorities.', source: 'Form 3' },
      { code: 'DN-4', text: 'Ten days have passed from delivery without payment or a notice of dispute before the application is filed.', source: '8(2), 9(1)', computed: true },
      { code: 'DN-5', text: 'Application in Form 5 with the documents s.9(3) requires (invoice or notice, affidavit of no notice of dispute, bank certificate if available, other information).', source: '9(3); AAA Rules r.6' },
      { code: 'DN-6', text: 'Defects are cured within 7 days of the Authority\'s notice before rejection (proviso to 9(5)).', source: '9(5) proviso' },
    ],
    strong: [/demand notice/i, /form[- ]?(?:3|4|5)\b/i, /section 8\s*\(\s*1\s*\)/i, /notice under section 8/i, /9\s*\(\s*3\s*\)\s*\(\s*c\s*\)/i, /rule 5\b/i, /served (?:on|upon) the corporate debtor/i, /delivery of (?:the )?(?:demand )?notice/i],
    weak: [/\bdelivered\b|\bdelivery\b/i, /\bserved\b|\bservice of (?:the )?notice/i, /\bsigned\b/i, /\bauthori[sz]ed\b/i, /\blawyer\b|\badvocate\b/i, /registered office/i, /\bincomplete\b/i],
    keyWords: 'demand notice; Form 3/4/5; s.8(1); notice under section 8; s.9(3)(c); rule 5; served on the corporate debtor; delivery of notice — or two of: delivered, served, signed, authorised, lawyer/advocate, registered office, incomplete',
    candidateAuthorities: ['Macquarie Bank v. Shilpi Cable Technologies (15.12.2017)', 'Surendra Trading Company v. Juggilal Kamlapat Jute Mills (19.09.2017)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'threshold',
    label: 'Minimum amount of default (threshold)',
    provisions: ['4', 'notification S.O. 1205(E), 24.03.2020'],
    question: 'Is the amount in default at least the minimum that applied to this application?',
    ingredients: [
      { code: 'TH-1', text: 'Rs 1 lakh before 24.03.2020; Rs 1 crore from 24.03.2020 (s.4 proviso and the notification).', source: '4', computed: true },
      { code: 'TH-2', text: 'Which date decides the threshold (date of filing or date of default) is for the authorities; the code shows both.', computed: true },
      { code: 'TH-3', text: 'What counts towards the amount (principal, interest, invoices aggregated, amounts admitted or disputed) is for the authorities.' },
    ],
    strong: [/threshold/i, /minimum amount of default/i, /(?:rs\.?|₹|rupees)\s*(?:one|1)\s*(?:crore|lakh)/i, /one (?:crore|lakh) rupees/i, /section 4\b/i, /S\.\s*O\.\s*1205/i],
    weak: [/\bcrore\b/i, /\blakh\b/i, /pecuniary/i],
    keyWords: 'threshold; minimum amount of default; Rs 1 crore / 1 lakh; section 4; S.O. 1205 — or two of: crore, lakh, pecuniary',
    candidateAuthorities: [],
    status: 'UNVERIFIED',
  },
  {
    key: 'limitation',
    label: 'Limitation',
    provisions: ['238A', 'Limitation Act s.18, Art. 137', 'Supreme Court suo motu WP(C) 3/2020'],
    question: 'Was the application filed within three years from the date of default, after allowing any acknowledgement and any excluded period?',
    ingredients: [
      { code: 'LM-1', text: 'The Limitation Act applies (s.238A); Article 137 gives three years from the date the right to apply accrues, i.e. the date of default.', source: '238A', computed: true },
      { code: 'LM-2', text: 'A written acknowledgement signed before the period ends starts a fresh period (s.18 Limitation Act).', source: 'Limitation Act s.18' },
      { code: 'LM-3', text: 'The period 15.03.2020 to 28.02.2022 is excluded under the Supreme Court\'s suo motu orders (90 days from 01.03.2022 at least).', computed: true },
      { code: 'LM-4', text: 'Time spent in other proceedings (s.14 Limitation Act) is a question for the authorities.' },
    ],
    strong: [/period of limitation/i, /limitation act/i, /time[- ]barred/i, /barred by (?:the law of )?limitation/i, /article 137/i, /238A/, /acknowledg(?:e)?ment of (?:debt|liability)/i, /section 18 of the limitation act/i],
    weak: [/limitation/i, /three years/i, /\bdelay\b/i, /balance sheet/i],
    keyWords: 'period of limitation; Limitation Act; time-barred; barred by limitation; Article 137; s.238A; acknowledgement of debt; s.18 Limitation Act — or two of: limitation, three years, delay, balance sheet',
    candidateAuthorities: ['B.K. Educational Services v. Parag Gupta and Associates (11.10.2018)', 'Sesh Nath Singh v. Baidyabati Sheoraphuli Co-op Bank (22.03.2021)', 'Dena Bank v. C. Shivakumar Reddy (04.08.2021)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'section-10a',
    label: 'Section 10A: defaults during the COVID period',
    provisions: ['10A'],
    question: 'Was the default committed on or after 25.03.2020 and within the s.10A period (up to 24.03.2021)?',
    ingredients: [
      { code: '10A-1', text: 'No application under s.7, 9 or 10 may ever be filed for a default committed on or after 25.03.2020 for six months, extended to one year (to 24.03.2021).', source: '10A', computed: true },
      { code: '10A-2', text: 'Defaults before 25.03.2020 are not covered (Explanation to s.10A).', source: '10A Explanation', computed: true },
      { code: '10A-3', text: 'Whether s.10A reaches applications filed before 05.06.2020, and a default that continues past the period, are questions for the authorities.' },
    ],
    strong: [/\b10A\b/, /10-A\b/, /covid/i, /pandemic/i, /25(?:th)?[.\s]*(?:march|03)[.,\s]*2020/i],
    weak: [/suspension/i, /lockdown/i],
    keyWords: '10A; COVID; pandemic; 25 March 2020 — or two of: suspension, lockdown',
    candidateAuthorities: ['Ramesh Kymal v. Siemens Gamesa Renewable Power (09.02.2021)'],
    status: 'UNVERIFIED',
  },
  {
    key: 'abuse-of-process',
    label: 'Abuse of process; fraudulent or malicious initiation (s.65)',
    provisions: ['65', '9'],
    question: 'Is the application a recovery or pressure tactic, or filed fraudulently or with malicious intent for a purpose other than resolution?',
    ingredients: [
      { code: 'AB-1', text: 'The proceeding was started fraudulently or with malicious intent for a purpose other than resolution or liquidation.', source: '65(1)' },
      { code: 'AB-2', text: 'The Code is not a debt-recovery forum; using it as a pressure tactic is an argument the authorities address.' },
      { code: 'AB-3', text: 'Penalty and costs are separate from rejection of the application.', source: '65' },
    ],
    strong: [/section 65\b/i, /fraudulent(?:ly)? or (?:with )?malicious/i, /malicious(?:ly)?/i, /abuse of (?:the )?process/i, /recovery (?:proceeding|mechanism|forum|tool)/i, /pressure tactic/i, /arm[- ]twist/i],
    weak: [/oblique/i, /mala fide/i, /\bcollusi/i, /\bcosts\b/i],
    keyWords: 'section 65; fraudulently or with malicious intent; malicious; abuse of process; recovery proceeding/mechanism; pressure tactic; arm-twisting — or two of: oblique, mala fide, collusion, costs',
    candidateAuthorities: ['Transmission Corporation of A.P. v. Equipment Conductors and Cables (23.10.2018)', 'Swiss Ribbons (2019, s.7/9 constitutional; not in the Section 9 set)'],
    status: 'UNVERIFIED',
  },
];

const BY_KEY = new Map(S9_ISSUES.map((i) => [i.key, i]));
export const s9IssueLabel = (k: string) => BY_KEY.get(k as S9IssueKey)?.label ?? k;
export const S9_ISSUE_KEYS = S9_ISSUES.map((i) => i.key);

export interface IssueHit {
  key: S9IssueKey;
  score: number;
  /** The words that matched, for the reviewer to see why. */
  words: string[];
}

/** Issue points a paragraph touches, by keyword: one strong word, or two different weak words. */
export function suggestS9Issues(text: string): IssueHit[] {
  const hits: IssueHit[] = [];
  for (const i of S9_ISSUES) {
    const strong = i.strong.map((r) => text.match(r)?.[0]).filter((w): w is string => !!w);
    const weak = i.weak.map((r) => text.match(r)?.[0]).filter((w): w is string => !!w);
    if (strong.length >= 1 || weak.length >= 2) hits.push({ key: i.key, score: strong.length * 2 + weak.length, words: [...strong, ...weak] });
  }
  return hits.sort((a, b) => b.score - a.score);
}
