/**
 * Guide for a suspended director: where they stand, their rights, the risks they face and how to
 * protect and defend themselves. DRAFT for the legal reviewer (docs/decisions.md D35): every
 * statement and reference is to be confirmed. It is general information to help a director ask the
 * right questions of their own counsel, not legal advice on their case.
 */
export interface GuideItem { title: string; text: string; ref?: string }
export interface GuideSection { key: string; title: string; items: GuideItem[] }

export function directorGuide(opts: { msme: boolean }): GuideSection[] {
  const rights: GuideItem[] = [
    { title: 'Attend every CoC meeting', text: 'You are entitled to notice of each meeting of the committee of creditors and to attend it, without a vote. Read the agenda and papers you receive, attend, and ask for your views to be recorded in the minutes.', ref: 's.24(3)(b)' },
    { title: 'Be heard before an order against you', text: 'An application to reverse a transaction or for a contribution from you is decided by the Adjudicating Authority after notice to you. File a reply with documents; do not let the application go unanswered.', ref: 'ss.43–51, 66; principles of natural justice' },
    { title: 'Appeal', text: 'An order of the Adjudicating Authority can be appealed to the NCLAT within 30 days (extendable by up to 15 days for sufficient cause). Diarise the date of every order that affects you.', ref: 's.61' },
    { title: 'Settlement', text: 'A settlement with the applicant before admission ends the petition; after admission the CIRP can be withdrawn only with the approval of 90% of the voting share of the CoC.', ref: 's.12A; Rule 8 of the AA Rules' },
  ];
  if (opts.msme) rights.push({ title: 'MSME: you may bid', text: 'For a micro, small or medium enterprise, the promoter is not barred by clauses (c) and (h) of section 29A, so you (or your group company) may submit a resolution plan, subject to the other clauses. The aim the Code accepts is that the company gets good value.', ref: 's.240A, s.29A' });
  else rights.push({ title: 'Bidding', text: 'Promoters can be ineligible to submit a resolution plan under section 29A (for example where the account has been a non-performing asset for over a year and the overdue amounts are not paid). Check eligibility with counsel before spending on a plan.', ref: 's.29A' });

  return [
    {
      key: 'position', title: 'Where you stand now',
      items: [
        { title: 'The board is suspended', text: "From the commencement date the powers of the board vest in the interim resolution professional, and management passes to the IRP/RP. You remain a director in name, but you cannot act for the company.", ref: 's.17(1)' },
        { title: 'You must cooperate', text: 'Directors and employees must extend all assistance and cooperation to the IRP/RP and hand over records, assets and information. Refusal can lead to directions from the Adjudicating Authority and to offences.', ref: 's.19; s.70' },
      ],
    },
    { key: 'rights', title: 'Your rights', items: rights },
    {
      key: 'risks', title: 'Risks to watch',
      items: [
        { title: 'Avoidance transactions (PUFE)', text: 'The RP reviews past transactions and can apply to reverse: preferential payments and undervalued transfers (one year before commencement; two years for related parties), extortionate credit (two years), and transactions to defraud creditors (no time limit). Orders can require beneficiaries, including directors and related parties, to pay back.', ref: 'ss.43–51' },
        { title: 'Fraudulent trading', text: 'Anyone knowingly party to carrying on business with intent to defraud creditors can be ordered to contribute to the company\'s assets.', ref: 's.66(1)' },
        { title: 'Wrongful trading', text: 'A director who knew, or ought to have known, that there was no reasonable prospect of avoiding insolvency and did not exercise due diligence to minimise loss to creditors can be ordered to contribute.', ref: 's.66(2)' },
        { title: 'Offences', text: 'Concealing property, transactions defrauding creditors, misconduct in the process (not disclosing property, not delivering records), falsifying books and false representations to creditors are offences with imprisonment and fine.', ref: 'ss.68–73' },
        { title: 'Personal guarantees', text: 'If you have guaranteed the company\'s loans, creditors can proceed against you separately, including insolvency proceedings against a personal guarantor. Approval of a resolution plan does not by itself discharge a guarantor.', ref: 's.95; Lalit Kumar Jain v. Union of India (SC, 2021)' },
        { title: 'Parallel actions', text: 'Investigations by other agencies (SFIO, ED, police) can run alongside. The protection for the company and its assets after a plan is approved does not extend to former directors personally.', ref: 's.32A' },
      ],
    },
    {
      key: 'defend', title: 'How to protect and defend yourself',
      items: [
        { title: 'Hand over fully, in writing', text: 'Hand over records and assets against a written list acknowledged by the IRP/RP. Keep your copy. This protects you against claims of non-cooperation or concealment.', ref: 's.19; s.70' },
        { title: 'Keep your own copies', text: 'Before handing over originals, keep copies of board minutes, approvals, valuations, loan papers and correspondence for transactions in the look-back periods.' },
        { title: 'Answer queries in writing', text: 'Reply to the RP and the transaction auditor in writing, with documents. For each transaction explain the commercial reason, the value received and why it was in the ordinary course of business.', ref: 's.43(3)' },
        { title: 'Preferential payments', text: 'A transfer in the ordinary course of business of the company or the transferee, or one that created new value for the company, is not preferential. Gather the evidence: past dealings, terms, invoices, bank records.', ref: 's.43(3)(a)–(b)' },
        { title: 'Undervalued transactions', text: 'Show the value received with a contemporaneous valuation or market evidence, and the business purpose and good faith of the transaction.', ref: 'ss.45–49' },
        { title: 'Wrongful trading', text: 'Your defence is the due diligence you exercised to minimise losses once insolvency was likely: board minutes of steps taken, lender meetings, restructuring proposals, stopping fresh credit.', ref: 's.66(2)' },
        { title: 'Use the CoC meetings', text: 'Attend, put your explanations on record, and keep copies of what you said and received.' },
        { title: 'Get counsel early', text: 'Engage your own advocate (you can add one to your subscription). If you hold directors\' liability insurance, notify the insurer early.' },
      ],
    },
  ];
}
