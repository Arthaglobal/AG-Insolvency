/**
 * Short titles of the sections of the Insolvency and Bankruptcy Code, 2016 most cited in orders
 * (marginal headings, shortened). For showing which provisions an order deals with; check the Code.
 */
export const IBC_SECTION_TITLES: Record<string, string> = {
  '3': 'Definitions', '4': 'Minimum amount of default', '5': 'Definitions (Part II)',
  '6': 'Who may initiate CIRP', '7': 'CIRP by financial creditor', '8': 'Demand notice by operational creditor', '9': 'CIRP by operational creditor',
  '10': 'CIRP by corporate applicant', '10A': 'Suspension of initiation (COVID period)', '11': 'Persons not entitled to apply', '11A': 'Disposal of applications under ss.54C and 7, 9, 10',
  '12': 'Time limit for completion of CIRP', '12A': 'Withdrawal of application', '13': 'Declaration of moratorium and public announcement', '14': 'Moratorium',
  '15': 'Public announcement', '16': 'Appointment of IRP', '17': 'Management of affairs by IRP', '18': 'Duties of IRP', '19': 'Personnel to extend co-operation to IRP',
  '20': 'Management of CD as going concern', '21': 'Committee of creditors', '22': 'Appointment of RP', '23': 'RP to conduct CIRP', '24': 'Meeting of CoC',
  '25': 'Duties of RP', '25A': 'Rights and duties of authorised representative', '26': 'Avoidance application not to affect CIRP', '27': 'Replacement of RP by CoC',
  '28': 'Approval of CoC for certain actions', '29': 'Information memorandum', '29A': 'Persons not eligible to be resolution applicant', '30': 'Submission of resolution plan',
  '31': 'Approval of resolution plan', '32': 'Appeal (CIRP)', '32A': 'Liability for prior offences', '33': 'Initiation of liquidation', '34': 'Appointment of liquidator',
  '35': 'Powers and duties of liquidator', '36': 'Liquidation estate', '37': 'Powers of liquidator to access information', '38': 'Consolidation of claims',
  '39': 'Verification of claims', '40': 'Admission or rejection of claims', '41': 'Determination of value of claims', '42': 'Appeal against decision of liquidator',
  '43': 'Preferential transactions', '44': 'Orders in preferential transactions', '45': 'Undervalued transactions', '46': 'Relevant period for avoidable transactions',
  '47': 'Application by creditor (undervalued transactions)', '48': 'Orders in undervalued transactions', '49': 'Transactions defrauding creditors', '50': 'Extortionate credit transactions',
  '51': 'Orders in extortionate credit transactions', '52': 'Secured creditor in liquidation', '53': 'Distribution of assets (waterfall)', '54': 'Dissolution of corporate debtor',
  '54A': 'Pre-packaged insolvency (PPIRP) – who may apply', '55': 'Fast track CIRP', '59': 'Voluntary liquidation', '60': 'Adjudicating Authority for corporate persons',
  '61': 'Appeals to NCLAT', '62': 'Appeal to Supreme Court', '63': 'Civil court not to have jurisdiction', '64': 'Expeditious disposal', '65': 'Fraudulent or malicious initiation',
  '66': 'Fraudulent or wrongful trading', '67': 'Proceedings under s.66', '67A': 'Fraudulent conduct in PPIRP', '68': 'Concealment of property', '69': 'Transactions defrauding creditors (offence)',
  '70': 'Misconduct in the course of CIRP', '71': 'Falsification of books', '72': 'Wilful omissions from statements', '73': 'False representations to creditors',
  '74': 'Contravention of moratorium or plan', '75': 'False information in application', '76': 'Non-disclosure of dispute by operational creditor', '77': 'False information in s.10 application',
  '95': 'Insolvency resolution by creditor (personal guarantor)', '96': 'Interim moratorium (individuals)', '97': 'Appointment of RP (individuals)', '99': 'Report of RP (individuals)', '100': 'Admission or rejection (individuals)', '101': 'Moratorium (individuals)',
  '179': 'Adjudicating Authority for individuals', '196': 'Powers and functions of IBBI', '208': 'Functions and obligations of insolvency professionals', '212': 'Penalty (IBBI)', '213': 'Inspection and investigation',
  '220': 'Disciplinary committee', '224': 'Insolvency and Bankruptcy Fund', '227': 'Financial service providers', '231': 'Bar of jurisdiction', '233': 'Protection of action in good faith',
  '234': 'Agreements with foreign countries', '235': 'Letter of request to a foreign country', '235A': 'Punishment where no specific penalty', '236': 'Trial of offences by Special Court',
  '238': 'Code to override other laws', '238A': 'Limitation', '239': 'Power to make rules', '240': 'Power to make regulations', '240A': 'MSME – promoters may bid',
};

export const sectionTitle = (s: string) => IBC_SECTION_TITLES[s.replace(/\(.*$/, '')] ?? null;

/** Sections whose case law each stakeholder usually needs, in the order shown. */
export const STAKEHOLDER_SECTIONS: Record<string, string[]> = {
  SUSPENDED_DIRECTOR: ['43', '45', '49', '50', '66', '19', '17', '29A', '32A', '240A', '69', '70'],
  FINANCIAL_CREDITOR: ['7', '21', '24', '28', '30', '31', '53', '12A', '27', '61'],
  OPERATIONAL_CREDITOR: ['8', '9', '30', '53', '24', '21', '61', '12A'],
  RESOLUTION_APPLICANT: ['29A', '30', '31', '32A', '29', '12A', '61'],
  COUNSEL: ['7', '9', '10A', '12A', '14', '61', '62', '238A', '30', '31'],
};
