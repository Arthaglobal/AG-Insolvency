import { afterEach, describe, expect, it } from 'vitest';
import { appointedRights, defaultRights } from '../access/rights';
import { assertAreaHasChecker, CaseActor, requireApproval, requireCap, requireCheck } from './actor';
import { devHeaderAllowed } from './auth.guard';

const base: Omit<CaseActor, 'capacity' | 'isAppointed' | 'rights' | 'duty' | 'userId'> = {
  name: 'Test', email: 't@x.test', caseId: 'c1', assignmentId: 'a1', representedPartyId: null, requestId: 'r1', rpMayCheck: false,
};
const rp: CaseActor = { ...base, userId: 'rp', capacity: 'RP', isAppointed: true, rights: appointedRights(false), duty: null };
const maker: CaseActor = { ...base, userId: 'maker', capacity: 'COORDINATOR', isAppointed: false, rights: defaultRights('MAKER'), duty: 'MAKER' };
const checker: CaseActor = { ...base, userId: 'checker', capacity: 'COORDINATOR', isAppointed: false, rights: defaultRights('CHECKER'), duty: 'CHECKER' };
const creditor: CaseActor = { ...base, userId: 'fc', capacity: 'FINANCIAL_CREDITOR', isAppointed: false, rights: { maker: [], checker: [], download: true }, duty: null, representedPartyId: 'p1' };

const code = (fn: () => void) => { try { fn(); return 'ALLOWED'; } catch (e) { return (e as { response?: { code?: string } }).response?.code ?? 'ERROR'; } };

describe('who may do what on a case', () => {
  it('refuses a capability the capacity does not have', () => {
    expect(code(() => requireCap(creditor, 'COC_PREPARE', 'REGISTER'))).toBe('CAPACITY_CANNOT');
    expect(code(() => requireCap(creditor, 'CASE_VIEW'))).toBe('ALLOWED');
  });

  it('keeps the appointed professional to approving, not preparing CoC papers', () => {
    expect(code(() => requireCap(rp, 'COC_PREPARE', 'MEETINGS'))).toBe('APPROVER_DOES_NOT_PREPARE');
    expect(code(() => requireCap(rp, 'COC_APPROVE'))).toBe('ALLOWED');
  });

  it('lets a team member prepare only in areas where they are a maker', () => {
    expect(code(() => requireCap(maker, 'COC_PREPARE', 'REGISTER'))).toBe('ALLOWED');
    expect(code(() => requireCap(checker, 'COC_PREPARE', 'REGISTER'))).toBe('NO_MAKER_RIGHT');
  });

  it('needs a checker other than the maker', () => {
    expect(code(() => requireCheck(checker, 'REGISTER', 'maker'))).toBe('ALLOWED');
    expect(code(() => requireCheck(maker, 'REGISTER', 'someone'))).toBe('NO_CHECKER_RIGHT');
    const both: CaseActor = { ...checker, userId: 'maker', rights: defaultRights('BOTH') };
    expect(code(() => requireCheck(both, 'REGISTER', 'maker'))).toBe('SELF_CHECK');
  });

  it('approves only what someone else prepared and someone checked', () => {
    expect(code(() => requireApproval(maker, { makerId: 'x', checkedById: 'y' }))).toBe('APPROVER_ONLY');
    expect(code(() => requireApproval(rp, { makerId: 'rp', checkedById: 'y' }))).toBe('SELF_APPROVAL');
    expect(code(() => requireApproval(rp, { makerId: 'maker', checkedById: null }))).toBe('NOT_CHECKED');
    expect(code(() => requireApproval(rp, { makerId: 'maker', checkedById: 'rp' }))).toBe('CHECKER_APPROVES');
    expect(code(() => requireApproval({ ...rp, rpMayCheck: true }, { makerId: 'maker', checkedById: 'rp' }))).toBe('ALLOWED');
    expect(code(() => requireApproval(rp, { makerId: 'maker', checkedById: 'checker' }))).toBe('ALLOWED');
  });

  it('refuses sending for checking when nobody else could check', () => {
    const team = [{ userId: 'maker', rights: defaultRights('MAKER') }, { userId: 'checker', rights: defaultRights('CHECKER') }];
    expect(code(() => assertAreaHasChecker(team, 'maker', 'MINUTES'))).toBe('ALLOWED');
    expect(code(() => assertAreaHasChecker(team.slice(0, 1), 'maker', 'MINUTES'))).toBe('AREA_NO_CHECKER');
  });
});

describe('header sign-in (x-user-email)', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });

  it('works only with DEV_AUTH=true on a machine marked development, never in production', () => {
    process.env.DEV_AUTH = 'true';
    delete process.env.AGI_MACHINE;
    delete process.env.NODE_ENV;
    expect(devHeaderAllowed()).toBe(false);
    process.env.AGI_MACHINE = 'development';
    expect(devHeaderAllowed()).toBe(true);
    process.env.NODE_ENV = 'production';
    expect(devHeaderAllowed()).toBe(false);
    process.env.NODE_ENV = 'test';
    process.env.DEV_AUTH = 'false';
    expect(devHeaderAllowed()).toBe(false);
  });
});
