/**
 * AT-03 · Attendance and votes (AGIRCP-SSD-PKG-001 §7).
 * Permit the invited director to view authorised papers without a vote in the fixture. A reconnect
 * records a new interval for the same capacity. Simulate departure and recusal, and recalculate the
 * applicable quorum. Confirm an ineligible vote is rejected, a replay cannot double-count, and an
 * unresolved denominator blocks finalisation. Verify fixed-precision tally against the synthetic
 * rule data.
 *
 * Register for this file: Bank A 50.0001%, Bank B 49.9999% (synthetic rules: quorum 50%, routine
 * decision needs MORE THAN 50%), so a float rounding error would flip both quorum and outcome.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { approveRegister, as, at, CaseFixture, db, EMAIL, entitlement, freshCase, HOUR, issuedMeeting, MeetingFixture, ok, refused, registerCsv, upload } from './lib';

const MIN = 60_000;

describe('AT-03 attendance and votes', () => {
  let C: CaseFixture;
  let M: MeetingFixture;
  let bankA: string;
  let bankB: string;
  let director: string;
  const coord = as(EMAIL.coord);
  const t0 = Date.now() - 60 * MIN;
  const t = (mins: number) => new Date(t0 + mins * MIN).toISOString();

  beforeAll(async () => {
    C = await freshCase('AT-03', { register: false });
    await approveRegister(C.caseId, registerCsv([
      ['FC-A', 'Bank A (test)', 'FINANCIAL_CREDITOR', 'no', EMAIL.fc1, '50000100', '50.0001', 'CLAIM-A'],
      ['FC-B', 'Bank B (test)', 'FINANCIAL_CREDITOR', 'no', EMAIL.fc2, '49999900', '49.9999', 'CLAIM-B'],
      ['OC-C', 'Supplier C (test)', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'no', EMAIL.oc, '', '0', ''],
      ['DIR-D', 'Director D (test)', 'SUSPENDED_DIRECTOR', 'no', EMAIL.director, '', '0', ''],
    ]));
    M = await issuedMeeting(C.caseId, 'AT-03 meeting of the CoC (test)', 2);
    [bankA, bankB, director] = await Promise.all(['FC-A', 'FC-B', 'DIR-D'].map((r) => entitlement(C.caseId, M.meetingId, r)));
  });

  it('lets the invited director see the issued notice and papers, without a vote', async () => {
    ok(await upload(as(EMAIL.coord), C.caseId, 'Papers for the meeting (test)', 'Agenda notes', 'PARTICIPANTS'), 'participants paper');
    ok(await upload(as(EMAIL.coord), C.caseId, 'Team working note (test)', 'Internal', 'TEAM'), 'team note');
    const dir = as(EMAIL.director);
    const view = ok(await dir.get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'director opens meeting');
    expect(view.notices.length).toBeGreaterThan(0);
    expect(view.attendance).toEqual([]);
    const docs = (ok(await dir.get(`/cases/${C.caseId}/documents`), 'director documents') as { title: string }[]).map((d) => d.title);
    expect(docs).toContain('Papers for the meeting (test)');
    expect(docs).not.toContain('Team working note (test)');
    const mine = ok(await dir.get(`/cases/${C.caseId}/meetings/${M.meetingId}/entitlements`), 'director entitlements') as { id: string; votes: boolean }[];
    expect(mine).toEqual([expect.objectContaining({ id: director, votes: false })]);
  });

  it('records a reconnect as a new interval for the same capacity, and recalculates quorum on departure', async () => {
    const a1 = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance`, { entitlementId: bankA, attendeeName: 'Rep of Bank A', joinedAt: t(0) }), 'Bank A joins');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance`, { entitlementId: bankB, attendeeName: 'Rep of Bank B', joinedAt: t(0), leftAt: t(40) }), 'Bank B joins and later leaves');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance/${a1.id}/leave`, { leftAt: t(10) }), 'Bank A drops off');
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance/${a1.id}/leave`, { leftAt: t(12) }), 409, 'leave twice');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance`, { entitlementId: bankA, attendeeName: 'Rep of Bank A', joinedAt: t(15), note: 'Reconnected' }), 'Bank A reconnects');
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/attendance`, { entitlementId: '00000000-0000-4000-8000-000000000000', attendeeName: 'Someone', joinedAt: t(1) }), 400, 'someone not in the register');

    const intervals = await db().attendanceInterval.findMany({ where: { meetingId: M.meetingId, entitlementId: bankA }, orderBy: { joinedAt: 'asc' } });
    expect(intervals).toHaveLength(2);
    expect(intervals[0].leftAt?.toISOString()).toBe(t(10));
    expect(intervals[1].leftAt).toBeNull();

    const q = async (mins: number) => ok(await coord.get(`/cases/${C.caseId}/meetings/${M.meetingId}/quorum?at=${encodeURIComponent(t(mins))}`), `quorum at +${mins}`);
    expect(await q(5)).toMatchObject({ ok: true, presentShare: '100' });
    expect(await q(12)).toMatchObject({ ok: false, presentShare: '49.9999' }); // only Bank B
    expect(await q(20)).toMatchObject({ ok: true, presentShare: '100' });
    expect(await q(45)).toMatchObject({ ok: true, presentShare: '50.0001' }); // Bank B has left
  });

  it.todo('recusal: the quorum rule accepts recused creditors (quorumAt), but the API has no way to record a recusal yet');

  it('rejects ineligible votes, and a replay or a second ballot cannot double-count', async () => {
    const r = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/resolutions`, { agendaItemId: M.itemId, opensAt: at(-MIN), closesAt: at(13 * HOUR) }), 'open vote');
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/resolutions`, { agendaItemId: M.itemId, opensAt: at(0), closesAt: at(HOUR) }), 400, 'window shorter than the rule pack allows');
    const vote = (email: string, entitlementId: string, choice: string, key: string, replacesId?: string) =>
      as(email).post(`/cases/${C.caseId}/resolutions/${r.id}/ballots`, { entitlementId, choice, idempotencyKey: key, ...(replacesId ? { replacesId } : {}) });

    const director403 = await vote(EMAIL.director, director, 'FOR', 'director-key-1');
    refused(director403, 403, 'director votes');
    expect(director403.body.code).toBe('NOT_ELIGIBLE');
    const other = await vote(EMAIL.fc1, bankB, 'FOR', 'fc1-for-bank-b');
    refused(other, 403, "Bank A votes Bank B's entitlement");
    expect(other.body.code).toBe('NOT_YOUR_VOTE');
    refused(await vote(EMAIL.coord, bankA, 'FOR', 'coord-direct-1'), 403, 'team member votes directly without evidence');

    const first = ok(await vote(EMAIL.fc1, bankA, 'AGAINST', 'fc1-key-0001'), 'Bank A votes');
    const replay = ok(await vote(EMAIL.fc1, bankA, 'AGAINST', 'fc1-key-0001'), 'same ballot replayed');
    expect(replay.replay).toBe(true);
    expect(replay.id).toBe(first.id);
    refused(await vote(EMAIL.fc1, bankA, 'FOR', 'fc1-key-0002'), 409, 'second ballot without replacing the first');
    ok(await vote(EMAIL.fc1, bankA, 'FOR', 'fc1-key-0003', first.id), 'Bank A corrects its vote');
    expect(await db().ballot.count({ where: { resolutionId: r.id } })).toBe(2);

    const view = ok(await coord.get(`/cases/${C.caseId}/resolutions/${r.id}`), 'count so far');
    expect(view.tally).toMatchObject({ for: '50.0001', against: '0', notVoted: '49.9999', outcome: 'REVIEW_REQUIRED' });
    // Bank B does not see the running count while the window is open.
    expect(ok(await as(EMAIL.fc2).get(`/cases/${C.caseId}/resolutions/${r.id}`), 'Bank B view').tally).toBeNull();

    // Finalisation is blocked while the result is not settled (window still open).
    const early = await as(EMAIL.rp).post(`/cases/${C.caseId}/resolutions/${r.id}/confirm`);
    refused(early, 409, 'confirm while the window is open');
    expect(early.body.code).toBe('OUTCOME_NEEDS_REVIEW');
  });

  it.todo('unresolved denominator: an approved register always adds to 100% (import refuses otherwise), so a resolution with an unresolved denominator cannot be created through the API to show the block');

  it('computes the outcome in fixed precision under the synthetic rules: 50.0001% passes, 49.9999% does not', async () => {
    const recorded = async (resolutionId: string, entitlementId: string, choice: string, key: string) =>
      ok(await coord.post(`/cases/${C.caseId}/resolutions/${resolutionId}/ballots`, { entitlementId, choice, idempotencyKey: key, evidence: 'Vote received by email from the authorised representative (test)', castAt: at(-2 * HOUR) }), `record ${choice}`);
    const open = async (agendaItemId: string) => ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/resolutions`, { agendaItemId, opensAt: at(-14 * HOUR), closesAt: at(-MIN) }), 'open a closed window');

    const pass = await open(M.extraItemIds[0]);
    await recorded(pass.id, bankA, 'FOR', `pass-a-${pass.id}`);
    await recorded(pass.id, bankB, 'AGAINST', `pass-b-${pass.id}`);
    const c1 = ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/resolutions/${pass.id}/confirm`), 'confirm 50.0001%');
    expect(c1.outcome).toMatchObject({ outcome: 'PASSED', for: '50.0001', against: '49.9999', denominator: '100', threshold: '50', comparison: 'MORE_THAN' });

    const fail = await open(M.extraItemIds[1]);
    await recorded(fail.id, bankA, 'AGAINST', `fail-a-${fail.id}`);
    await recorded(fail.id, bankB, 'FOR', `fail-b-${fail.id}`);
    const c2 = ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/resolutions/${fail.id}/confirm`), 'confirm 49.9999%');
    expect(c2.outcome).toMatchObject({ outcome: 'NOT_PASSED', for: '49.9999', against: '50.0001' });

    // Confirming again changes nothing; no ballots after confirmation.
    expect(ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/resolutions/${pass.id}/confirm`), 'confirm again').alreadyConfirmed).toBe(true);
    refused(await coord.post(`/cases/${C.caseId}/resolutions/${pass.id}/ballots`, { entitlementId: bankB, choice: 'FOR', idempotencyKey: `late-${pass.id}`, evidence: 'Late vote (test)', castAt: at(-HOUR) }), 409, 'ballot after confirmation');
  });
});
