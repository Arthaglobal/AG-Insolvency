import { describe, expect, it } from 'vitest';
import { appointmentProblems, formThreeDueOn, independenceProblem, outcomeProblems } from './appointment-rules';

const irp = { role: 'IRP' as const, status: 'IN_OFFICE' as const };

describe('IRP outcomes', () => {
  it('confirms an IRP as RP only with a confirmed CoC decision', () => {
    expect(outcomeProblems(irp, { outcome: 'CONFIRMED', resolutionConfirmed: false, orderRef: null, endedOn: null })).toHaveLength(1);
    expect(outcomeProblems(irp, { outcome: 'CONFIRMED', resolutionConfirmed: true, orderRef: null, endedOn: null })).toEqual([]);
  });
  it('lets an IRP continue as deemed RP, and later be confirmed or replaced', () => {
    expect(outcomeProblems(irp, { outcome: 'DEEMED_PENDING', resolutionConfirmed: false, orderRef: null, endedOn: null })).toEqual([]);
    const deemed = { role: 'IRP' as const, status: 'DEEMED_RP' as const };
    expect(outcomeProblems(deemed, { outcome: 'REPLACED', resolutionConfirmed: false, orderRef: 'IA 12/2026 order dated 01-12-2026', endedOn: '2026-12-01' })).toEqual([]);
    expect(outcomeProblems(deemed, { outcome: 'DEEMED_PENDING', resolutionConfirmed: false, orderRef: null, endedOn: null })).toHaveLength(1);
  });
  it('needs the order and the date for a replacement', () => {
    expect(outcomeProblems(irp, { outcome: 'REPLACED', resolutionConfirmed: false, orderRef: null, endedOn: null })).toHaveLength(2);
  });
  it('does not confirm an RP "as RP" again, or change a closed record', () => {
    expect(outcomeProblems({ role: 'RP', status: 'IN_OFFICE' }, { outcome: 'CONFIRMED', resolutionConfirmed: true, orderRef: null, endedOn: null })).toHaveLength(1);
    expect(outcomeProblems({ role: 'IRP', status: 'REPLACED' }, { outcome: 'ENDED', resolutionConfirmed: false, orderRef: null, endedOn: '2026-12-01' })).toHaveLength(1);
  });
  it('sets Form III due 7 days after demitting office', () => {
    expect(formThreeDueOn('2026-12-28')).toBe('2027-01-04');
  });
});

describe('IPE independence', () => {
  const members = new Set(['p1', 'p2']);
  it('refuses a stakeholder role to someone from the IPE', () => {
    expect(independenceProblem({ userId: 'p2', capacity: 'COUNSEL' }, members, 'ABC IPE LLP (test)')).toMatch(/cannot act for a stakeholder/);
  });
  it('allows team roles for IPE people and stakeholder roles for outsiders', () => {
    expect(independenceProblem({ userId: 'p2', capacity: 'COORDINATOR' }, members, 'ABC IPE LLP (test)')).toBeNull();
    expect(independenceProblem({ userId: 'x', capacity: 'COUNSEL' }, members, 'ABC IPE LLP (test)')).toBeNull();
    expect(independenceProblem({ userId: 'p2', capacity: 'COUNSEL' }, members, null)).toBeNull();
  });
});

describe('appointment record', () => {
  const base = { role: 'IRP' as const, appointeeType: 'INDIVIDUAL' as const, ipRegNo: 'IBBI/IPA-001/IP-P00000/2017-18/10000', ipeName: null, ipeRegNo: null, orderRef: 'CP(IB) 999/7/HDB/2026 order', orderDate: '2026-11-02' };
  it('accepts an individual IP appointment', () => {
    expect(appointmentProblems(base)).toEqual([]);
  });
  it('needs the IPE details when an IPE is appointed', () => {
    expect(appointmentProblems({ ...base, appointeeType: 'IPE' })).toHaveLength(2);
  });
  it('checks the IBBI registration number format', () => {
    expect(appointmentProblems({ ...base, ipRegNo: '12345' })).toHaveLength(1);
  });
});
