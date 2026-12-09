// TEST DATA ONLY. Made-up people, companies and dockets for local development and the pilot
// fixtures in AGIRCP-SSD-PKG-001 §7: two fictitious cases; in the primary case one RP, a
// coordinator, two financial creditor representatives, an invited suspended director, an
// operational creditor participant and counsel for different appointing parties; plus a separate
// case and a non-member. Sign in locally as any of these emails (DEV_AUTH=true).
import { Prisma, PrismaClient } from '@prisma/client';
import { writeAudit } from '../src/audit/audit';

const prisma = new PrismaClient();
// A slow PC can take more than Prisma's default 5 s for the seed transaction.
const TX_OPTS = { maxWait: 30_000, timeout: 300_000 };

const USERS = [
  { key: 'rp', email: 'rp@vrc.test', fullName: 'Test RP (VRC Insolvency)', ibbiRegNo: 'IBBI/IPA-000/IP-P00000/2026-27/00000' },
  { key: 'coord', email: 'coordinator@vrc.test', fullName: 'Test Coordinator (maker)' },
  { key: 'checker', email: 'checker@vrc.test', fullName: 'Test Senior Associate (checker)' },
  { key: 'accountant', email: 'accountant@vrc.test', fullName: 'Test Accountant (maker)' },
  { key: 'fc1', email: 'fc1@bank-a.test', fullName: 'Test Creditor Rep – Bank A' },
  { key: 'fc2', email: 'fc2@bank-b.test', fullName: 'Test Creditor Rep – Bank B' },
  { key: 'oc', email: 'oc@supplier.test', fullName: 'Test Operational Creditor' },
  { key: 'director', email: 'director@debtor.test', fullName: 'Test Suspended Director' },
  { key: 'counsel', email: 'counsel@lawfirm.test', fullName: 'Test Counsel (for Bank A and for the director)' },
  { key: 'other', email: 'other-rp@elsewhere.test', fullName: 'Test RP of another case' },
  { key: 'outsider', email: 'outsider@nowhere.test', fullName: 'Test Non-member' },
] as const;

/** Adds fixtures introduced after the first seed to a database that already has test data. */
async function topUp(vrcId: string) {
  const primaryId = '11111111-1111-4111-8111-111111111111';
  const byEmail = async (email: string) => (await prisma.appUser.findUnique({ where: { email } }))?.id ?? null;
  const rp = await byEmail('rp@vrc.test');
  const coord = await byEmail('coordinator@vrc.test');
  if (!rp || !coord) return;
  await prisma.orgMember.updateMany({ where: { orgId: vrcId, userId: rp }, data: { duty: 'BOTH', title: 'Insolvency professional' } });
  await prisma.orgMember.updateMany({ where: { orgId: vrcId, userId: coord }, data: { duty: 'MAKER', title: 'Case coordinator' } });
  const ensureStaff = async (email: string, fullName: string, duty: 'MAKER' | 'CHECKER' | 'BOTH' | 'NONE', title: string) => {
    let id = await byEmail(email);
    if (!id) id = (await prisma.appUser.create({ data: { email, fullName } })).id;
    await prisma.orgMember.upsert({ where: { orgId_userId: { orgId: vrcId, userId: id } }, update: { duty, title }, create: { orgId: vrcId, userId: id, isAdmin: false, duty, title } });
    return id;
  };
  const checker = await ensureStaff('checker@vrc.test', 'Test Senior Associate (checker)', 'CHECKER', 'Senior associate');
  const accountant = await ensureStaff('accountant@vrc.test', 'Test Accountant (maker)', 'MAKER', 'Accountant');
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.case_ids', ${`{${primaryId}}`}, true)`;
    if (!(await tx.insolvencyCase.findUnique({ where: { id: primaryId } }))) return;
    const onTeam = async (userId: string, note: string, rights?: object) => {
      const have = await tx.caseAssignment.findFirst({ where: { caseId: primaryId, userId, capacity: 'COORDINATOR', state: 'ACTIVE' } });
      if (have) return;
      const a = await tx.caseAssignment.create({ data: { caseId: primaryId, userId, capacity: 'COORDINATOR', authorityNote: note, state: 'ACTIVE', proposedById: rp, approvedById: rp, approvedAt: new Date(), rights: rights as never } });
      await writeAudit(tx, { caseId: primaryId, actorId: rp, capacity: 'RP', action: 'TEAM_MEMBER_ADDED', entityType: 'CaseAssignment', entityId: a.id, details: { userId } });
    };
    // A second suspended director, for the directors' room.
    {
      let d2 = await prisma.appUser.findUnique({ where: { email: 'director2@debtor.test' } });
      if (!d2) d2 = await prisma.appUser.create({ data: { email: 'director2@debtor.test', fullName: 'Test Director E' } });
      let pE = await tx.party.findFirst({ where: { caseId: primaryId, kind: 'SUSPENDED_DIRECTOR', name: 'Director E (test)' } });
      if (!pE) pE = await tx.party.create({ data: { caseId: primaryId, kind: 'SUSPENDED_DIRECTOR', name: 'Director E (test)' } });
      if (!(await tx.caseAssignment.findFirst({ where: { caseId: primaryId, userId: d2.id, capacity: 'SUSPENDED_DIRECTOR' } }))) {
        const a = await tx.caseAssignment.create({ data: { caseId: primaryId, userId: d2.id, capacity: 'SUSPENDED_DIRECTOR', representedPartyId: pE.id, authorityNote: 'Test: suspended director under the Code', state: 'ACTIVE', proposedById: rp, approvedById: rp, approvedAt: new Date() } });
        await writeAudit(tx, { caseId: primaryId, actorId: rp, capacity: 'RP', action: 'ACCESS_GRANTED', entityType: 'CaseAssignment', entityId: a.id, details: { capacity: 'SUSPENDED_DIRECTOR', userId: d2.id } });
      }
    }
    // A prospective resolution applicant, for the applicant's screens.
    {
      let ra = await prisma.appUser.findUnique({ where: { email: 'ra@bidder.test' } });
      if (!ra) ra = await prisma.appUser.create({ data: { email: 'ra@bidder.test', fullName: 'Test Resolution Applicant (Bidder X)' } });
      let pRa = await tx.party.findFirst({ where: { caseId: primaryId, kind: 'RESOLUTION_APPLICANT', name: 'Bidder X Pte Ltd (test)' } });
      if (!pRa) pRa = await tx.party.create({ data: { caseId: primaryId, kind: 'RESOLUTION_APPLICANT', name: 'Bidder X Pte Ltd (test)' } });
      if (!(await tx.caseAssignment.findFirst({ where: { caseId: primaryId, userId: ra.id, capacity: 'RESOLUTION_APPLICANT' } }))) {
        const a = await tx.caseAssignment.create({ data: { caseId: primaryId, userId: ra.id, capacity: 'RESOLUTION_APPLICANT', representedPartyId: pRa.id, authorityNote: 'Test: EOI accepted; confidentiality undertaking under s.29(2) received', state: 'ACTIVE', proposedById: rp, approvedById: rp, approvedAt: new Date() } });
        await writeAudit(tx, { caseId: primaryId, actorId: rp, capacity: 'RP', action: 'ACCESS_GRANTED', entityType: 'CaseAssignment', entityId: a.id, details: { capacity: 'RESOLUTION_APPLICANT', userId: ra.id } });
        await tx.raDeposit.create({ data: { caseId: primaryId, partyId: pRa.id, kind: 'APPLICATION_FEE', amount: '500000', dueOn: new Date('2026-12-20T00:00:00Z'), status: 'DUE', notes: 'Non-refundable, per the RFRP (test)', createdById: ra.id } });
        await tx.raDeposit.create({ data: { caseId: primaryId, partyId: pRa.id, kind: 'PERFORMANCE_BG', amount: '25000000', status: 'DUE', notes: 'Within 7 days of being declared the successful applicant (test)', createdById: ra.id } });
      }
    }
    await onTeam(checker, "Test: checks the team's work on this case");
    await onTeam(accountant, 'Test: keeps the CIRP cost register', { maker: ['DOCUMENTS', 'ACCOUNTS', 'FILINGS'], checker: [], download: true });
    if (!(await tx.appointment.findFirst({ where: { caseId: primaryId } }))) {
      const irp = await tx.appointment.create({ data: {
        caseId: primaryId, role: 'IRP', appointeeType: 'INDIVIDUAL', userId: rp, ipName: 'Test RP (VRC Insolvency)', ipRegNo: 'IBBI/IPA-000/IP-P00000/2026-27/00000',
        orderRef: 'CP (IB) No. 999/7/HDB/2026, admission order dated 02-11-2026 (test)', orderDate: new Date('2026-11-02T00:00:00Z'), status: 'CONFIRMED_AS_RP', endedOn: new Date('2026-11-25T00:00:00Z'), createdById: rp,
      } });
      await tx.appointment.create({ data: {
        caseId: primaryId, role: 'RP', appointeeType: 'INDIVIDUAL', userId: rp, ipName: 'Test RP (VRC Insolvency)', ipRegNo: 'IBBI/IPA-000/IP-P00000/2026-27/00000',
        orderRef: 'CoC decision confirming the IRP as RP (s.22(2)), 1st meeting on 25-11-2026 (test)', orderDate: new Date('2026-11-25T00:00:00Z'), status: 'IN_OFFICE', previousId: irp.id, createdById: rp,
      } });
      await writeAudit(tx, { caseId: primaryId, actorId: rp, capacity: 'RP', action: 'APPOINTMENT_RECORDED', entityType: 'Appointment', entityId: irp.id, details: { role: 'IRP', confirmedAsRp: true } });
    }
    await newerFixtures(tx, primaryId, rp, coord, accountant);
    if (!(await tx.statutoryFiling.findFirst({ where: { caseId: primaryId } }))) {
      const cp1 = await tx.statutoryFiling.create({ data: {
        caseId: primaryId, formCode: 'CP-1', period: 'CoC report filed 2026-11-24', eventOn: new Date('2026-11-24T00:00:00Z'), dueOn: new Date('2026-12-10T00:00:00Z'),
        status: 'FILED', preparedById: coord, checkedById: checker, approvedById: rp, filedOn: new Date('2026-12-01T00:00:00Z'), ackRef: 'TEST-ACK-0001',
      } });
      await writeAudit(tx, { caseId: primaryId, actorId: rp, capacity: 'RP', action: 'FILING_FILED', entityType: 'StatutoryFiling', entityId: cp1.id, details: { formCode: 'CP-1' } });
      await tx.statutoryFiling.create({ data: { caseId: primaryId, formCode: 'CP-5', period: '2026-11', eventOn: new Date('2026-11-01T00:00:00Z'), dueOn: new Date('2026-12-10T00:00:00Z'), status: 'CHECKED', preparedById: coord, checkedById: checker } });
    }
  }, TX_OPTS);
  await petitionFixtures(vrcId);
  await firmFixtures();
}

/** Operations, corporate and contacts fixtures (made up), added when missing. */
async function newerFixtures(tx: Parameters<typeof writeAudit>[0], caseId: string, rp: string, coord: string, accountant: string) {
  // The test agenda item on CIRP costs comes from the resolution bank: creditors see "before you vote".
  await tx.cocAgendaItem.updateMany({ where: { caseId, title: 'Approval of CIRP costs (test)', templateKey: null }, data: { templateKey: 'ratify-irp-costs' } });
  // A transaction under review that concerns the suspended director, shared with him for his explanation (made up).
  const dir = await tx.party.findFirst({ where: { caseId, kind: 'SUSPENDED_DIRECTOR' } });
  if (dir && !(await tx.avoidanceTransaction.findFirst({ where: { caseId, concernsPartyIds: { has: dir.id } } }))) {
    await tx.avoidanceTransaction.create({ data: { caseId, kind: 'PREFERENTIAL', counterparty: 'Related Trading Co (test)', relatedParty: true, description: 'Repayment of an unsecured loan to a company of a director, three months before commencement (test).', amount: '45,00,000'.replace(/,/g, ''), transactionOn: new Date('2026-08-05T00:00:00Z'), status: 'UNDER_REVIEW', auditorName: 'Test Forensic LLP', concernsPartyIds: [dir.id], sharedWithConcerned: true, createdById: rp } });
  }
  const c = await tx.insolvencyCase.findUnique({ where: { id: caseId }, select: { issues: true } });
  if (c && c.issues.length === 0) await tx.insolvencyCase.update({ where: { id: caseId }, data: { issues: ['claims', 'coc-composition', 'pufe', 'cirp-costs'] } });
  if (!(await tx.financialYearRecord.findFirst({ where: { caseId } }))) {
    const years = [
      ['2021-22', '1820000000', '236000000', '98000000', '520000000', '610000000', '71000000', '310000000', '290000000', '210000000', '42000000', '15000000'],
      ['2022-23', '1610000000', '161000000', '31000000', '551000000', '690000000', '84000000', '360000000', '330000000', '240000000', '28000000', '45000000'],
      ['2023-24', '1290000000', '64000000', '-62000000', '489000000', '820000000', '101000000', '470000000', '380000000', '300000000', '11000000', '120000000'],
      ['2024-25', '940000000', '-28000000', '-171000000', '318000000', '910000000', '118000000', '520000000', '360000000', '350000000', '6000000', '160000000'],
      ['2025-26', '610000000', '-61000000', '-205000000', '113000000', '960000000', '126000000', '480000000', '300000000', '390000000', '3000000', '160000000'],
    ];
    for (const [fy, revenue, ebitda, pat, netWorth, totalDebt, financeCost, receivables, inventory, payables, cashAndBank, relatedPartyOutflow] of years) {
      await tx.financialYearRecord.create({ data: { caseId, fy, revenue, ebitda, pat, netWorth, totalDebt, financeCost, receivables, inventory, payables, cashAndBank, relatedPartyOutflow, source: 'Test fixture (made up): audited statements', updatedById: accountant } });
    }
    await tx.insolvencyCase.update({ where: { id: caseId }, data: { openingCash: '3200000', openingCashAsOn: new Date('2026-12-01T00:00:00Z') } });
    const weeks = [['2026-12-07', '4500000', '3800000', '900000', '600000', '2100000', '300000', '0'], ['2026-12-14', '3900000', '0', '0', '0', '1800000', '200000', '0'], ['2026-12-21', '4200000', '3800000', '950000', '1500000', '2200000', '250000', '0'], ['2026-12-28', '5100000', '0', '0', '0', '1900000', '300000', '0']];
    for (const [weekStart, receipts, wages, power, statutory, criticalVendors, otherOutflow, interimFinanceIn] of weeks) {
      await tx.cashflowWeek.create({ data: { caseId, weekStart: new Date(`${weekStart}T00:00:00Z`), receipts, wages, power, statutory, criticalVendors, otherOutflow, interimFinanceIn, notes: 'Test fixture', updatedById: accountant } });
    }
    await tx.operationsReview.create({ data: { caseId, weekEnding: new Date('2026-12-05T00:00:00Z'), production: 'Loom shed 2 running one shift; shed 1 idle for want of yarn credit (test).', sales: 'Export order from Buyer X (test) confirmed, Rs 1.2 cr, delivery January.', cashPosition: 'Rs 32 lakh in the CIRP account; December wages covered.', headcount: 212, issues: 'Power arrears Rs 38 lakh; DISCOM notice received.', decisions: 'Negotiate DISCOM instalments; place interim finance of Rs 2 cr before the 4th CoC.', authorId: rp, authorName: 'Test RP (VRC Insolvency)' } });
    await writeAudit(tx, { caseId, actorId: accountant, capacity: 'COORDINATOR', action: 'FINANCIALS_SAVED', entityType: 'FinancialYearRecord', entityId: caseId, details: { years: 5, fixture: true } });
  }
  if (!(await tx.corporateSection.findFirst({ where: { caseId } }))) {
    await tx.corporateSection.createMany({ data: [
      { caseId, key: 'BACKGROUND', title: 'Background', seq: 10, audience: 'PARTICIPANTS', body: 'Example Textiles Private Limited (test) is a made-up cotton yarn and fabric manufacturer with two loom sheds near Hyderabad, promoted in 2010. Sales peaked in FY 2021-22 and fell with the loss of two export buyers and rising yarn prices; working capital was financed by Bank A and Bank B. Admitted to CIRP on 2 November 2026 on an application by Bank A (all figures and names are fictitious).', updatedById: coord },
      { caseId, key: 'DIRECTORS', title: 'Directors and key managerial personnel', seq: 30, audience: 'TEAM', table: { columns: ['Name', 'DIN', 'Designation', 'Appointed on', 'Status'], rows: [['Director D (test)', '00000001', 'Managing Director', '12-03-2010', 'Suspended from 02-11-2026'], ['Director E (test)', '00000002', 'Director', '12-03-2010', 'Suspended from 02-11-2026']] }, updatedById: coord },
      { caseId, key: 'SHP', title: 'Shareholding pattern', seq: 40, audience: 'TEAM', table: { columns: ['Shareholder', 'Class', 'Shares', '%', 'Related party'], rows: [['Director D (test)', 'Equity', '6,00,000', '60', 'Yes'], ['Director E (test)', 'Equity', '3,00,000', '30', 'Yes'], ['Others', 'Equity', '1,00,000', '10', 'No']] }, updatedById: coord },
      { caseId, key: 'INDUSTRY', title: 'Industry review', seq: 50, audience: 'TEAM', body: 'Made-up notes: Indian cotton spinning margins compressed in FY24–FY26 with yarn export softness; mid-size integrated units with captive power fared better. Comparable CIRPs in textiles (fictitious rows below) resolved at 25–40% of admitted claims where plants were kept running.', table: { columns: ['Company', 'Segment', 'Revenue (₹ cr)', 'EBITDA %', 'Status / outcome', 'Source'], rows: [['Peer Spinning Ltd (test)', 'Yarn', '210', '9', 'Operating', 'Fixture'], ['Sample Weaves Pvt Ltd (test)', 'Fabric', '95', '-3', 'CIRP resolved 2025, 31% recovery', 'Fixture']] }, updatedById: rp },
    ] });
  }
  if (!(await tx.caseContact.findFirst({ where: { caseId } }))) {
    const parties = await tx.party.findMany({ where: { caseId }, select: { id: true, name: true } });
    const pid = (n: string) => parties.find((p) => p.name === n)?.id ?? null;
    await tx.caseContact.createMany({ data: [
      { caseId, folder: 'DIRECTORS', name: 'Director D (test)', designation: 'Managing Director (suspended)', email: 'director@debtor.test', phone: '+91 90000 00001', address: 'Hyderabad (test)', partyId: pid('Director D (test)'), createdById: coord },
      { caseId, folder: 'FINANCIAL_CREDITORS', name: 'Test Creditor Rep – Bank A', organisation: 'Bank A (test)', designation: 'Chief Manager, Stressed Assets', email: 'fc1@bank-a.test', phone: '+91 90000 00002', partyId: pid('Bank A (test)'), createdById: coord },
      { caseId, folder: 'FINANCIAL_CREDITORS', name: 'Test Creditor Rep – Bank B', organisation: 'Bank B (test)', designation: 'AGM, Recovery', email: 'fc2@bank-b.test', phone: '+91 90000 00003', partyId: pid('Bank B (test)'), createdById: coord },
      { caseId, folder: 'OPERATIONAL_CREDITORS', name: 'Test Operational Creditor', organisation: 'Supplier C (test)', email: 'oc@supplier.test', phone: '+91 90000 00004', partyId: pid('Supplier C (test)'), createdById: coord },
      { caseId, folder: 'ADVOCATES', name: 'Test Counsel', organisation: 'Law Firm (test)', email: 'counsel@lawfirm.test', phone: '+91 90000 00005', notes: 'Appears for Bank A and for Director D', createdById: coord },
      { caseId, folder: 'OTHERS', name: 'Test Forensic Auditor', organisation: 'Audit & Co (test)', email: 'forensic@audit.test', phone: '+91 90000 00006', notes: 'Transaction audit engaged 28-11-2026', createdById: coord },
    ] });
  }
  // Directory (every login sees shared contacts): the RP's office card, and a few rows shared.
  if (!(await tx.caseContact.findFirst({ where: { caseId, folder: 'RP_OFFICE' } }))) {
    await tx.caseContact.create({ data: { caseId, folder: 'RP_OFFICE', name: 'Test RP (VRC Insolvency)', organisation: 'VRC Insolvency (test)', designation: 'Resolution Professional', email: 'rp@vrc.test', phone: '+91 90000 00010', address: 'VRC Insolvency (test), Office No. 1, Test Road, Hyderabad 500001', shared: true, createdById: coord } });
    await tx.caseContact.create({ data: { caseId, folder: 'RP_OFFICE', name: 'Test Coordinator', organisation: 'VRC Insolvency (test)', designation: 'Process coordinator, RP office', email: 'coordinator@vrc.test', phone: '+91 90000 00011', address: 'VRC Insolvency (test), Office No. 1, Test Road, Hyderabad 500001', shared: true, createdById: coord } });
    await tx.caseContact.updateMany({ where: { caseId, folder: { in: ['DIRECTORS', 'FINANCIAL_CREDITORS', 'OPERATIONAL_CREDITORS'] } }, data: { shared: true } });
  }
}

async function main() {
  const existing = await prisma.organisation.findFirst({ where: { name: 'VRC Insolvency (test)' } });
  if (existing) {
    await topUp(existing.id);
    console.log('Test data already present (newer fixtures added where missing). To start again: pnpm db:down, remove the volume, pnpm db:up, pnpm db:migrate:dev, pnpm db:seed.');
    return;
  }
  const u: Record<string, string> = {};
  for (const x of USERS) {
    const row = await prisma.appUser.create({ data: { email: x.email, fullName: x.fullName, ibbiRegNo: 'ibbiRegNo' in x ? x.ibbiRegNo : null } });
    u[x.key] = row.id;
  }
  const vrc = await prisma.organisation.create({ data: { name: 'VRC Insolvency (test)', kind: 'IP_PRACTICE' } });
  const elsewhere = await prisma.organisation.create({ data: { name: 'Another IP practice (test)', kind: 'IP_PRACTICE' } });
  await prisma.orgMember.createMany({ data: [
    { orgId: vrc.id, userId: u.rp, isAdmin: true, duty: 'BOTH', title: 'Insolvency professional' },
    { orgId: vrc.id, userId: u.coord, isAdmin: false, duty: 'MAKER', title: 'Case coordinator' },
    { orgId: vrc.id, userId: u.checker, isAdmin: false, duty: 'CHECKER', title: 'Senior associate' },
    { orgId: vrc.id, userId: u.accountant, isAdmin: false, duty: 'MAKER', title: 'Accountant' },
    { orgId: elsewhere.id, userId: u.other, isAdmin: true },
  ] });

  const primaryId = '11111111-1111-4111-8111-111111111111';
  const secondId = '22222222-2222-4222-8222-222222222222';

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.case_ids', ${`{${primaryId},${secondId}}`}, true)`;
    const audit = (caseId: string, actorId: string, capacity: string, action: string, entityType: string, entityId: string, details = {}) =>
      writeAudit(tx, { caseId, actorId, capacity, action, entityType, entityId, details });

    // ---- Primary case ----
    await tx.insolvencyCase.create({ data: {
      id: primaryId, ownerOrgId: vrc.id, debtorName: 'Example Textiles Private Limited (test)', debtorCin: 'U17111TG2010PTC012345',
      internalRef: 'VRC/CIRP/TEST-01', route: 'CIRP', commencementDate: new Date('2026-11-02T00:00:00Z'),
      provenance: 'Test fixture: admission order of NCLT Hyderabad (made up)', createdById: u.rp,
    } });
    const debtor = await tx.party.create({ data: { caseId: primaryId, kind: 'CORPORATE_DEBTOR', name: 'Example Textiles Private Limited (test)', identifier: 'U17111TG2010PTC012345' } });
    const bankA = await tx.party.create({ data: { caseId: primaryId, kind: 'FINANCIAL_CREDITOR', name: 'Bank A (test)' } });
    const bankB = await tx.party.create({ data: { caseId: primaryId, kind: 'FINANCIAL_CREDITOR', name: 'Bank B (test)' } });
    const supplier = await tx.party.create({ data: { caseId: primaryId, kind: 'OPERATIONAL_CREDITOR', name: 'Supplier C (test)' } });
    const director = await tx.party.create({ data: { caseId: primaryId, kind: 'SUSPENDED_DIRECTOR', name: 'Director D (test)' } });
    const nclt = await tx.proceeding.create({ data: {
      caseId: primaryId, forum: 'NCLT', bench: 'Hyderabad', docketRaw: 'CP (IB) No. 999/7/HDB/2026', docketNormalised: 'CP (IB) NO. 999/7/HDB/2026',
      kind: 'Section 7 application', decidedOn: new Date('2026-11-02T00:00:00Z'), createdById: u.rp,
    } });

    const grant = async (userKey: string, capacity: string, partyId: string | null, note: string) => {
      const a = await tx.caseAssignment.create({ data: {
        caseId: primaryId, userId: u[userKey], capacity: capacity as never, representedPartyId: partyId, authorityNote: note,
        state: 'ACTIVE', proposedById: u.rp, approvedById: u.rp, approvedAt: new Date(),
      } });
      await audit(primaryId, u.rp, 'RP', 'ACCESS_GRANTED', 'CaseAssignment', a.id, { capacity, userId: u[userKey] });
      return a;
    };
    await grant('rp', 'RP', null, 'Test: appointment order dated 02-11-2026 (made up)');
    await audit(primaryId, u.rp, 'RP', 'CASE_OPENED', 'Case', primaryId, { debtorPartyId: debtor.id, proceedingId: nclt.id });
    await grant('coord', 'COORDINATOR', null, 'Test: engaged by the RP');
    await grant('checker', 'COORDINATOR', null, 'Test: checks the team\'s work on this case');
    const acct = await grant('accountant', 'COORDINATOR', null, 'Test: keeps the CIRP cost register');
    await tx.caseAssignment.update({ where: { id: acct.id }, data: { rights: { maker: ['DOCUMENTS', 'ACCOUNTS', 'FILINGS'], checker: [], download: true } } });

    // ---- Appointment: an individual IP appointed IRP, confirmed as RP by the CoC (VRC's own pattern) ----
    const irp = await tx.appointment.create({ data: {
      caseId: primaryId, role: 'IRP', appointeeType: 'INDIVIDUAL', userId: u.rp, ipName: 'Test RP (VRC Insolvency)', ipRegNo: 'IBBI/IPA-000/IP-P00000/2026-27/00000',
      orderRef: 'CP (IB) No. 999/7/HDB/2026, admission order dated 02-11-2026 (test)', orderDate: new Date('2026-11-02T00:00:00Z'), status: 'CONFIRMED_AS_RP', endedOn: new Date('2026-11-25T00:00:00Z'), createdById: u.rp,
    } });
    await tx.appointment.create({ data: {
      caseId: primaryId, role: 'RP', appointeeType: 'INDIVIDUAL', userId: u.rp, ipName: 'Test RP (VRC Insolvency)', ipRegNo: 'IBBI/IPA-000/IP-P00000/2026-27/00000',
      orderRef: 'CoC decision confirming the IRP as RP (s.22(2)), 1st meeting on 25-11-2026 (test)', orderDate: new Date('2026-11-25T00:00:00Z'), status: 'IN_OFFICE', previousId: irp.id, createdById: u.rp,
    } });
    await audit(primaryId, u.rp, 'RP', 'APPOINTMENT_RECORDED', 'Appointment', irp.id, { role: 'IRP', confirmedAsRp: true });

    // ---- Statutory forms: CP-1 filed after the CoC report; CP-5 for November due 10 December ----
    const cp1 = await tx.statutoryFiling.create({ data: {
      caseId: primaryId, formCode: 'CP-1', period: 'CoC report filed 2026-11-24', eventOn: new Date('2026-11-24T00:00:00Z'), dueOn: new Date('2026-12-10T00:00:00Z'),
      status: 'FILED', preparedById: u.coord, checkedById: u.checker, approvedById: u.rp, filedOn: new Date('2026-12-01T00:00:00Z'), ackRef: 'TEST-ACK-0001',
    } });
    await audit(primaryId, u.rp, 'RP', 'FILING_FILED', 'StatutoryFiling', cp1.id, { formCode: 'CP-1' });
    await tx.statutoryFiling.create({ data: {
      caseId: primaryId, formCode: 'CP-5', period: '2026-11', eventOn: new Date('2026-11-01T00:00:00Z'), dueOn: new Date('2026-12-10T00:00:00Z'), status: 'CHECKED', preparedById: u.coord, checkedById: u.checker,
    } });
    await newerFixtures(tx, primaryId, u.rp, u.coord, u.accountant);
    await grant('fc1', 'FINANCIAL_CREDITOR', bankA.id, 'Test: board resolution of Bank A');
    await grant('fc2', 'FINANCIAL_CREDITOR', bankB.id, 'Test: board resolution of Bank B');
    await grant('oc', 'OPERATIONAL_CREDITOR', supplier.id, 'Test: authorisation letter');
    await grant('director', 'SUSPENDED_DIRECTOR', director.id, 'Test: suspended director under the Code');
    // One advocate acting for two different parties: must choose a capacity on each request.
    await grant('counsel', 'COUNSEL', bankA.id, 'Test: vakalatnama for Bank A');
    const counselForDirector = await tx.caseAssignment.create({ data: {
      caseId: primaryId, userId: u.counsel, capacity: 'COUNSEL', representedPartyId: director.id, authorityNote: 'Test: vakalatnama for the director',
      state: 'ACTIVE', proposedById: u.rp, approvedById: u.rp, approvedAt: new Date(),
    } });
    await audit(primaryId, u.rp, 'RP', 'ACCESS_GRANTED', 'CaseAssignment', counselForDirector.id, { capacity: 'COUNSEL', userId: u.counsel });

    const day = (d: number, h: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10) + `T${String(h).padStart(2, '0')}:30:00+05:30`;
    const coc = await tx.calendarEvent.create({ data: {
      caseId: primaryId, type: 'COC_MEETING', title: '2nd meeting of the CoC (test)', startsAt: new Date(day(6, 11)), endsAt: new Date(day(6, 13)),
      audience: 'PARTICIPANTS', state: 'VERIFIED', providerUrl: 'https://zoom.us/j/0000000000', source: 'Test: notice dated today', checkedById: u.rp, checkedAt: new Date(), createdById: u.coord,
    } });
    await audit(primaryId, u.coord, 'COORDINATOR', 'EVENT_ADDED', 'CalendarEvent', coc.id);
    const hearing = await tx.calendarEvent.create({ data: {
      caseId: primaryId, proceedingId: nclt.id, type: 'TRIBUNAL_HEARING', title: 'NCLT Hyderabad – IA hearing (test)', startsAt: new Date(day(10, 10)),
      audience: 'PARTICIPANTS', state: 'PROPOSED', itemNo: '12', source: 'Test: from counsel, not yet on the cause list', createdById: u.coord,
    } });
    await audit(primaryId, u.coord, 'COORDINATOR', 'EVENT_ADDED', 'CalendarEvent', hearing.id);
    const deadline = await tx.calendarEvent.create({ data: {
      caseId: primaryId, type: 'DEADLINE', title: 'Internal: claims verification target (test)', startsAt: new Date(day(3, 17)),
      audience: 'TEAM', state: 'VERIFIED', source: 'Test: RP internal plan', checkedById: u.rp, checkedAt: new Date(), createdById: u.rp,
    } });
    await audit(primaryId, u.rp, 'RP', 'EVENT_ADDED', 'CalendarEvent', deadline.id);

    // ---- CoC: an approved register (illustrative weights 60 and 40) and a draft meeting ----
    const reg = await tx.creditorRegisterVersion.create({ data: {
      caseId: primaryId, versionNo: 1, sourceFileName: 'creditor-register-TEST.csv', sourceHash: 'test-fixture', status: 'APPROVED',
      effectiveAt: new Date('2026-11-30T00:00:00Z'), totals: { votingShare: '100', admittedAmountVoting: '100000000', voters: 2, lines: 4 }, issues: [],
      uploadedById: u.coord, approvedById: u.rp, approvedAt: new Date(),
    } });
    await tx.creditorEntitlement.createMany({ data: [
      { registerVersionId: reg.id, caseId: primaryId, line: 2, partyRef: 'FC-A', partyName: 'Bank A (test)', category: 'FINANCIAL_CREDITOR', relatedParty: false, email: 'fc1@bank-a.test', admittedAmount: '60000000', votingShare: '60', votes: true, evidenceRef: 'TEST-CLAIM-001' },
      { registerVersionId: reg.id, caseId: primaryId, line: 3, partyRef: 'FC-B', partyName: 'Bank B (test)', category: 'FINANCIAL_CREDITOR', relatedParty: false, email: 'fc2@bank-b.test', admittedAmount: '40000000', votingShare: '40', votes: true, evidenceRef: 'TEST-CLAIM-002' },
      { registerVersionId: reg.id, caseId: primaryId, line: 4, partyRef: 'OC-C', partyName: 'Supplier C (test)', category: 'OPERATIONAL_CREDITOR_REPRESENTATIVE', relatedParty: false, email: 'oc@supplier.test', votingShare: '0', votes: false },
      { registerVersionId: reg.id, caseId: primaryId, line: 5, partyRef: 'DIR-D', partyName: 'Director D (test)', category: 'SUSPENDED_DIRECTOR', relatedParty: false, email: 'director@debtor.test', votingShare: '0', votes: false },
    ] });
    await audit(primaryId, u.rp, 'RP', 'REGISTER_APPROVED', 'CreditorRegisterVersion', reg.id, { versionNo: 1, fixture: true });
    const meeting = await tx.cocMeeting.create({ data: {
      caseId: primaryId, seq: 3, title: '3rd meeting of the CoC (test)', scheduledAt: new Date(day(8, 11)), mode: 'VIDEO', providerUrl: 'https://zoom.us/j/0000000000', createdById: u.coord,
    } });
    await tx.cocAgendaItem.createMany({ data: [
      { meetingId: meeting.id, caseId: primaryId, seq: 1, title: 'Confirmation of minutes of the 2nd meeting (test)', wording: 'To confirm the minutes of the 2nd meeting.', createdById: u.coord },
      { meetingId: meeting.id, caseId: primaryId, seq: 2, title: 'Approval of CIRP costs (test)', wording: 'RESOLVED THAT the CIRP costs incurred up to 30 November 2026, as placed before the committee, be and are hereby approved.', resolutionClass: 'ROUTINE', templateKey: 'ratify-irp-costs', createdById: u.coord },
    ] });
    await audit(primaryId, u.coord, 'COORDINATOR', 'COC_MEETING_CREATED', 'CocMeeting', meeting.id, { seq: 3 });

    // ---- Separate case of another practice ----
    await tx.insolvencyCase.create({ data: {
      id: secondId, ownerOrgId: elsewhere.id, debtorName: 'Other Debtor Limited (test)', debtorCin: 'U45200MH2015PLC000001',
      internalRef: 'OTHER/TEST-02', route: 'LIQUIDATION', createdById: u.other,
    } });
    const a2 = await tx.caseAssignment.create({ data: {
      caseId: secondId, userId: u.other, capacity: 'LIQUIDATOR', authorityNote: 'Test: liquidation order (made up)', state: 'ACTIVE', proposedById: u.other, approvedById: u.other, approvedAt: new Date(),
    } });
    await writeAudit(tx, { caseId: secondId, actorId: u.other, capacity: 'LIQUIDATOR', action: 'CASE_OPENED', entityType: 'Case', entityId: secondId, details: { assignmentId: a2.id } });
  }, TX_OPTS);

  await petitionFixtures(vrc.id);
  await firmFixtures();
  console.log('Test data created. Sign in locally with any of:');
  for (const x of USERS) console.log(`  ${x.email.padEnd(28)} ${x.fullName}`);
}

/**
 * Pre-admission fixtures (made up): a s.7 petition by Bank A against Example Foods followed by
 * Bank A (applicant), the company (corporate debtor), its counsel, Bank B (observer) and VRC
 * (proposed IRP); and a s.9 petition by Supplier C against the same company, followed by the
 * supplier. Each subscriber's matter is private to its organisation.
 */
async function petitionFixtures(vrcId: string) {
  const user = async (email: string, fullName: string) => (await prisma.appUser.findUnique({ where: { email } }))?.id ?? (await prisma.appUser.create({ data: { email, fullName } })).id;
  const org = async (name: string, kind: 'CREDITOR' | 'LAW_FIRM' | 'COMPANY', userId: string) => {
    const o = (await prisma.organisation.findFirst({ where: { name } })) ?? (await prisma.organisation.create({ data: { name, kind } }));
    await prisma.orgMember.upsert({ where: { orgId_userId: { orgId: o.id, userId } }, update: {}, create: { orgId: o.id, userId, isAdmin: true } });
    return o.id;
  };
  const fc1 = await user('fc1@bank-a.test', 'Test Creditor Rep – Bank A');
  const fc2 = await user('fc2@bank-b.test', 'Test Creditor Rep – Bank B');
  const oc = await user('oc@supplier.test', 'Test Operational Creditor');
  const md = await user('md@examplefoods.test', 'Test Managing Director – Example Foods');
  const adv = await user('advocate@lawfirm-x.test', 'Test Advocate – Law Firm X (for the company)');
  const rp = await user('rp@vrc.test', 'Test RP (VRC Insolvency)');
  const bankA = await org('Bank A (test)', 'CREDITOR', fc1);
  const bankB = await org('Bank B (test)', 'CREDITOR', fc2);
  const supplier = await org('Supplier C (test)', 'CREDITOR', oc);
  const foods = await org('Example Foods Private Limited (test)', 'COMPANY', md);
  const firm = await org('Law Firm X (test)', 'LAW_FIRM', adv);
  const cp = 'CP (IB) No. 321/7/HDB/2026';
  if (await prisma.petition.findFirst({ where: { cpNumber: cp } })) return;
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const p7 = await prisma.petition.create({ data: { bench: 'NCLT Hyderabad', cpNumber: cp, cpKey: 'CP(IB)321/7/HDB/2026', section: '7', applicantName: 'Bank A (test)', debtorName: 'Example Foods Private Limited (test)', debtorCin: 'U15400TG2012PTC067890', filedOn: d('2026-10-20'), status: 'NOTICE_ISSUED', createdById: fc1 } });
  await prisma.petitionEvent.createMany({ data: [
    { petitionId: p7.id, kind: 'FILED', eventOn: d('2026-10-20'), title: 'Filed under section 7 (test)', recordedByOrgId: bankA, recordedById: fc1 },
    { petitionId: p7.id, kind: 'HEARING', eventOn: d('2026-11-18'), title: 'First listing: notice issued to the corporate debtor; reply in two weeks (test)', setsStatus: 'NOTICE_ISSUED', nextHearing: d('2026-12-15'), recordedByOrgId: bankA, recordedById: fc1 },
  ] });
  const p9 = await prisma.petition.create({ data: { bench: 'NCLT Hyderabad', cpNumber: 'CP (IB) No. 358/9/HDB/2026', cpKey: 'CP(IB)358/9/HDB/2026', section: '9', applicantName: 'Supplier C (test)', debtorName: 'Example Foods Private Limited (test)', debtorCin: 'U15400TG2012PTC067890', filedOn: d('2026-11-12'), createdById: oc } });
  await prisma.petitionEvent.create({ data: { petitionId: p9.id, kind: 'FILED', eventOn: d('2026-11-12'), title: 'Filed under section 9 (test)', nextHearing: d('2026-12-22'), recordedByOrgId: supplier, recordedById: oc } });
  // Each matter is written inside its own organisation's scope, as the API does.
  const asOrg = (orgId: string, fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    prisma.$transaction(async (tx) => { await tx.$queryRaw`SELECT set_config('app.org_ids', ${`{${orgId}}`}, true)`; await fn(tx); }, TX_OPTS);
  await asOrg(bankA, async (tx) => {
    const m = await tx.matter.create({ data: { petitionId: p7.id, orgId: bankA, role: 'APPLICANT_FC', createdById: fc1, issues: ['default-proof', 'limitation', 'acknowledgement'],
      facts: { defaultDate: '2025-06-30', amountInDefault: '4,80,00,000' }, checklist: { 'form-1': { done: true, at: '2026-10-20T10:00:00Z' }, 'irp-consent': { done: true, at: '2026-10-18T10:00:00Z' } } } });
    await tx.matterItem.create({ data: { matterId: m.id, orgId: bankA, kind: 'DEADLINE', title: 'Rejoinder to the company\'s reply (test)', dueOn: d('2026-12-12'), createdById: fc1 } });
    await tx.matterItem.create({ data: { matterId: m.id, orgId: bankA, kind: 'NOTE', title: 'Strategy (Bank A only)', body: 'Balance sheet for FY 2024-25 acknowledges the debt; rely on it if limitation is raised. (test)', createdById: fc1 } });
  });
  await asOrg(foods, async (tx) => {
    const m = await tx.matter.create({ data: { petitionId: p7.id, orgId: foods, role: 'CORPORATE_DEBTOR', createdById: md, issues: ['limitation', 'default-proof', 'withdrawal-settlement'],
      facts: { defaultDate: '2025-06-30', amountInDefault: '3,10,00,000' } } });
    await tx.matterItem.create({ data: { matterId: m.id, orgId: foods, kind: 'DEADLINE', title: 'Reply to the petition due (test)', dueOn: d('2026-12-02'), done: true, createdById: md } });
    await tx.matterItem.create({ data: { matterId: m.id, orgId: foods, kind: 'NOTE', title: 'Settlement thinking (company only)', body: 'Board willing to offer a one-time settlement of about 70% before the next hearing. (test)', createdById: md } });
    await tx.matter.create({ data: { petitionId: p9.id, orgId: foods, role: 'CORPORATE_DEBTOR', createdById: md, issues: ['pre-existing-dispute', 'demand-notice'],
      facts: { demandNoticeServedOn: '2026-09-10', disputeNoticeOn: '2026-08-25', amountInDefault: '1,35,00,000', defaultDate: '2026-06-30' } } });
  });
  await asOrg(firm, async (tx) => {
    const m = await tx.matter.create({ data: { petitionId: p7.id, orgId: firm, role: 'COUNSEL_DEBTOR', clientName: 'Example Foods Private Limited (test)', createdById: adv, issues: ['limitation', 'acknowledgement', 'admission-discretion'] } });
    await tx.matterItem.create({ data: { matterId: m.id, orgId: firm, kind: 'TASK', title: 'Check FY 2024-25 balance sheet notes for acknowledgement language (test)', createdById: adv } });
  });
  await asOrg(bankB, (tx) => tx.matter.create({ data: { petitionId: p7.id, orgId: bankB, role: 'OBSERVER_FC', createdById: fc2, facts: { amountInDefault: '2,20,00,000' } } }));
  await asOrg(vrcId, (tx) => tx.matter.create({ data: { petitionId: p7.id, orgId: vrcId, role: 'PROPOSED_IRP', createdById: rp, checklist: { consent: { done: true, at: '2026-10-18T10:00:00Z' } } } }));
  await asOrg(supplier, (tx) => tx.matter.create({ data: { petitionId: p9.id, orgId: supplier, role: 'APPLICANT_OC', createdById: oc, issues: ['pre-existing-dispute', 'operational-debt'],
    facts: { demandNoticeServedOn: '2026-09-10', amountInDefault: '1,35,00,000', defaultDate: '2026-06-30' } } }));
  console.log('Pre-admission test petitions added (CP (IB) No. 321/7/HDB/2026 and 358/9/HDB/2026).');
}

/** Law Firm X's client list (made up): Example Foods, with the test advocate acting; its existing file linked. */
async function firmFixtures() {
  const firm = await prisma.organisation.findFirst({ where: { name: 'Law Firm X (test)' } });
  const adv = await prisma.appUser.findUnique({ where: { email: 'advocate@lawfirm-x.test' } });
  if (!firm || !adv) return;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.org_ids', ${`{${firm.id}}`}, true)`;
    const fc = await tx.firmClient.upsert({ where: { orgId_name: { orgId: firm.id, name: 'Example Foods Private Limited (test)' } }, update: {}, create: { orgId: firm.id, name: 'Example Foods Private Limited (test)', advocateUserIds: [adv.id], createdById: adv.id } });
    await tx.matter.updateMany({ where: { orgId: firm.id, role: 'COUNSEL_DEBTOR', firmClientId: null }, data: { firmClientId: fc.id } });
  }, TX_OPTS);
}

main().finally(() => prisma.$disconnect());
