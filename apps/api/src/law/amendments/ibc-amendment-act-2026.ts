// The Insolvency and Bankruptcy Code (Amendment) Act, 2026 (6 of 2026), assented 06.04.2026,
// written down as editing steps for the law library (AGI-045). Each step names the clause of the
// Act that makes it; new words are copied from the Act (Gazette, CG-DL-E-06042026-271594) without
// the Act's outer quotation marks, and the code checks that they appear there verbatim.
//
// Commencement: S.O. 2625(E), 22.05.2026 (Gazette CG-DL-E-25052026-272855) brought into force on
// 26.05.2026 sections 2 to 6, 8 to 33, 34(a)(iii) and 34(b), 35 to 39, 41, 43 and 44, 46, 48 to 59,
// 61 to 66, 68, 69(a), 70(a), 70(b)(i) to (xxvi) except (xx), and 72 of the Act. Sections 7, 40, 42,
// 45, 47, 60, 67 and 71 and the other parts of 34, 69 and 70 are not yet in force.
//
// Drafted by Claude (claude-opus-5-5) on 14.12.2026 for the owner's check; first the Section 9
// pilot sections. Every resulting text is UNCONFIRMED.
import { AmendingAct } from '../law-amend';

const IN_FORCE = '2026-05-26';

export const IBC_AMENDMENT_ACT_2026: AmendingAct = {
  title: 'The Insolvency and Bankruptcy Code (Amendment) Act, 2026',
  commencement: 'S.O. 2625(E) dated 22.05.2026 (in force from 26.05.2026)',
  provisions: [
    {
      ref: '3', actSections: 'section 2', inForceFrom: IN_FORCE,
      steps: [
        { act: '2(a)', op: 'insertBefore', find: '(28) “ regulations ” means', ownLine: true,
          text: '(27A) “registered valuer” shall have the same meaning as assigned to it under Chapter XVII of the Companies Act, 2013;' },
        { act: '2(b)', op: 'insertBefore', find: '(32) “specified” means', ownLine: true,
          text: 'Explanation.—For the removal of doubts, it is hereby clarified that the security interest shall exist only if it creates a right, title or interest or a claim to a property pursuant to an agreement or arrangement, by the act of two or more parties, and shall not include a security interest created merely by operation of any law for the time being in force;' },
        { act: '2(c)', op: 'insertBefore', find: '(32) “specified” means', ownLine: true,
          text: '(31A) “service provider” means an insolvency professional, insolvency professional agency, information utility, registered valuer and any person falling within the category of persons notified by the Central Government, for rendering services in relation to insolvency and bankruptcy processes under this Code and is registered with the Board;' },
      ],
    },
    {
      ref: '5', actSections: 'section 3', inForceFrom: IN_FORCE,
      steps: [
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
      ],
    },
    {
      ref: '9', actSections: 'section 5', inForceFrom: IN_FORCE,
      steps: [
        { act: '5(a)', op: 'replace', find: 'such other information, as may be prescribed', after: '(3) The operational creditor shall',
          text: 'any other information, as may be specified' },
        { act: '5(b)', op: 'insertBefore', find: '(6) The corporate insolvency resolution process shall commence', ownLine: true,
          text: 'Provided further that if the Adjudicating Authority has not passed an order under this sub-section within a period of fourteen days from the date of receipt of application under sub-section (2), it shall record the reasons for such delay in writing.' },
      ],
    },
    {
      // Act section 45 (creditor-initiated insolvency resolution process in s.65(3)) is not among the
      // provisions notified on 22.05.2026: recorded as a note only, no new period.
      ref: '65', actSections: 'section 45', inForceFrom: null,
      steps: [
        { act: '45', op: 'replace', find: 'pre-packaged insolvency resolution process', after: '(3) If any person initiates',
          text: 'pre-packaged insolvency resolution process or creditor-initiated insolvency resolution process' },
      ],
    },
  ],
};
