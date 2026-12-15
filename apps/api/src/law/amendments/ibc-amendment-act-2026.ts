// The Insolvency and Bankruptcy Code (Amendment) Act, 2026 (6 of 2026), assented 06.04.2026,
// written down as editing steps for the law library (AGI-045). Each step names the clause of the
// Act that makes it. New words are either copied from the Act (Gazette, CG-DL-E-06042026-271594)
// without its outer quotation marks, and checked by code to appear there verbatim, or quoted from
// the Act's own text by their first and last words (`quote`, `body`), so that nothing long is
// retyped.
//
// Commencement: S.O. 2625(E), 22.05.2026 (Gazette CG-DL-E-25052026-272855) brought into force on
// 26.05.2026 sections 2 to 6, 8 to 33, 34(a)(iii) and 34(b), 35 to 39, 41, 43 and 44, 46, 48 to 59,
// 61 to 66, 68, 69(a), 70(a), 70(b)(i) to (xxvi) except (xx), and 72 of the Act. Not yet in force:
// sections 7 (s.11), 40 (Chapter IV-A, ss.58A to 58K), 42 (Chapter VA, s.59A), 45 (s.65), 47 (s.67A),
// 60 (s.208), 67 (s.224) and 71 (ss.240B, 240C), and the rest of sections 34 (s.54A), 69 (s.239)
// and 70 (s.240(2)(zla) to (zll)).
//
// Drafted by Claude (claude-opus-5-5) on 14.12.2026 at the owner's request; every resulting text is
// UNCONFIRMED until checked against the Act.
import { AmendingAct, AmendStep, ProvisionAmendment } from '../law-amend';

const IN_FORCE = '2026-05-26';
const DELAY_PROVISO_31 = 'Provided that the Adjudicating Authority may, before rejecting the resolution plan, give notice to the committee of creditors to rectify any defects in the resolution plan.';

const amend = (ref: string, actSections: string, steps: AmendStep[], extra: Partial<ProvisionAmendment> = {}): ProvisionAmendment => ({ ref, actSections, inForceFrom: IN_FORCE, steps, ...extra });
const omitSection = (ref: string, actSections: string): ProvisionAmendment => ({ ref, actSections, inForceFrom: IN_FORCE, kind: 'omit' });

export const IBC_AMENDMENT_ACT_2026: AmendingAct = {
  title: 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026',
  commencement: 'S.O. 2625(E) dated 22.05.2026 (in force from 26.05.2026)',
  provisions: [
    // ----- Part I -----
    amend('3', 'section 2', [
      { act: '2(a)', op: 'insertBefore', find: '(28) “ regulations ” means', ownLine: true,
        text: '(27A) “registered valuer” shall have the same meaning as assigned to it under Chapter XVII of the Companies Act, 2013;' },
      { act: '2(b)', op: 'insertBefore', find: '(32) “specified” means', ownLine: true,
        text: 'Explanation.—For the removal of doubts, it is hereby clarified that the security interest shall exist only if it creates a right, title or interest or a claim to a property pursuant to an agreement or arrangement, by the act of two or more parties, and shall not include a security interest created merely by operation of any law for the time being in force;' },
      { act: '2(c)', op: 'insertBefore', find: '(32) “specified” means', ownLine: true,
        text: '(31A) “service provider” means an insolvency professional, insolvency professional agency, information utility, registered valuer and any person falling within the category of persons notified by the Central Government, for rendering services in relation to insolvency and bankruptcy processes under this Code and is registered with the Board;' },
    ]),
    // ----- Part II, Chapter I -----
    amend('5', 'section 3', [
      { act: '3(a)', op: 'replace', find: '(2A)', text: '(2B)', before: '(3) “Chapter” means' },
      { act: '3(a)', op: 'insertBefore', find: '1 [(2B) “base resolution plan”', ownLine: true,
        text: '(2A) “avoidance transaction” means a transaction as referred to in sections 43, 45, 49 and 50;' },
      { act: '3(b)', op: 'insertBefore', find: '(10) “information memorandum”', ownLine: true,
        text: '(9A) “fraudulent or wrongful trading” means the fraudulent or wrongful trading as referred to in section 66;' },
      { act: '3(c)', op: 'insertBefore', find: '(12) “insolvency commencement date”', ownLine: true,
        text: 'Provided that where multiple applications for initiation of the corporate insolvency resolution process in respect of a corporate debtor are pending before the Adjudicating Authority on the insolvency commencement date, the initiation date shall be the date on which the first such application was made before the Adjudicating Authority.' },
      { act: '3(d)', op: 'replace', find: 'merger, amalgamation and demerger', after: '(26) “resolution plan”',
        text: 'merger, amalgamation, demerger and sale of one or more assets of the corporate debtor through one or more plans proposed by one or more resolution applicants subject to such conditions as may be specified' },
      { act: '3(e)', op: 'insertAfter', find: 'owed by the corporate debtor', after: '(28) “voting share”',
        text: 'to the members of the committee of creditors who are eligible to vote' },
    ]),
    // ----- Chapter II -----
    amend('7', 'section 4', [
      { act: '4(a)', op: 'omit', find: '1 [ Provided that if the Adjudicating Authority has not ascertained', through: ']', after: '(4) The Adjudicating Authority shall, within fourteen days' },
      { act: '4(b)', op: 'replace', find: '(5) Where the Adjudicating Authority is satisfied that', upTo: '(6) The corporate insolvency resolution process shall commence',
        quote: { from: '( 5 ) The Adjudicating Authority shall, within fourteen days of the\nreceipt of the application under sub-section ( 2 ), by an order — ( a ) admit', to: 'the existence of default under this section.' } },
    ]),
    amend('9', 'section 5', [
      { act: '5(a)', op: 'replace', find: 'such other information, as may be prescribed', after: '(3) The operational creditor shall',
        text: 'any other information, as may be specified' },
      { act: '5(b)', op: 'insertBefore', find: '(6) The corporate insolvency resolution process shall commence', ownLine: true,
        text: 'Provided further that if the Adjudicating Authority has not passed an order under this sub-section within a period of fourteen days from the date of receipt of application under sub-section (2), it shall record the reasons for such delay in writing.' },
    ]),
    amend('10', 'section 6', [
      { act: '6(a)(i)', op: 'replace', find: 'for such period as may be specified;', after: '(a) the information relating to its books of account', before: '(b) the information relating to the resolution',
        text: 'and any other information, as may be specified; and' },
      { act: '6(a)(ii)', op: 'omit', find: '(b) the information relating to the resolution professional proposed to be appointed as an interim resolution professional; and' },
      { act: '6(b)(i)', op: 'omit', find: 'and no disciplinary proceeding is pending against the proposed resolution professional', after: '(a) admit the application, if it is complete' },
      { act: '6(b)(ii)', op: 'omit', find: 'or any disciplinary proceeding is pending against the proposed resolution professional', after: '(b) reject the application, if it is incomplete' },
      { act: '6(b)(iii)', op: 'insertBefore', find: '(5) The corporate insolvency resolution process shall commence', ownLine: true,
        text: 'Provided further that if the Adjudicating Authority has not passed an order under this sub-section within a period of fourteen days from the date of receipt of the application under sub-section (2), it shall record the reasons for such delay in writing.' },
    ]),
    { ref: '11', actSections: 'section 7', inForceFrom: null, steps: [
      { act: '7', op: 'insertAfter', find: 'under Chapter III-A', text: 'or Chapter IV-A' },
    ] },
    { ref: '12A', actSections: 'section 8', inForceFrom: IN_FORCE, kind: 'substitute',
      body: { from: '12A . ( 1 ) Subject to sub-section ( 2 ), the Adjudicating Authority may', to: 'record the reasons for such delay in writing.' } },
    amend('14', 'section 9', [
      { act: '9(a)', op: 'replace', find: 'sub-sections (2) and (3)', after: '(1) Subject to provisions of', text: 'sub-sections (2), (2A) and (3)' },
      { act: '9(b)', op: 'insertAfter', find: '(b) a surety in a contract of guarantee to a corporate debtor. ]', ownLine: true,
        quote: { from: 'Explanation . –– For the removal of doubts, it is hereby clarified\nthat the provisions of sub-section ( 1 ) shall also apply where the surety', to: 'pursuant to a contract of guarantee.' } },
    ]),
    amend('16', 'section 10', [
      { act: '10(a)', op: 'replace', find: '(2) Where the application for corporate insolvency resolution process is made by a financial creditor or the corporate debtor', upTo: '(3) Where the application for corporate insolvency resolution process is made by an operational',
        quote: { from: '( 2 ) Where the application for corporate insolvency resolution\nprocess is made by a financial creditor, the resolution professional, as', to: 'pending against him.' } },
      { act: '10(b)', op: 'insertBefore', find: '(4) The Board shall, within ten days of the receipt of a reference', ownLine: true,
        quote: { from: '( 3A ) Where an application for the corporate insolvency\nresolution process is made under section 10', to: 'act as an interim resolution\nprofessional.' } },
      { act: '10(c)', op: 'insertAfter', find: 'sub-section (3)', after: '(4) The Board shall, within ten days', before: 'recommend the name', text: 'or sub-section (3A), as the case may be,' },
      // The IBBI text has a stray comma after "(3)"; the inserted words end with the Act's own comma.
      { act: '10(c)', op: 'replace', find: 'as the case may be, ,', after: '(4) The Board shall, within ten days', text: 'as the case may be,' },
    ]),
    amend('18', 'section 11', [
      { act: '11(a)', op: 'insertAfter', find: 'submitted by creditors to him', text: 'in such manner as may be specified' },
      { act: '11(b)', op: 'insertBefore', find: '(c) constitute a committee of creditors;', ownLine: true,
        quote: { from: 'Explanation . –– For the removal of doubts, it is hereby clarified\nthat the interim resolution professional, while collating the claims', to: 'verified claims.' } },
    ]),
    amend('19', 'section 12', [
      { act: '12(b)', op: 'replace', find: '(1) The personnel of the corporate debtor, its promoters or any other person associated with', upTo: '(2) Where any personnel of the corporate debtor',
        quote: { from: '( 1 ) Any person who is or has been a personnel of the corporate\ndebtor or its promoter or associated with the management of the\ncorporate debtor, or engaged in a contract for service with the corporate\ndebtor, shall extend all assistance and cooperation to the interim', to: 'conferred on him under this Chapter.' } },
      { act: '12(c)', op: 'replace', find: 'any personnel of the corporate debtor, its promoter', after: '(2) Where', text: 'any person referred to in sub-section (1)' },
      { act: '12(d)(i)', op: 'replace', find: 'direct such personnel', after: '(3) The Adjudicating Authority', text: 'direct such person referred to in sub-section (1)' },
      { act: '12(d)(ii)', op: 'replace', find: 'resolution professional', after: 'comply with the instructions of the', text: 'interim resolution professional' },
      { act: '12(e)', op: 'insertAfter', find: 'management of the corporate debtor.', after: '(3) The Adjudicating Authority', ownLine: true,
        quote: { from: 'Explanation . — For the purposes of this section, it is hereby\nclarified that references to the interim resolution professional', to: 'include references to the resolution professional.' } },
    ], { heading: 'Persons to extend co-operation to interim resolution professional' }),
    amend('21', 'section 13', [
      { act: '13', op: 'insertAfter', find: 'within a period of seven days of such requisition.', after: '(10) The resolution professional shall make available', ownLine: true,
        quote: { from: '( 11 ) Where the liquidation process of the corporate debtor is initiated', to: 'for the remainder of the liquidation process.' } },
    ]),
    amend('22', 'section 14', [
      { act: '14', op: 'replace', find: 'it shall communicate its decision to the interim resolution professional, the corporate debtor and the Adjudicating Authority',
        text: 'such person shall be deemed to be appointed as the resolution professional from the date of such resolution, and this decision shall be communicated to the interim resolution professional, the corporate debtor, and the Board' },
    ]),
    amend('25', 'section 15', [
      { act: '15', op: 'replace', find: '(j) file application for avoidance of transactions in accordance with Chapter III, if any; and',
        text: '(j) file an application to the Adjudicating Authority in respect of an avoidance transaction or fraudulent or wrongful trading, if any; and' },
    ]),
    { ref: '26', actSections: 'section 16', inForceFrom: IN_FORCE, kind: 'substitute', heading: 'Application in respect of certain transactions or trading not to affect processes',
      body: { from: '26. The filing of an application in respect of an avoidance transaction', to: 'or under section 47, \nas the case may be.' } },
    { ref: '28A', actSections: 'section 17', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Transfer of assets of guarantor of corporate debtor during process',
      body: { from: '28A. ( 1 ) Notwithstanding anything contained in this Code or any other', to: 'the surplus shall be paid to \nthe guarantor.' } },
    amend('30', 'section 18', [
      { act: '18(a)(i)', op: 'omit', find: ', and provides for the payment of debts of financial creditors, who do not vote in favour of the resolution plan', through: 'in the event of a liquidation of the corporate debtor', after: 'whichever is higher' },
      { act: '18(a)(ii)', op: 'insertBefore', find: '(c) provides for the management of the affairs of the Corporate debtor', ownLine: true,
        quote: { from: '( ba ) provides for the payment of debts of the financial', to: 'the Insolvency and Bankruptcy Code (Amendment) Act, 2026;' } },
      { act: '18(a)(iii)', op: 'replace', find: '(d) the implementation and supervision of the resolution plan;',
        quote: { from: '( d ) provides for the implementation and supervision of the\nresolution plan and constitution of a committee', to: 'manner as may be specified ;' } },
      { act: '18(b)', op: 'insertAfter', find: 'voting share of the financial creditors', after: '(4 ) The committee of creditors may approve', text: 'and record reasons for its approval' },
    ]),
    amend('31', 'section 19', [
      { act: '19(a)', op: 'insertBefore', find: '(2) Where the Adjudicating Authority is satisfied that the resolution plan does not', ownLine: true,
        quote: { from: 'Provided further that the Adjudicating Authority may, on an\napplication made by the resolution professional, with the approval of the\ncommittee of creditors', to: 'of implementation of such resolution plan.' } },
      { act: '19(b)', op: 'insertBefore', find: '(3) After the order of approval under sub-section (1)', ownLine: true, text: DELAY_PROVISO_31 },
      { act: '19(c)', op: 'insertBefore', find: '(3) After the order of approval under sub-section (1)', ownLine: true,
        quote: { from: '( 2A ) The Adjudicating Authority shall pass an order under\nsub-section ( 1 ) or ( 2 )', to: 'reasons for such delay in \nwriting.' } },
      { act: '19(d)', op: 'replace', find: 'prior to the approval of such resolution plan by the committee of creditors', after: 'Competition Commission of India',
        text: 'before the resolution plan is submitted to the Adjudicating Authority under sub-section (6) of section 30' },
      { act: '19(e)', op: 'insertAfter', find: 'of section 30. ]', after: 'Competition Commission of India', ownLine: true,
        quote: { from: '( 5 ) Notwithstanding anything contained in any other law for the\ntime being in force and subject to sub-section ( 6 )', to: 'except for matters that have attained finality under this \nCode.' } },
    ]),
    // ----- Chapter III -----
    amend('33', 'section 20', [
      { act: '20(a)(i)', op: 'omit', find: 'or the fast track corporate insolvency resolution process under section 56', after: '(1) Where the Adjudicating Authority' },
      { act: '20(a)(ii)(I)', op: 'omit', find: 'and', after: 'stating that the corporate debtor is in liquidation', before: '(iii) require such order' },
      { act: '20(a)(ii)(II)', op: 'insertAfter', find: 'is registered.', after: '(iii) require such order to be sent', ownLine: true,
        quote: { from: '( iv ) subject to the provisions of section 52, declare a', to: 'liquidation process in accordance with section 34.' } },
      { act: '20(b)', op: 'insertBefore', find: '(2) Where the resolution professional, at any time during the corporate insolvency', ownLine: true,
        quote: { from: '( 1A ) Notwithstanding anything contained in sub-section ( 1 ),\nwhere the Adjudicating Authority is satisfied that the grounds', to: 'it shall pass a liquidation order under sub-section ( 1 ).' } },
      { act: '20(c)(i)', op: 'insertAfter', find: 'liquidate', after: 'of the decision of the committee of creditors', before: 'the Adjudicating Authority shall pass a liquidation order as referred', text: 'or dissolve' },
      { act: '20(c)(ii)', op: 'replace', find: '(ii) and (iii)', after: 'the Adjudicating Authority shall pass a liquidation order as referred', before: 'Explanat', text: '(ii), (iii), (iv) and (v)' },
      { act: '20(c)(iii)', op: 'replace', find: 'of sub-section (1).', after: '(ii), (iii), (iv) and (v)', before: 'Explanat',
        text: 'of sub-section (1) or a dissolution order under sub-section (2A) of section 54, as the case may be:' },
      { act: '20(c)(iv)', op: 'insertBefore', find: '2 [ Explanat ion.', ownLine: true,
        text: 'Provided that the committee of creditors shall, before taking the decision to dissolve the corporate debtor, comply with such conditions, as may be specified.' },
      { act: '20(c)(v)', op: 'insertAfter', find: 'liquidate', after: '2 [ Explanat ion', before: '(3) Where the resolution plan approved', text: 'or dissolve' },
      { act: '20(d)', op: 'insertBefore', find: '(3) Where the resolution plan approved by the Adjudicating Authority', ownLine: true,
        quote: { from: '( 2A ) The Adjudicating Authority shall pass a liquidation order\nunder this section', to: 'reasons for such delay in writing.' } },
      { act: '20(e)', op: 'replace', find: '(ii) and (iii)', after: '(3) Where the resolution plan approved', before: '(4) On receipt of an application', text: '(ii), (iii), (iv) and (v)' },
      { act: '20(f)(i)', op: 'replace', find: 'sub-clauses (i), (ii) and (iii) of clause (b) of sub-section (1)', after: '(4) On receipt of an application',
        text: 'sub-clauses (i), (ii), (iii), (iv) and (v) of clause (b) of sub-section (1) and pass any other order as it deems fit' },
      { act: '20(f)(ii)', op: 'insertBefore', find: '(5) Subject to section 52, when a liquidation order', ownLine: true,
        text: 'Provided that where an application under sub-section (3) is made, the Adjudicating Authority may, if it deems fit, reinstate the corporate insolvency resolution process and pass appropriate orders.' },
      { act: '20(g)', op: 'omit', find: '(5) Subject to section 52, when a liquidation order', upTo: '(6) The provisions of sub-section (5)' },
      { act: '20(h)', op: 'replace', find: '(6) The provisions of sub-section (5)', upTo: '(7) The order for liquidation',
        quote: { from: '( 6 ) Where a liquidation order has been passed, no suit or other legal', to: 'such terms as the Adjudicating Authorit y may impose.' } },
    ]),
    amend('34', 'section 21', [
      { act: '21(a)', op: 'replace', find: '(1) Where the Adjudicating Authority passes an order for liquidation', upTo: '(2) On the appointment of a liquidator',
        quote: { from: '( 1 ) Where the Adjudicating Authority passes an order for liquidation\nof the corporate debtor under section 33, it shall refer', to: 'insolvency professional as the liquidator.' } },
      { act: '21(b)', op: 'replace', find: '(3) The personnel of the corporate debtor shall extend', upTo: '(7) The Adjudicating Authority shall, on receipt of the proposal',
        quote: { from: '( 3 ) Any person who is or has been a personnel of the corporate\ndebtor, or its promoter', to: 'under sub-section ( 1 ).' } },
      { act: '21(c)', op: 'omit', find: 'by an order', after: '(7) The Adjudicating Authority shall, on receipt of the proposal' },
    ]),
    { ref: '34A', actSections: 'section 22', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Replacement of liquidator by committee of creditors',
      body: { from: '34A. ( 1 ) Where, at any time during the liquidation process, the', to: 'appoint the proposed \nliquidator as the liquidator.' } },
    amend('35', 'section 23', [
      { act: '23(a)(i)', op: 'replace', find: '(a) to verify claims of all the creditors;', text: '(a) to maintain an updated list of claims of creditors in such manner as may be specified;' },
      { act: '23(a)(ii)', op: 'omit', find: 'invite and', after: '(j)' },
      { act: '23(a)(iii)', op: 'replace', find: '(l) to investigate the financial affairs', upTo: '(m) to take all such actions',
        quote: { from: '( l ) continue or institute proceedings in respect of an', to: 'fraudulent or wrongful trading;' } },
      { act: '23(a)(iv)', op: 'insertBefore', find: '(2) The liquidator shall have the power to consult', ownLine: true,
        quote: { from: 'Explanation . — For the purposes of this Chapter, it is hereby\ndeclared that the provisions of clauses ( a ) and ( j )', to: 'Bankr uptcy Code (Amendment) Act, 2026.' } },
      { act: '23(b)', op: 'replace', find: '(2) The liquidator shall have the power to consult', upTo: 'END_OF_TEXT',
        quote: { from: '( 2 ) The committee of creditors shall supervise the conduct of the', to: 'Chapter III in such manner \nas may be specified.' } },
    ]),
    amend('36', 'section 24', [
      { act: '24', op: 'replace', find: 'proceedings for avoidance of transactions in accordance with this Chapter', after: '(f) any assets or their value recovered',
        text: 'proceedings in respect of an avoidance transaction or fraudulent or wrongful trading or under section 47' },
    ]),
    omitSection('38', 'section 25'), omitSection('39', 'section 25'), omitSection('40', 'section 25'), omitSection('41', 'section 25'), omitSection('42', 'section 25'),
    amend('43', 'section 26', [
      { act: '26(i)', op: 'replace', find: 'period of', after: '(4) A preference shall be deemed', all: true, text: 'period starting from' },
      { act: '26(ii)', op: 'replace', find: 'insolvency commencement date', after: '(4) A preference shall be deemed', all: true, text: 'initiation date and ending on the insolvency commencement date' },
    ]),
    amend('46', 'section 27', [
      { act: '27(b)(i)', op: 'replace', find: 'avoiding a transaction at undervalue', text: 'avoidance of an undervalued transaction' },
      { act: '27(b)(ii)(A)', op: 'replace', find: 'period of', after: '(i) such transaction', before: '(2) The Adjudicating Authority', all: true, text: 'period starting from' },
      { act: '27(b)(ii)(B)', op: 'replace', find: 'insolvency commencement date', after: '(i) such transaction', before: '(2) The Adjudicating Authority', all: true, text: 'initiation date and ending on the insolvency commencement date' },
    ], { heading: 'Relevant period for undervalued transactions' }),
    { ref: '47', actSections: 'section 28', inForceFrom: IN_FORCE, kind: 'substitute', heading: 'Application by creditors, member or partner in case of certain transactions or trading',
      body: { from: '47. ( 1 ) Where — ( a ) a preferential transaction under section 43;', to: 'resolution professional, as the case may be.' } },
    amend('49', 'section 29', [
      { act: '29', op: 'insertAfter', find: 'corporate debtor', after: '(a) shall not affect any interest in property which was acquired from a person other than', text: 'or a related party of the corporate debtor, as the case may be,' },
    ]),
    amend('50', 'section 30', [
      { act: '30', op: 'replace', find: 'period within two years preceding', text: 'period starting from two years preceding the initiation date and ending on' },
    ]),
    amend('52', 'section 31', [
      { act: '31(a)', op: 'replace', find: '(2) Where the secured creditor realises security interest', upTo: '(3) Before any security interest is realised',
        quote: { from: '( 2 ) Where the secured creditor intends to realise the\nsecurity interest', to: 'such secu rity interests.' } },
      { act: '31(b)', op: 'replace', find: '(8) The amount of insolvency resolution process costs, due from secured creditors', upTo: '(9) Where the proceeds of the realisation',
        quote: { from: '( 8 ) The amount of insolvency resolution process, costs and the', to: 'payment as may be specified.' } },
      { act: '31(c)', op: 'insertAfter', find: 'sub-section (1) of section 53.', after: '(9) Where the proceeds of the realisation', ownLine: true,
        quote: { from: 'Explanation . — For the purposes of this section, it is hereby\ndeclared that the provisions of sub-section ( 2 ) as amended by the', to: 'Insolvency and Bankruptcy Code (Amendment) \nAct, 2026.' } },
    ]),
    amend('53', 'section 32', [
      { act: '32(a)(i)', op: 'insertBefore', find: '(c) wages and any unpaid dues owed to employees', ownLine: true,
        quote: { from: 'Explanation . –– For the removal of doubts, it is hereby\nclarified that where the value of the security interest relinquished', to: 'he shall be considered to be an \nunsecured creditor;' } },
      { act: '32(a)(ii)', op: 'insertBefore', find: '(ii) debts owed to a secured creditor for any amount unpaid following the', ownLine: true,
        quote: { from: 'Explanation . –– For the removal of doubts, it is hereby\nclarified that any amount, whether or not a security interest is\ncreated to secure such amount by an act of two or more parties or\nmerely by operation of law, due to the Central Government and the\nState Government, in respect of the whole or any part of the period\nof two years preceding the liquidation commencement date', to: 'shall be distributed under clause ( f );' } },
      { act: '32(b)', op: 'insertBefore', find: '(3) The fees payable to the liquidator', ownLine: true,
        quote: { from: 'Illustration I.\nThe workmen and the secured creditors', to: 'shall not be disregarded.' } },
    ]),
    amend('54', 'section 33', [
      { act: '33(a)', op: 'replace', find: '(1) Where the assets of the corporate debtor have been completely liquidated', upTo: '(2) The Adjudicating Authority shall on application',
        quote: { from: '( 1 ) The liquidator shall completely liquidate the assets of the', to: 'proceeds to the parties in such suit or proceedings, in such manner and \nsubject to such conditions as may be specified.' } },
      { act: '33(b)', op: 'insertBefore', find: '(3) A copy of an order under sub-section (2)', ownLine: true,
        quote: { from: '( 2A ) Without prejudice to the provisions of sub-section ( 2 ), the', to: 'referred to in sub-sections ( 1A ) and ( 1B ).' } },
      { act: '33(c)', op: 'insertAfter', find: 'sub-section (2)', after: '(3) A copy of an order under', before: 'shall within seven days', text: 'or sub-section (2A)' },
      { act: '33(d)', op: 'insertAfter', find: 'with which the corporate debtor is registered.', after: '(3) A copy of an order under', ownLine: true,
        quote: { from: '( 4 ) The Adjudicating Authority shall pass a dissolution order', to: 'reasons for such delay in \nwriting.' } },
    ]),
    // ----- Chapter III-A (pre-packaged) -----
    amend('54A', 'section 34(a)(iii) and (b)', [
      { act: '34(a)(iii)', op: 'replace', find: 'sixty-six per cent.', before: '(3) The corporate debtor shall obtain', text: 'fifty-one per cent.' },
      { act: '34(b)', op: 'replace', find: 'sixty-six per cent.', after: '(3) The corporate debtor shall obtain', before: '(4)', text: 'fifty-one per cent.' },
    ], { pending: 'Section 34(a)(i) and (ii) of the Act (creditor-initiated insolvency resolution process in clauses (a) and (b) of sub-section (2)) are not yet in force.' }),
    amend('54C', 'section 35', [
      { act: '35', op: 'replace', find: '(3) The corporate applicant shall, along with the application, furnish', upTo: '(4) The Adjudicating Authority shall, within a period of fourteen days',
        text: '(3) The corporate applicant shall, along with the application, furnish such information as may be specified.' },
    ]),
    amend('54F', 'section 36', [
      { act: '36', op: 'replace', find: '(5) The personnel of the corporate debtor, its promoters', upTo: '(6) The fees of the resolution professional',
        quote: { from: '( 5 ) Any person who is or has been a personnel of the corporate \ndebtor or its promoter', to: 'apply in relation to the proceedings under this Chapter.' } },
    ]),
    amend('54L', 'section 37', [
      { act: '37(a)', op: 'replace', find: 'and (4)', after: '(2) The order of approval under sub-section (1)', before: '(3) Where the Adjudicating Authority', text: ', (4), (5) and (6)' },
      { act: '37(b)', op: 'insertBefore', find: '(4) Notwithstanding anything to the contrary contained in this section', after: '(3) Where the Adjudicating Authority', ownLine: true, text: DELAY_PROVISO_31 },
      { act: '37(c)', op: 'replace', find: '(ii) and (iii)', after: '(a) rejecting such resolution plan;', text: '(ii), (iii), (iv) and (v)' },
    ]),
    amend('54N', 'section 38', [
      { act: '38', op: 'replace', find: '(ii) and (iii)', after: 'is required to be terminated under sub-section (1)', before: '(b) declare that the pre-packaged', text: '(ii), (iii), (iv) and (v)' },
    ]),
    // ----- Chapter IV omitted (fast track) -----
    omitSection('55', 'section 39'), omitSection('56', 'section 39'), omitSection('57', 'section 39'), omitSection('58', 'section 39'),
    // ----- Chapter V -----
    amend('59', 'section 41', [
      { act: '41(a)', op: 'replace', find: 'procedural requirements as may be specified by the Board', after: '(2) The voluntary liquidation',
        text: 'procedural requirements, and be completed within such period which shall not be more than one year, as may be specified' },
      { act: '41(b)', op: 'replace', find: 'notify', after: '( 4) The company shall', before: '(5)', text: 'inform' },
      { act: '41(c)', op: 'insertBefore', find: '(6) The provisions of sections 35 to 53', ownLine: true,
        quote: { from: '( 5A ) Any time after the commencement of a voluntary liquidation', to: 'have such other \nconsequences as may be specified.' } },
      { act: '41(d)', op: 'insertAfter', find: 'provisions of', after: '(6) The', before: '(7)', text: 'clause (b) of section 18 of Chapter II,' },
    ]),
    // ----- Chapter VI and VII -----
    amend('61', 'section 43', [
      { act: '43', op: 'insertAfter', find: 'in relation to such an order.]', after: '(5) An appeal against an order for initiation', ownLine: true,
        text: '(6) The National Company Law Appellate Tribunal shall dispose of the appeal within three months from the date of its receipt.' },
    ]),
    { ref: '64A', actSections: 'section 44', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Penalty for initiating frivolous or vexatious proceedings under Part II',
      body: { from: '64A. If any person has initiated a frivolous or vexatious proceeding', to: 'to two crore rupees.' } },
    { ref: '65', actSections: 'section 45', inForceFrom: null, steps: [
      { act: '45', op: 'replace', find: 'pre-packaged insolvency resolution process', after: '(3) If any person initiates',
        text: 'pre-packaged insolvency resolution process or creditor-initiated insolvency resolution process' },
    ] },
    amend('66', 'section 46', [
      { act: '46(b)', op: 'insertAfter', find: 'resolution professional', after: '(1) If during the corporate insolvency', before: '(2) On an application', text: 'or the liquidator,' },
      { act: '46(c)', op: 'insertAfter', find: 'during the corporate insolvency resolution process', after: '(2) On an application made by', before: 'the Adjudicating Authority may', text: 'or by a liquidator' },
    ], { heading: 'Fraudulent or wrongful trading' }),
    { ref: '67A', actSections: 'section 47', inForceFrom: null, steps: [
      { act: '47(b)', op: 'replace', find: 'pre-packaged insolvency commencement date', text: 'pre-packaged insolvency commencement date or creditor-initiated insolvency commencement date' },
    ] },
    { ref: '67B', actSections: 'section 48', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Contravention of moratorium or resolution plan',
      body: { from: '67B. ( 1 ) Where a corporate debtor or any of its officer contravenes the', to: 'whichever is higher.' } },
    { ref: '67C', actSections: 'section 48', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Contravention for non-disclosure of dispute or payment of debt by operational creditor',
      body: { from: '67C. Where — ( a ) an operational creditor has concealed', to: 'extend to two crore rupees.' } },
    omitSection('74', 'section 49'),
    omitSection('76', 'section 50'),
    // ----- Part III -----
    amend('96', 'section 51', [
      { act: '51', op: 'insertAfter', find: 'END_OF_TEXT', ownLine: true,
        text: '(4) The provisions of this section shall not apply where an application is filed for initiating an insolvency resolution process in respect of a personal guarantor to a corporate debtor.' },
    ]),
    amend('99', 'section 52', [
      { act: '52(a)', op: 'replace', find: 'ten days', after: '(1) The resolution professional shall examine', before: '(2) Where the application', text: 'twenty-one days' },
      { act: '52(b)', op: 'replace', find: 'or the creditor, as the case may be', after: '(10) The resolution professional shall give', text: 'and the creditor' },
    ]),
    amend('106', 'section 53', [
      { act: '53(a)', op: 'insertBefore', find: '( 2 ) The report referred in sub-section (1)', ownLine: true,
        quote: { from: '( 1A ) Where no repayment plan is submitted within the', to: 'under Chapter IV.' } },
      { act: '53(b)', op: 'insertBefore', find: '( 4 ) For the purposes of sub-section (3)', ownLine: true,
        quote: { from: '( 3A ) Notwithstanding anything to the contrary contained in the', to: 'and place of such meeting.' } },
      { act: '53(c)', op: 'insertAfter', find: 'For the purposes of sub-section (3)', after: '( 3A )', text: 'and sub-section (3A)' },
    ]),
    amend('121', 'section 54', [
      { act: '54(a)', op: 'replace', find: 'section 118.', after: '(1) An application for bankruptcy', before: '(2) An application for bankruptcy', text: 'section 118; or' },
      { act: '54(b)', op: 'insertAfter', find: 'section 118; or', ownLine: true,
        text: '(d) where an order has been passed by an Adjudicating Authority under sub-section (1A) of section 106.' },
    ]),
    amend('124', 'section 55', [
      { act: '55', op: 'insertAfter', find: 'END_OF_TEXT', ownLine: true,
        text: '(4) The provisions of this section shall not apply where an application is filed for initiating a bankruptcy process in respect of a personal guarantor to a corporate debtor.' },
    ]),
    { ref: '164A', actSections: 'section 56', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Transactions defrauding creditors',
      body: { from: '164A. Where the debtor has entered into an undervalued transaction as', to: 'unless he was a party to the transaction.' } },
    amend('178', 'section 57', [
      { act: '57', op: 'insertBefore', find: '(e) lastly, all other debts and dues owed by the bankrupt', ownLine: true,
        quote: { from: 'Explanation . — For the removal of doubts, it is hereby clarified that any\namount, whether or not a security interest is created to secure such amount by an', to: 'shall be distributed under clause ( e );' } },
    ]),
    { ref: '183A', actSections: 'section 58', inForceFrom: IN_FORCE, kind: 'insert', heading: 'Penalty for initiating frivolous or vexatious proceedings under Part III',
      body: { from: '183A. If, any person has initiated a frivolous or vexatious proceeding', to: 'extend to two crore rupees.' } },
    // ----- Part IV -----
    amend('196', 'section 59', [
      { act: '59(a)', op: 'replace', find: 'insolvency professional agencies, insolvency professionals and information utilities', after: '(1)', all: true, text: 'service providers' },
      { act: '59(b)', op: 'replace', find: 'insolvency professionals, insolvency professional agencies and information utilities', after: '(1)', all: true, text: 'service providers' },
      { act: '59(c)', op: 'insertBefore', find: '(d) specify by regulations standards', ownLine: true,
        quote: { from: 'Explanation . — For removal of doubts, it is hereby clarified that the\nlevy of fee or other charges', to: 'in relation to the processes under this Code.' } },
      { act: '59(d)', op: 'insertBefore', find: '(t) make regulations and guidelines', ownLine: true,
        quote: { from: '( sa ) specify the standards of conduct for the committee of', to: 'Part II and Part III of this Code, as the case may be;' } },
      { act: '59(e)', op: 'replace', find: 'under this Code', after: '(t) make regulations and guidelines', before: '(u) perform such other functions', text: 'for the purposes of this Code' },
    ]),
    { ref: '208', actSections: 'section 60', inForceFrom: null, steps: [
      { act: '60', op: 'insertBefore', find: '(d)', after: '(ca)', ownLine: true, text: '(cb) creditor-initiated insolvency resolution process under Chapter IVA of Part II;' },
    ] },
    amend('214', 'section 61', [
      { act: '61', op: 'insertAfter', find: 'such information', after: '( e)get', before: '(f) provide access', text: 'in such manner as may be specified' },
    ]),
    amend('215', 'section 62', [
      { act: '62(b)', op: 'replace', find: 'An operational creditor may', text: 'An operational creditor shall, before filing an application under section 9 of the Code,' },
      { act: '62(c)', op: 'insertAfter', find: 'END_OF_TEXT', ownLine: true,
        quote: { from: '( 4 ) The corporate debtor or debtor, as the case may be, in respect', to: 'deemed to be authenticated.' } },
    ], { heading: 'Submission and authentication of financial information to information utilities' }),
    amend('217', 'section 63', [
      { act: '63(b)', op: 'replace', find: 'an insolvency professional agency or insolvency professional or an information utility', text: 'a service provider' },
    ], { heading: 'Complaints against service providers' }),
    amend('218', 'section 64', [
      { act: '64(b)', op: 'replace', find: 'insolvency professional agency or insolvency professional or an information utility', after: '(1) Where the Board', before: '(2) The inspection', all: true, text: 'service provider' },
    ], { heading: 'Investigation of service providers' }),
    { ref: '219', actSections: 'section 65', inForceFrom: IN_FORCE, kind: 'substitute', heading: 'Show cause notice to service provider',
      body: { from: '219. Where the Board, upon completion of an inspection or', to: 'providing such period for giving reply, as may be specified.' } },
    amend('220', 'section 66', [
      { act: '66(a)', op: 'replace', find: '(1) The Board shall constitute a', upTo: '(2) On the examination of the report',
        quote: { from: '( 1 ) The Board shall constitute one or more disciplinary', to: 'the Executive Director for the purposes of this section.' } },
      { act: '66(b)', op: 'insertBefore', find: '(2) On the examination of the report', ownLine: true,
        quote: { from: '( 1A ) The show cause notice issued under section 219 shall be', to: 'constituted under sub-section ( 1 ).' } },
      { act: '66(c)', op: 'replace', find: '(2) On the examination of the report', upTo: '(3) Where any insolvency professional agency',
        quote: { from: '( 2 ) Where the disciplinary committee, after giving the service', to: 'direct\ndisgorgement under sub-section ( 4 ).' } },
      { act: '66(d)(i)', op: 'replace', find: 'Where any insolvency professional agency or insolvency professional or an information utility has contravened', through: 'which shall be –',
        quote: { from: 'Where any service pro vider has contravened any', to: 'be up to —' } },
      { act: '66(d)(ii)', op: 'replace', find: 'more than one crore rupees', after: 'Provided that where such loss or unlawful gain', text: 'two crore rupees' },
      { act: '66(e)', op: 'replace', find: 'Board', after: 'Provided that where such loss or unlawful gain', before: '(6) The Board may make regulations', all: true, text: 'disciplinary committee' },
      { act: '66(f)', op: 'insertBefore', find: 'CHAPTER VII', ownLine: true,
        quote: { from: '( 7 ) Any person aggrieved by an order of the disciplinary', to: 'within a further period not exc eeding fifteen days.' } },
    ]),
    { ref: '224', actSections: 'section 67', inForceFrom: null, steps: [] },
    // ----- Part V -----
    { ref: '235A', actSections: 'section 68', inForceFrom: IN_FORCE, kind: 'substitute', heading: 'Power of Adjudicating Authority to impose penalties',
      body: { from: '235A. If a person has contravened any provision of this Code or any', to: '(Amendment) Act, 2026.' } },
    amend('239', 'section 69(a)', [
      { act: '69(a)', op: 'replace', find: 'provisions', after: 'make rules for carrying out the', before: '(2)', text: 'purposes' },
    ], { pending: 'Section 69(b) of the Act (sub-section (2): clause (ea) omitted; clauses (ff), (fg), (fh), (zi), (zia) and (zib)) is not yet in force.', drafted: '15.12.2026' }),
    amend('240', 'section 70 (except clause (b)(xx))', [
      { act: '70(a)', op: 'replace', find: 'provisions', after: 'rules made thereunder, to carry out the', before: '(2) In particular', text: 'purposes' },
      { act: '70(b)(i)', op: 'insertBefore', find: '(f) the other record or evidence of default', ownLine: true, text: '(eb) the conditions under Explanation to clause (26) of section 5;' },
      { act: '70(b)(ii)', op: 'insertBefore', find: '2 [ ( g) * * * ]', ownLine: true, text: '(fa) other information under clause (e) of sub-section (3) of section 9;' },
      { act: '70(b)(iii)', op: 'replace', find: '(h) the period under clause (a) of sub-section (3) of section 10;',
        text: '(h) the other document or any other information under clause (a) of sub-section (3) of section 10;' },
      { act: '70(b)(iv)', op: 'insertBefore', find: '(i) the supply of essential goods or services', ownLine: true, text: '(ha) the manner under sub-section (1) of section 12A;' },
      { act: '70(b)(v)', op: 'insertAfter', find: 'of clause (a),', after: '(n) the other matters', before: '(o) the persons who shall comprise', text: 'the manner under clause (b),' },
      { act: '70(b)(vi)', op: 'insertBefore', find: '(p) the other electronic means', ownLine: true,
        quote: { from: '( oa ) any other class or classes of creditors who may attend', to: 'sub-section ( 11 ) of section 21;' } },
      { act: '70(b)(vii)', op: 'insertBefore', find: '(u) the form and the manner in which an information', ownLine: true, text: '(ta) the manner and conditions under sub-section (1) of section 28A;' },
      { act: '70(b)(viii)', op: 'replace', find: 'the manner of 2 [ payment of debts ] under clause (b), and the other requirements to which a resolution plan shall conform to under clause (d), of sub-section (2) of section 30;',
        quote: { from: 'the manner of payment of debts of operational creditors under', to: 'clause ( f ) of sub-section ( 2 ) of section 30;' } },
      { act: '70(b)(ix)', op: 'insertBefore', find: '(x) the fee for the conduct of the liquidation proceedings', ownLine: true,
        quote: { from: '( wb ) the form, manner and the conditions under the second', to: 'the conditions under the proviso to sub-section ( 2 ) of \nsection 33;' } },
      { act: '70(b)(x)', op: 'replace', find: '(x) the fee for the conduct of the liquidation proceedings', through: 'section 34;',
        quote: { from: '( x ) the form of written consent from insolvency professional', to: 'sub-section ( 8 ) of section 34;' } },
      { act: '70(b)(xi)', op: 'insertBefore', find: '(y) the manner of evaluating the assets', ownLine: true,
        quote: { from: '( xb ) the form for giving written consent under', to: 'section 34A ;' } },
      { act: '70(b)(xii)', op: 'replace', find: 'the manner of evaluating the assets and property of the corporate debtor under clause (c)',
        text: 'the manner of maintaining an updated list of claims of creditors under clause (a), the manner of evaluating the assets and property of the corporate debtor under clause (c)' },
      { act: '70(b)(xiii)', op: 'replace', find: '(z) the manner of making the records available', through: 'section 35;',
        quote: { from: '( z ) the manner in which the committee of creditors shall', to: 'under sub-section ( 2 ) of section 35;' } },
      { act: '70(b)(xiv)', op: 'omit', find: '(ze) the form, the manner and the supporting documents', through: 'under section 41;' },
      { act: '70(b)(xv)', op: 'insertBefore', find: '(zj) the manner in which secured creditor shall be paid', ownLine: true, text: '(zia) the manner, period and conditions under sub-section (8) of section 52;' },
      { act: '70(b)(xvi)', op: 'insertBefore', find: '(zk) the period and the manner of distribution', ownLine: true,
        quote: { from: '( zja ) the period and the manner of distribution of proceeds', to: 'the manner and conditions under sub-section ( 1B ) of \nsection 54;' } },
      { act: '70(b)(xvii)', op: 'replace', find: '(zk) the period and the manner of distribution', through: 'section 53;',
        text: '(zk) the manner under the proviso to sub-section (2A) of section 54;' },
      { act: '70(b)(xviii)', op: 'replace', find: '(zke) the form for providing written consent', through: 'section 54C;',
        text: '(zke) the information to be furnished under sub-section (3) of section 54C;' },
      { act: '70(b)(xix)', op: 'omit', find: '(zl) the other means under clause (a)', through: 'section 57;' },
      { act: '70(b)(xxi)', op: 'replace', find: 'conditions and procedural requirements', after: '(zm)', before: '(zn)', text: 'conditions, procedural requirements, and period' },
      { act: '70(b)(xxii)', op: 'insertBefore', find: '(zn) the details and the documents', ownLine: true,
        quote: { from: '( zma ) the other conditions under clause ( c ) of', to: 'the other consequences under sub-section ( 5C ) of \nsection 59;' } },
      { act: '70(b)(xxiii)', op: 'insertAfter', find: 'utilities under clause (r),', after: '(zv)', text: 'standards of conduct of the committee of creditors and its members under clause (sa),' },
      { act: '70(b)(xxiv)', op: 'insertBefore', find: '(zzt) the information to be accessed', ownLine: true, text: '(zzsa) the manner under clause (e) of section 214;' },
      { act: '70(b)(xxv)', op: 'insertBefore', find: '(zzx) the manner and the time within which', ownLine: true, text: '(zzwa) the manner and period under sub-section (4) of section 215;' },
      { act: '70(b)(xxvi)', op: 'replace', find: '(zzza) the manner of carrying out inspection', through: 'section 219;', text: '(zzza) the manner and period under section 219;' },
    ], { pending: 'Section 70(b)(xx) of the Act (clauses (zla) to (zll), for the creditor-initiated insolvency resolution process) is not yet in force.' }),
    amend('242', 'section 72', [
      { act: '72', op: 'insertBefore', find: '(2) Every order made under this section shall be laid', ownLine: true,
        quote: { from: '( 1A ) Notwithstanding anything contained in sub-section ( 1 ), if any', to: 'Insolvency and Bankruptcy Code (Amendment) Act, 2026.' } },
    ]),
  ],
};
