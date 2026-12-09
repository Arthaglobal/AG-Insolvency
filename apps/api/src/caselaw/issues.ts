/**
 * Points of law used to tag orders in the case-law library. DRAFT for the legal reviewer
 * (docs/decisions.md D33): the list, the grouping and the keyword rules are to be confirmed.
 *
 * A rule only SUGGESTS a tag from words in the order's text; tags stay "unverified" until a member
 * of the practice confirms them. A suggestion is a pointer for retrieval, never a statement of what
 * the order holds.
 */
export interface Issue {
  key: string;
  label: string;
  stage: 'ADMISSION' | 'CIRP' | 'RESOLUTION' | 'LIQUIDATION' | 'PERSONAL' | 'GENERAL';
  /** Sections of the Code usually involved (for display and for matching to a case). */
  sections: string[];
  /** Each pattern found adds one point; the issue is suggested at `min` points (default 2). */
  patterns: RegExp[];
  min?: number;
}

export const ISSUES: Issue[] = [
  // Admission
  { key: 'financial-debt', label: 'Whether a financial debt (disbursal against time value of money)', stage: 'ADMISSION', sections: ['5(8)', '7'], patterns: [/financial debt/gi, /time value of money/gi, /disburs/gi] },
  { key: 'operational-debt', label: 'Whether an operational debt / operational creditor', stage: 'ADMISSION', sections: ['5(20)', '5(21)', '9'], patterns: [/operational debt/gi, /operational creditor/gi, /goods or services/gi] },
  { key: 'default-proof', label: 'Proof of debt and default (records of information utility, books)', stage: 'ADMISSION', sections: ['3(12)', '7(3)', '7(5)'], patterns: [/information utility/gi, /\bNeSL\b/g, /record of default/gi, /proof of (?:debt|default)/gi] },
  { key: 'limitation', label: 'Limitation for the application (Article 137; date of default)', stage: 'ADMISSION', sections: ['238A'], patterns: [/limitation/gi, /article 137/gi, /238A/g, /barred by (?:the law of )?limitation/gi, /time[- ]barred/gi] },
  { key: 'acknowledgement', label: 'Acknowledgement of debt / balance sheet entries extending limitation', stage: 'ADMISSION', sections: ['238A'], patterns: [/acknowledg(?:e)?ment of (?:debt|liability)/gi, /section 18 of the limitation act/gi, /balance sheet/gi], min: 2 },
  { key: 'pre-existing-dispute', label: 'Pre-existing dispute (operational creditor)', stage: 'ADMISSION', sections: ['8', '9(5)'], patterns: [/pre-?existing dispute/gi, /existence of (?:a )?dispute/gi, /Mobilox/gi] },
  { key: 'demand-notice', label: 'Demand notice: form, service, reply', stage: 'ADMISSION', sections: ['8'], patterns: [/demand notice/gi, /form[- ]?3\b/gi, /form[- ]?4\b/gi, /section 8\b/gi] },
  { key: 'threshold', label: 'Minimum default (₹1 crore threshold)', stage: 'ADMISSION', sections: ['4'], patterns: [/threshold/gi, /(?:rs\.?|₹)\s*1 crore/gi, /one crore/gi, /minimum amount of default/gi] },
  { key: 'section-10a', label: 'Section 10A bar (defaults during the COVID period)', stage: 'ADMISSION', sections: ['10A'], patterns: [/10A/g, /covid/gi, /25(?:th)?\.?\s*(?:march|03)\.?,?\s*2020/gi], min: 1 },
  { key: 'admission-discretion', label: 'Discretion to admit a s.7 application (Vidarbha line)', stage: 'ADMISSION', sections: ['7(5)'], patterns: [/Vidarbha/gi, /\bmay\b admit/gi, /discretion/gi] },
  { key: 'homebuyers', label: 'Allottees / homebuyers as financial creditors; class threshold', stage: 'ADMISSION', sections: ['5(8)(f)', '7'], patterns: [/allottee/gi, /home ?buyer/gi, /real estate project/gi, /\bRERA\b/g] },
  { key: 'guarantor', label: 'Corporate / personal guarantor liability', stage: 'ADMISSION', sections: ['60(2)', '95'], patterns: [/guarantor/gi, /guarantee/gi, /co-?extensive/gi] },
  { key: 'withdrawal-settlement', label: 'Withdrawal / settlement (s.12A, Form FA)', stage: 'ADMISSION', sections: ['12A'], patterns: [/12A/g, /withdraw(?:al)? of (?:the )?(?:application|petition)/gi, /settlement (?:agreement|proposal|terms|amount|with)/gi, /one[- ]time settlement|\bOTS\b/g, /form FA/gi] },
  { key: 'malicious-fraudulent', label: 'Fraudulent or malicious initiation (s.65)', stage: 'ADMISSION', sections: ['65'], patterns: [/section 65\b/gi, /fraudulent(?:ly)? or (?:with )?malicious/gi, /malicious intent/gi], min: 1 },
  { key: 'arbitration-overlap', label: 'Arbitration or other proceedings pending alongside the application', stage: 'ADMISSION', sections: ['9', '238'], patterns: [/arbitra/gi, /section 238\b/gi, /overrid/gi] },

  // CIRP
  { key: 'moratorium', label: 'Moratorium: scope and actions barred', stage: 'CIRP', sections: ['14'], patterns: [/moratorium/gi, /section 14\b/gi] },
  { key: 'essential-supplies', label: 'Essential supplies / licences during CIRP', stage: 'CIRP', sections: ['14(2)', '14(2A)'], patterns: [/essential (?:goods|services|supplies)/gi, /14\(2A?\)/g, /licen[cs]e/gi], min: 2 },
  { key: 'claims', label: 'Claims: filing, verification, late claims, admission by IRP/RP', stage: 'CIRP', sections: ['18', '25'], patterns: [/claim(?:s)? (?:filed|submitted|verified|admitted|rejected)/gi, /late claim/gi, /verification of claim/gi, /regulation 12/gi] },
  { key: 'coc-composition', label: 'Constitution of the CoC; related parties; voting share', stage: 'CIRP', sections: ['21', '5(24)'], patterns: [/committee of creditors/gi, /related party/gi, /voting share/gi, /constitution of (?:the )?CoC/gi] },
  { key: 'coc-commercial-wisdom', label: 'Commercial wisdom of the CoC and limits of judicial review', stage: 'RESOLUTION', sections: ['30(2)', '31'], patterns: [/commercial wisdom/gi, /K\.? ?Sashidhar/gi, /Essar Steel/gi, /judicial review/gi] },
  { key: 'rp-replacement', label: 'Appointment, confirmation or replacement of IRP/RP', stage: 'CIRP', sections: ['16', '22', '27'], patterns: [/replace(?:ment)? of (?:the )?(?:IRP|RP|resolution professional)/gi, /section 22\b/gi, /section 27\b/gi] },
  { key: 'cirp-costs', label: 'Insolvency resolution process costs and RP fees', stage: 'CIRP', sections: ['5(13)'], patterns: [/(?:insolvency resolution process|CIRP) cost/gi, /fee(?:s)? of (?:the )?(?:IRP|RP|resolution professional)/gi, /5\(13\)/g] },
  { key: 'interim-finance', label: 'Interim finance; running the company as a going concern', stage: 'CIRP', sections: ['5(15)', '20'], patterns: [/interim finance/gi, /going concern/gi, /section 20\b/gi] },
  { key: 'exclusion-extension', label: 'Extension of CIRP period / exclusion of time; 330-day limit', stage: 'CIRP', sections: ['12'], patterns: [/extension of (?:the )?(?:CIRP|period)/gi, /exclusion of (?:the )?(?:time|period)/gi, /330 days/gi, /180 days/gi] },
  { key: 'pufe', label: 'Avoidance transactions: preferential, undervalued, fraudulent, extortionate (PUFE)', stage: 'CIRP', sections: ['43', '45', '50', '66'], patterns: [/preferential/gi, /undervalued/gi, /fraudulent trading/gi, /extortionate/gi, /avoidance (?:application|transaction)/gi, /section 4[3-9]\b|section 50\b|section 66\b/gi] },
  { key: 'forensic-audit', label: 'Forensic / transaction audit', stage: 'CIRP', sections: ['43', '66'], patterns: [/forensic audit/gi, /transaction audit/gi], min: 1 },
  { key: 'set-off', label: 'Set-off, adjustment and appropriation after commencement', stage: 'CIRP', sections: ['14'], patterns: [/set[- ]off/gi, /mutual (?:credits|debits|dealings)/gi, /appropriat(?:e|ed|ion) (?:of|towards|against)/gi, /insolvency set[- ]off|regulation 29/gi] },
  { key: 'ed-pmla-tax', label: 'Government dues, ED/PMLA attachment, tax authorities', stage: 'CIRP', sections: ['14', '32A', '53'], patterns: [/\bPMLA\b/g, /Enforcement Directorate/gi, /income tax/gi, /\bGST\b/g, /government dues/gi, /32A/g] },

  // Resolution
  { key: 'section-29a', label: 'Eligibility of resolution applicants (s.29A)', stage: 'RESOLUTION', sections: ['29A'], patterns: [/29A/g, /ineligib/gi], min: 1 },
  { key: 'resolution-plan', label: 'Resolution plan: contents, distribution, approval', stage: 'RESOLUTION', sections: ['30', '31'], patterns: [/resolution plan/gi, /section 30\b/gi, /section 31\b/gi] },
  { key: 'plan-binding', label: 'Approved plan binding; extinguishment of claims not in the plan', stage: 'RESOLUTION', sections: ['31(1)'], patterns: [/binding on/gi, /clean slate/gi, /Ghanashyam Mishra/gi, /extinguish/gi] },
  { key: 'dissenting-fc', label: 'Dissenting financial creditors and distribution under s.30(2)(b)', stage: 'RESOLUTION', sections: ['30(2)(b)', '53'], patterns: [/dissenting (?:financial )?creditor/gi, /30\(2\)\(b\)/g] },
  { key: 'plan-withdrawal', label: 'Withdrawal or modification of a plan by the applicant', stage: 'RESOLUTION', sections: ['31'], patterns: [/withdraw(?:al)? of (?:the )?resolution plan/gi, /modif(?:y|ication) of (?:the )?(?:approved )?resolution plan/gi, /Ebix/gi] },
  { key: 'plan-implementation', label: 'Implementation, monitoring committee, failure of the plan', stage: 'RESOLUTION', sections: ['33(3)', '74'], patterns: [/monitoring committee/gi, /implementation of (?:the )?resolution plan/gi, /33\(3\)/g, /section 74\b/gi] },

  // Liquidation
  { key: 'liquidation-order', label: 'Order of liquidation and its grounds', stage: 'LIQUIDATION', sections: ['33'], patterns: [/order of liquidation/gi, /liquidation (?:order|of the corporate debtor)/gi, /section 33\b/gi] },
  { key: 'waterfall', label: 'Distribution waterfall (s.53); workmen dues; secured creditor rights', stage: 'LIQUIDATION', sections: ['52', '53'], patterns: [/section 53\b/gi, /waterfall/gi, /workmen(?:'s)? dues/gi, /section 52\b/gi] },
  { key: 'going-concern-sale', label: 'Sale as a going concern; compromise or arrangement in liquidation', stage: 'LIQUIDATION', sections: ['35', '230 CA'], patterns: [/going concern sale|sale as a going concern/gi, /scheme of compromise/gi, /section 230/gi] },

  // Personal insolvency
  { key: 'personal-guarantor', label: 'Insolvency of personal guarantors (Part III)', stage: 'PERSONAL', sections: ['95', '96', '97', '100'], patterns: [/personal guarantor/gi, /section 9[5-9]\b|section 100\b/gi, /interim moratorium/gi] },

  // General
  { key: 'jurisdiction-nclt', label: 'Jurisdiction and powers of NCLT (s.60(5), inherent powers)', stage: 'GENERAL', sections: ['60(5)'], patterns: [/60\(5\)/g, /residuary jurisdiction/gi, /inherent power/gi, /rule 11/gi] },
  { key: 'appeal-limitation', label: 'Appeal: limitation, condonation, certified copy', stage: 'GENERAL', sections: ['61', '62'], patterns: [/section 61\b/gi, /section 62\b/gi, /condon(?:e|ation) of delay/gi, /certified copy/gi] },
  { key: 'ip-conduct', label: 'Conduct and discipline of insolvency professionals', stage: 'GENERAL', sections: ['208', '220'], patterns: [/code of conduct/gi, /disciplinary committee/gi, /show cause notice/gi, /section 220\b/gi] },
];

export const ISSUE_KEYS = ISSUES.map((i) => i.key);
const BY_KEY = new Map(ISSUES.map((i) => [i.key, i]));
export const issueLabel = (k: string) => BY_KEY.get(k)?.label ?? k;

/** Suggested issues for an order's text, strongest first (score = patterns found). */
export function suggestIssues(text: string, limit = 6): string[] {
  const scored: { key: string; score: number }[] = [];
  for (const i of ISSUES) {
    let score = 0;
    for (const p of i.patterns) { p.lastIndex = 0; if (p.test(text)) score++; p.lastIndex = 0; }
    if (score >= (i.min ?? 2)) scored.push({ key: i.key, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.key);
}
