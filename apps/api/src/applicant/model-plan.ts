/**
 * Model resolution plan: the chapters a CIRP resolution plan is usually built from, with what each
 * must cover. DRAFT for the legal reviewer: references are to the Code (s.29A, s.30) and the CIRP
 * Regulations (regs. 36B, 37, 38, 39) as generally understood; VRC's own model plan (prepared for a
 * bid) will replace the guidance text when uploaded.
 */
export interface Chapter { key: string; title: string; guidance: string; basis: string; mandatory: boolean }

export const MODEL_PLAN: Chapter[] = [
  { key: 'summary', title: 'Executive summary', guidance: 'The applicant, the plan value, upfront and deferred payments, treatment of each class, the business plan in brief, the implementation period.', basis: 'Practice', mandatory: true },
  { key: 'applicant', title: 'The resolution applicant', guidance: 'Constitution, promoters, group, net worth and turnover (with certificates), experience in the sector, past resolutions, contact and authorised representative.', basis: 'RFRP; reg. 36B', mandatory: true },
  { key: 'eligibility', title: 'Eligibility under section 29A and declarations', guidance: 'Affidavit that the applicant and connected persons are not ineligible under s.29A; statement of beneficial ownership and affidavit under reg. 38(3A); undertakings asked for in the RFRP; confidentiality undertaking under s.29(2).', basis: 's.29A, s.30(1); reg. 38(3A), 39(1)', mandatory: true },
  { key: 'company', title: 'The corporate debtor and reasons for distress', guidance: 'Business, assets, operations and the causes of default, drawing on the information memorandum; what the plan does about each cause.', basis: 'Practice; IM (reg. 36)', mandatory: false },
  { key: 'business', title: 'Business plan and turnaround', guidance: 'Revenue model, capital expenditure, working capital, operations, employees, projections for the plan period, and how the plan maximises the value of the company.', basis: 'reg. 38(1A), 38(3)', mandatory: true },
  { key: 'financial', title: 'Financial proposal and sources of funds', guidance: 'Total plan value; upfront and deferred amounts with dates; equity, debt and other sources of funds with evidence of means; any non-cash consideration.', basis: 'reg. 38(3)(d), RFRP', mandatory: true },
  { key: 'cirpCosts', title: 'Payment of CIRP costs', guidance: 'Full payment of the insolvency resolution process costs in priority to other debts, with the timing.', basis: 's.30(2)(a); reg. 38(1)(a)', mandatory: true },
  { key: 'operational', title: 'Operational creditors', guidance: 'Payment of not less than the amount they would receive in liquidation under s.53, or under the s.53 order of distribution if the plan value were distributed, whichever is higher; paid in priority to financial creditors.', basis: 's.30(2)(b)(i); reg. 38(1)(b)', mandatory: true },
  { key: 'dissenting', title: 'Dissenting financial creditors', guidance: 'Payment to financial creditors who do not vote in favour of not less than their liquidation entitlement under s.53(1), in priority to assenting financial creditors.', basis: 's.30(2)(b)(ii); reg. 38(1)(c)', mandatory: true },
  { key: 'financialCreditors', title: 'Financial creditors', guidance: 'Treatment of secured and unsecured financial creditors, by class; related-party financial creditors; any conversion to equity or new instruments.', basis: 's.30(4); reg. 38', mandatory: true },
  { key: 'workmen', title: 'Workmen and employees', guidance: "Workmen's and employees' dues, provident fund and gratuity, continuity of employment.", basis: 's.53; practice', mandatory: true },
  { key: 'statutory', title: 'Government and statutory dues', guidance: 'Treatment of tax and other statutory dues admitted in the process; claims not part of the plan stand extinguished on approval (to be stated).', basis: 's.31(1); case law', mandatory: true },
  { key: 'stakeholders', title: 'Interests of all stakeholders', guidance: 'How the plan deals with the interests of all stakeholders, including financial and operational creditors.', basis: 'reg. 38(1A)', mandatory: true },
  { key: 'management', title: 'Management and control; implementation and supervision', guidance: 'Term of the plan and implementation schedule; management and control of the business during the term; monitoring committee and adequate means for supervising implementation.', basis: 's.30(2)(c), (d); reg. 38(2)', mandatory: true },
  { key: 'performance', title: 'Performance security', guidance: 'Nature, value and duration of the performance security as specified in the RFRP, and how it is furnished.', basis: 'reg. 36B(4A)', mandatory: true },
  { key: 'reliefs', title: 'Reliefs, concessions and approvals', guidance: 'Reliefs and waivers sought, approvals needed (including competition approval before CoC approval where needed), conditions precedent.', basis: 's.31(4); practice', mandatory: false },
  { key: 'compliance', title: 'Compliance statement', guidance: 'A table showing how the plan meets each requirement of s.30(2) and regs. 37 and 38, with page references.', basis: 's.30(2); regs. 37, 38', mandatory: true },
  { key: 'annexures', title: 'Annexures', guidance: 'Affidavits, board resolution authorising the applicant, net worth certificate, proof of funds, earnest money / performance guarantee, and other papers the RFRP asks for.', basis: 'RFRP', mandatory: true },
];

export const REVISION_REASONS = { RP_ASKED: 'Revised as asked by the RP / CoC', IMPROVE_BID: 'Revised to improve our bid', OTHER: 'Other revision' } as const;
export const DEPOSIT_KINDS = { APPLICATION_FEE: 'Application fee', EMD: 'Earnest money deposit', PERFORMANCE_BG: 'Performance bank guarantee', OTHER: 'Other deposit / guarantee' } as const;
export const DEPOSIT_STATUS = { DUE: 'Due', PAID: 'Paid', BG_ISSUED: 'Guarantee issued', RETURNED: 'Returned / released', INVOKED: 'Invoked', FORFEITED: 'Forfeited' } as const;

/** Chapters the applicant has not yet filled (mandatory ones only). */
export function missingChapters(sections: Record<string, string>): string[] {
  return MODEL_PLAN.filter((c) => c.mandatory && !(sections[c.key] ?? '').trim()).map((c) => c.title);
}
