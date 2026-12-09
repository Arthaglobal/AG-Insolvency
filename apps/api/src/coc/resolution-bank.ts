/**
 * The CoC resolution bank (as AGCSCM's resolution bank): draft resolutions of the committee of
 * creditors as structured templates. Each names the voting class from the rule pack (which sets the
 * majority), the provision it rests on, the particulars it needs, the documents to place before the
 * committee, and — for creditors — what to weigh before voting and the questions to raise.
 *
 * DRAFT for the legal reviewer (docs/decisions.md D36): wording, classes and provisions to be
 * confirmed. The wording is a starting draft for the RP to edit; the advice is general guidance for
 * creditors to test the proposal, not advice on how to vote.
 */

export type ParamType = 'text' | 'longtext' | 'date' | 'number' | 'money';
export interface TemplateParam { key: string; label: string; type: ParamType; required?: boolean; hint?: string }
export interface VoterAdvice {
  /** Reasons a creditor may support the proposal. */
  pros: string[];
  /** Risks or reasons for caution. */
  cons: string[];
  /** Questions to raise at the meeting before voting. */
  questions: string[];
}
export interface CocTemplate {
  key: string;
  version: number;
  group: string;
  title: string;
  /** Rule pack threshold key (ROUTINE, SECTION_28, EXTEND_CIRP …); null: for noting or discussion only. */
  cls: string | null;
  basis: string;
  params: TemplateParam[];
  text: string;
  /** Note for the members (what is proposed and why), placed with the agenda. */
  explanatory: string;
  documents: string[];
  advice: VoterAdvice;
}

const p = (key: string, label: string, type: ParamType = 'text', hint?: string): TemplateParam => ({ key, label, type, required: true, ...(hint ? { hint } : {}) });

export const COC_TEMPLATES: CocTemplate[] = [
  // ---- Appointment and fees -------------------------------------------------------------------
  {
    key: 'confirm-irp-as-rp', version: 1, group: 'Appointment and fees', title: 'Confirm the IRP as the resolution professional', cls: 'RP_APPOINT_OR_REPLACE', basis: 's.22(2)–(3)(a)',
    params: [p('irpName', 'Name of the IRP'), p('regNo', 'IBBI registration number'), p('afaValidTo', 'Authorisation for assignment valid until', 'date')],
    text: 'RESOLVED THAT {{irpName}} (IBBI Reg. No. {{regNo}}; authorisation for assignment valid until {{afaValidTo}}), the interim resolution professional, be and is hereby appointed as the resolution professional of the corporate debtor under section 22 of the Insolvency and Bankruptcy Code, 2016.',
    explanatory: 'At its first meeting the committee decides whether to appoint the IRP as the resolution professional or to replace the IRP. The IRP has given written consent and holds a valid authorisation for assignment.',
    documents: ['Written consent of the IRP (Form AA)', 'Authorisation for assignment', 'Disclosure of relationships (independence)'],
    advice: {
      pros: ['Continuity: the IRP already knows the company, its records and its claims.', 'No hand-over delay in a time-bound process.'],
      cons: ['Fees and costs so far should be examined before confirming.', 'Independence and capacity (other assignments, team) should be satisfactory.'],
      questions: ['What has been done in the first 30 days, and what is the 90-day plan?', 'What are the proposed fees, and how are they structured (fixed, success-linked)?', 'How many other assignments does the IRP hold, and who is on the team?', 'Any relationship with the corporate debtor, its promoters or creditors?'],
    },
  },
  {
    key: 'replace-irp', version: 1, group: 'Appointment and fees', title: 'Replace the IRP with another resolution professional', cls: 'RP_APPOINT_OR_REPLACE', basis: 's.22(2), 22(3)(b), 22(4)',
    params: [p('newRpName', 'Proposed resolution professional'), p('newRegNo', 'IBBI registration number'), p('irpName', 'Name of the IRP being replaced')],
    text: 'RESOLVED THAT {{newRpName}} (IBBI Reg. No. {{newRegNo}}) be appointed as the resolution professional of the corporate debtor in place of {{irpName}}, the interim resolution professional, and that the name of the proposed resolution professional be forwarded to the Adjudicating Authority along with his written consent, under section 22 of the Code.',
    explanatory: 'The committee may replace the IRP. The proposed RP has given written consent; the Adjudicating Authority confirms the appointment after IBBI\'s confirmation that no disciplinary proceedings are pending.',
    documents: ['Written consent of the proposed RP (Form AA)', 'Authorisation for assignment', 'Fee proposal', 'Disclosure of relationships'],
    advice: {
      pros: ['A fresh professional where the IRP\'s conduct, capacity or fees are unsatisfactory.'],
      cons: ['Hand-over takes time in a time-bound process.', 'The IRP\'s fees and costs still need ratification.'],
      questions: ['Why replace now, and what will the new RP do differently?', 'What is the proposed RP\'s fee and team?', 'How will the hand-over be completed without losing time?'],
    },
  },
  {
    key: 'replace-rp', version: 1, group: 'Appointment and fees', title: 'Replace the resolution professional', cls: 'RP_APPOINT_OR_REPLACE', basis: 's.27',
    params: [p('rpName', 'Name of the RP to be replaced'), p('newRpName', 'Proposed resolution professional'), p('newRegNo', 'IBBI registration number')],
    text: 'RESOLVED THAT the committee of creditors proposes to replace {{rpName}}, the resolution professional, with {{newRpName}} (IBBI Reg. No. {{newRegNo}}), and that an application be made to the Adjudicating Authority under section 27 of the Code for the appointment of the proposed resolution professional.',
    explanatory: 'Under section 27 the committee may, at any time during the process, resolve to replace the resolution professional with another, with that professional\'s written consent.',
    documents: ['Written consent of the proposed RP', 'Authorisation for assignment', 'Reasons for replacement'],
    advice: {
      pros: ['Corrects a process that is not moving or not being run in the creditors\' interest.'],
      cons: ['Delay and cost; a change late in the process can harm value.'],
      questions: ['What specific failures are alleged, and has the RP been heard?', 'What will the replacement cost in time and fees?'],
    },
  },
  {
    key: 'ratify-irp-costs', version: 1, group: 'Appointment and fees', title: 'Ratify the IRP\'s fees and the insolvency resolution process costs incurred', cls: 'ROUTINE', basis: 's.5(13); reg. 33',
    params: [p('fromDate', 'From', 'date'), p('toDate', 'To', 'date'), p('amount', 'Amount (₹)', 'money')],
    text: 'RESOLVED THAT the fees of the interim resolution professional and the insolvency resolution process costs incurred from {{fromDate}} to {{toDate}}, amounting to ₹{{amount}} as detailed in the statement placed before the meeting, be and are hereby ratified as insolvency resolution process costs.',
    explanatory: 'Costs incurred by the IRP become insolvency resolution process costs to the extent ratified by the committee. The statement shows each item with vouchers.',
    documents: ['Statement of CIRP costs with vouchers', 'Fee terms of the IRP'],
    advice: {
      pros: ['Costs properly incurred to keep the company running protect value for all creditors.'],
      cons: ['Unsupported or excessive items reduce recoveries; ratification makes them priority costs.'],
      questions: ['Which items are not supported by vouchers?', 'Are professional fees in line with the market and the work done?', 'Were any costs incurred for parties related to the professional?'],
    },
  },
  {
    key: 'fix-rp-fees-expenses', version: 1, group: 'Appointment and fees', title: 'Fix the resolution professional\'s fees and the expenses of the process', cls: 'ROUTINE', basis: 'reg. 34',
    params: [p('monthlyFee', 'Fee per month (₹)', 'money'), p('budget', 'Expense budget (₹) and period', 'longtext')],
    text: 'RESOLVED THAT the fees of the resolution professional be fixed at ₹{{monthlyFee}} per month plus applicable taxes, and that the expenses of the corporate insolvency resolution process, as set out in the budget placed before the meeting ({{budget}}), be approved, all of which shall form part of the insolvency resolution process costs.',
    explanatory: 'The committee fixes the expenses to be incurred on or by the resolution professional, including the RP\'s fees, which form part of the insolvency resolution process costs.',
    documents: ['Fee proposal', 'Expense budget with heads'],
    advice: {
      pros: ['A clear budget avoids disputes and lets creditors control the cost of the process.'],
      cons: ['Fees out of line with the size and complexity of the case reduce recoveries.'],
      questions: ['How does the fee compare with similar cases?', 'What is included and what is billed separately (legal, valuation, forensic)?', 'How will spending against the budget be reported?'],
    },
  },
  // ---- Running the company (section 28) --------------------------------------------------------
  {
    key: 'interim-finance', version: 1, group: 'Running the company', title: 'Raise interim finance', cls: 'SECTION_28', basis: 's.28(1)(a); s.5(15)',
    params: [p('lender', 'Lender'), p('amount', 'Amount (₹)', 'money'), p('terms', 'Rate, tenor and security', 'longtext'), p('purpose', 'Purpose', 'longtext')],
    text: 'RESOLVED THAT approval be and is hereby accorded under section 28(1)(a) of the Code to the resolution professional to raise interim finance of up to ₹{{amount}} from {{lender}} on the terms placed before the meeting ({{terms}}), for {{purpose}}, and to create security on the assets of the corporate debtor for it as set out in the proposal.',
    explanatory: 'Interim finance keeps the company running as a going concern. Its repayment is an insolvency resolution process cost, paid ahead of other debts.',
    documents: ['Cash-flow forecast (13 weeks)', 'Term sheet', 'Assets proposed as security'],
    advice: {
      pros: ['Keeps operations, customers and employees in place, protecting the value a bidder will pay for.'],
      cons: ['Repayment ranks ahead of your claim; new security may dilute your position on those assets.'],
      questions: ['What does the cash-flow forecast show without the finance?', 'Why this lender and these terms; were alternatives sought?', 'Which assets will be charged, and are any of them already secured to us?', 'How will the money be monitored?'],
    },
  },
  {
    key: 'related-party-transaction', version: 1, group: 'Running the company', title: 'Approve a transaction with a related party', cls: 'SECTION_28', basis: 's.28(1)(f)',
    params: [p('party', 'Related party'), p('nature', 'Nature of the transaction', 'longtext'), p('value', 'Value (₹)', 'money')],
    text: 'RESOLVED THAT approval be and is hereby accorded under section 28(1)(f) of the Code to the resolution professional to enter into {{nature}} with {{party}}, a related party, for a value of ₹{{value}}, on arm\'s-length terms as placed before the meeting.',
    explanatory: 'The RP needs the committee\'s prior approval for any transaction with a related party.',
    documents: ['Terms of the transaction', 'Market comparison or valuation', 'Relationship disclosure'],
    advice: {
      pros: ['Can be the only practical supplier or customer for continuity.'],
      cons: ['Risk of value leaking to the promoter group.'],
      questions: ['Why a related party, and what are the market alternatives?', 'Are the price and terms at arm\'s length, and how is that shown?'],
    },
  },
  {
    key: 'sale-of-assets', version: 1, group: 'Running the company', title: 'Sell assets outside the ordinary course of business', cls: 'SECTION_28', basis: 'reg. 29 (TO VERIFY)',
    params: [p('assets', 'Assets', 'longtext'), p('value', 'Reserve or expected value (₹)', 'money'), p('method', 'Method of sale', 'longtext')],
    text: 'RESOLVED THAT approval be and is hereby accorded to the resolution professional to sell {{assets}}, not exceeding the value permitted under regulation 29, by {{method}}, at not less than ₹{{value}}, the proceeds to be held for the benefit of the stakeholders.',
    explanatory: 'Sale of unencumbered assets outside the ordinary course needs the committee\'s approval and must meet the conditions of regulation 29 (value limit, better realisation). TO VERIFY: provision and limit.',
    documents: ['Valuation', 'Reasons the sale gives better realisation now', 'Method and terms of sale'],
    advice: {
      pros: ['Raises cash and avoids deterioration of idle assets.'],
      cons: ['A piecemeal sale can reduce the value of the company as a whole for a bidder.'],
      questions: ['Is the asset needed by a likely bidder?', 'Why sell before the resolution plan?', 'How was the reserve price fixed?'],
    },
  },
  // ---- Time ------------------------------------------------------------------------------------
  {
    key: 'extend-cirp', version: 1, group: 'Time', title: 'Seek extension of the CIRP period', cls: 'EXTEND_CIRP', basis: 's.12(2)–(3)',
    params: [p('days', 'Extension sought (days)', 'number', 'Up to 90'), p('reasons', 'Reasons', 'longtext')],
    text: 'RESOLVED THAT the resolution professional be and is hereby directed to file an application before the Adjudicating Authority under section 12(2) of the Code for extension of the period of the corporate insolvency resolution process by {{days}} days beyond 180 days, for the reasons placed before the meeting: {{reasons}}.',
    explanatory: 'The process must be completed within 180 days; the committee may resolve to seek one extension of up to 90 days, within the outer limit of 330 days.',
    documents: ['Status of the process against the model timeline', 'What remains and how long each step needs'],
    advice: {
      pros: ['Lets a live bid or negotiation conclude instead of falling into liquidation.'],
      cons: ['More time costs money and can erode value; the outer limit is 330 days.'],
      questions: ['What will be achieved in the extra days that could not be done in 180?', 'What are the costs of the extension?', 'How many resolution applicants are still in the process?'],
    },
  },
  // ---- Finding a buyer -------------------------------------------------------------------------
  {
    key: 'approve-eoi-criteria', version: 1, group: 'Finding a buyer', title: 'Approve the eligibility criteria for prospective resolution applicants (Form G)', cls: 'ROUTINE', basis: 'reg. 36A; s.25(2)(h)',
    params: [p('criteria', 'Eligibility criteria (net worth, experience, others)', 'longtext')],
    text: 'RESOLVED THAT the eligibility criteria for prospective resolution applicants, as placed before the meeting ({{criteria}}), be and are hereby approved, and the resolution professional be authorised to publish the invitation for expressions of interest in Form G accordingly.',
    explanatory: 'The RP publishes the invitation for expressions of interest with criteria approved by the committee, having regard to the complexity and scale of the business.',
    documents: ['Draft Form G', 'Proposed criteria with reasoning'],
    advice: {
      pros: ['Sensible criteria attract serious bidders and filter out those who cannot complete.'],
      cons: ['Criteria that are too strict shrink the field and lower the price.'],
      questions: ['How many bidders are likely to qualify under these criteria?', 'Are MSME promoters able to bid (s.240A), and is that intended?'],
    },
  },
  {
    key: 'approve-rfrp-matrix', version: 1, group: 'Finding a buyer', title: 'Approve the request for resolution plans and the evaluation matrix', cls: 'ROUTINE', basis: 'reg. 36B',
    params: [p('rfrpDate', 'Date of the RFRP', 'date'), p('matrixSummary', 'Evaluation matrix (summary)', 'longtext')],
    text: 'RESOLVED THAT the request for resolution plans dated {{rfrpDate}} and the evaluation matrix placed before the meeting ({{matrixSummary}}) be and are hereby approved, and the resolution professional be authorised to issue them to the prospective resolution applicants in the final list.',
    explanatory: 'The RFRP sets out how plans are to be submitted and evaluated; the evaluation matrix sets the parameters on which plans are scored. Both are approved by the committee before issue.',
    documents: ['Draft RFRP', 'Evaluation matrix', 'Information memorandum (as issued)'],
    advice: {
      pros: ['A clear matrix gives a defensible, transparent choice of the successful applicant.'],
      cons: ['A matrix that weighs only upfront cash may undervalue plans that keep the business running; the reverse can favour weak promises.'],
      questions: ['How are upfront payment, deferred payment, equity and business plan weighted?', 'How will the RP check feasibility and viability?', 'Is there a challenge mechanism for a second round of bids?'],
    },
  },
  {
    key: 'approve-plan', version: 1, group: 'Finding a buyer', title: 'Approve a resolution plan', cls: 'RESOLUTION_PLAN', basis: 's.30(4)',
    params: [p('applicant', 'Resolution applicant'), p('planDate', 'Date of the plan (as revised)', 'date'), p('planValue', 'Total plan value (₹)', 'money')],
    text: 'RESOLVED THAT the resolution plan dated {{planDate}} submitted by {{applicant}} for a total value of ₹{{planValue}}, having been found compliant with section 30(2) of the Code and evaluated under the approved evaluation matrix, be and is hereby approved under section 30(4), after considering its feasibility and viability and the manner of distribution, and that the resolution professional submit it to the Adjudicating Authority for approval under section 31.',
    explanatory: 'The committee approves a plan by not less than 66% of the voting share, after considering feasibility, viability and the manner of distribution, including the priority and value of the security interest of secured creditors.',
    documents: ['Resolution plan', 'Compliance note under s.30(2)', 'Evaluation under the matrix', 'Fair value and liquidation value (average of the valuers)', 'Distribution by class'],
    advice: {
      pros: ['Resolution keeps the business alive and usually recovers more than liquidation.', 'A dissenting financial creditor still receives at least the liquidation value (s.30(2)(b)).'],
      cons: ['Deferred payments and equity carry risk; a plan that fails in implementation can end in liquidation.', 'Commercial wisdom of the CoC is rarely interfered with by the courts, so the vote is final in practice.'],
      questions: ['How much is paid upfront and how much later; what secures the deferred part?', 'How does the plan value compare with fair value and liquidation value?', 'What does each class receive, and is it at least the s.30(2)(b) floor?', 'Who funds the plan, and is the applicant eligible under s.29A?', 'Who monitors implementation, and what happens on default?'],
    },
  },
  // ---- Ending ----------------------------------------------------------------------------------
  {
    key: 'liquidate', version: 1, group: 'Ending', title: 'Decide to liquidate the corporate debtor', cls: 'LIQUIDATION', basis: 's.33(2)',
    params: [p('reasons', 'Reasons', 'longtext')],
    text: 'RESOLVED THAT the committee of creditors decides, under section 33(2) of the Code, to liquidate the corporate debtor, for the reasons placed before the meeting ({{reasons}}), and directs the resolution professional to intimate the decision to the Adjudicating Authority.',
    explanatory: 'The committee may decide to liquidate at any time after its constitution and before a resolution plan is approved.',
    documents: ['Liquidation value', 'Status of efforts to find a resolution applicant'],
    advice: {
      pros: ['Stops costs where no viable plan is possible.'],
      cons: ['Liquidation usually recovers less than resolution and ends the business and jobs.'],
      questions: ['Has every route to a resolution been tried (including a going-concern sale in liquidation)?', 'What is the expected recovery in liquidation versus the best plan available?'],
    },
  },
  {
    key: 'withdraw-12a', version: 1, group: 'Ending', title: 'Approve withdrawal of the application (section 12A)', cls: 'WITHDRAWAL_12A', basis: 's.12A; reg. 30A',
    params: [p('applicant', 'Applicant who filed the petition'), p('settlement', 'Settlement terms', 'longtext')],
    text: 'RESOLVED THAT the committee of creditors approves the application in Form FA by {{applicant}} for withdrawal of the application admitted under the Code, on the settlement terms placed before the meeting ({{settlement}}), and the resolution professional be authorised to submit the application to the Adjudicating Authority under section 12A.',
    explanatory: 'An admitted application can be withdrawn with the approval of 90% of the voting share of the committee, usually on a settlement with the applicant.',
    documents: ['Form FA', 'Settlement terms and security for payment', 'Bank guarantee for the estimated CIRP costs'],
    advice: {
      pros: ['A settlement can pay creditors faster than a resolution plan.'],
      cons: ['Only the applicant may be settled; check what other creditors receive.'],
      questions: ['What does each creditor receive under the settlement, and when?', 'Who pays the CIRP costs so far?', 'Is payment secured?'],
    },
  },
  // ---- Noting ----------------------------------------------------------------------------------
  {
    key: 'note-valuers', version: 1, group: 'Noting', title: 'Note the appointment of registered valuers', cls: null, basis: 'reg. 27',
    params: [p('valuers', 'Valuers appointed (asset class, name, registration)', 'longtext')],
    text: 'The committee noted the appointment by the resolution professional of the following registered valuers to determine the fair value and the liquidation value of the corporate debtor: {{valuers}}.',
    explanatory: 'The RP appoints two registered valuers for each asset class within the time in regulation 27.',
    documents: ['Engagement letters', 'Fee terms'],
    advice: { pros: ['Independent values are the benchmark for every plan.'], cons: ['Valuers\' fees are CIRP costs.'], questions: ['When will the values be ready?', 'How are the valuers\' fees fixed?'] },
  },
  {
    key: 'note-transaction-audit', version: 1, group: 'Noting', title: 'Note the appointment of the transaction (forensic) auditor', cls: null, basis: 'reg. 35A',
    params: [p('auditor', 'Auditor'), p('scope', 'Scope and look-back period', 'longtext')],
    text: 'The committee noted the appointment of {{auditor}} to review the transactions of the corporate debtor for preferential, undervalued, fraudulent and extortionate transactions, with the scope placed before the meeting ({{scope}}).',
    explanatory: 'The RP forms an opinion and makes a determination on avoidance transactions within the time in regulation 35A, and files applications where needed.',
    documents: ['Scope of work', 'Fee terms'],
    advice: { pros: ['Recoveries from avoidance applications add to what creditors receive.'], cons: ['Forensic work is costly; scope it to the risk.'], questions: ['Which periods and counterparties are covered?', 'When will the report be ready, and how will findings be shared?'] },
  },
];

const BY_KEY = new Map(COC_TEMPLATES.map((t) => [t.key, t]));
export const cocTemplate = (key: string | null | undefined) => (key ? BY_KEY.get(key) ?? null : null);

/** Fills the template's {{params}}; unfilled ones stay visible as [label] for the RP to complete. */
export function renderTemplate(t: CocTemplate, values: Record<string, string>): string {
  return t.text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    const v = values[k]?.trim();
    return v ? v : `[${t.params.find((x) => x.key === k)?.label ?? k}]`;
  });
}

/** Problems with the bank itself (checked by tests): classes must exist in the rule pack, params must match the text. */
export function bankProblems(knownClasses: string[]): string[] {
  const out: string[] = [];
  for (const t of COC_TEMPLATES) {
    if (t.cls && !knownClasses.includes(t.cls)) out.push(`${t.key}: unknown class ${t.cls}`);
    const used = new Set([...t.text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
    for (const k of used) if (!t.params.some((x) => x.key === k)) out.push(`${t.key}: {{${k}}} has no param`);
    for (const x of t.params) if (!used.has(x.key)) out.push(`${t.key}: param ${x.key} not used`);
    if (!t.advice.questions.length) out.push(`${t.key}: no questions for creditors`);
  }
  if (new Set(COC_TEMPLATES.map((t) => t.key)).size !== COC_TEMPLATES.length) out.push('duplicate keys');
  return out;
}
