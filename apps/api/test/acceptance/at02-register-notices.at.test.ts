/**
 * AT-02 · Register and notices (AGIRCP-SSD-PKG-001 §7).
 * Reject malformed or duplicate import rows. Approve a corrected snapshot and issue a pack. Replay
 * dispatch and simulate a transient failure. Expect one effective issue record and traceable
 * attempts. Change agenda wording and confirm a new approval and controlled recirculation with the
 * original pack retrievable.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { approveRegister, as, CaseFixture, db, EMAIL, freshCase, GOOD_REGISTER, issuedMeeting, MeetingFixture, ok, refused, registerCsv, today } from './lib';

describe('AT-02 register and notices', () => {
  let C: CaseFixture;
  let M: MeetingFixture;
  const coord = as(EMAIL.coord);

  beforeAll(async () => { C = await freshCase('AT-02', { register: false }); });

  it('rejects malformed and duplicate rows, and a version with errors cannot be checked or approved', async () => {
    const bad = registerCsv([
      ['FC-A', 'Bank A (test)', 'FINANCIAL_CREDITOR', 'no', EMAIL.fc1, '60000000', '60', 'CLAIM-A'],
      ['FC-A', 'Bank A again (test)', 'FINANCIAL_CREDITOR', 'no', 'second@bank-a.test', '1', '10', 'CLAIM-A2'],
      ['FC-B', 'Bank B (test)', 'LENDER', 'maybe', 'not-an-email', '12.345', '40', 'CLAIM-B'],
      ['OC-C', 'Supplier C (test)', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'no', EMAIL.oc, '', '5', ''],
    ]);
    const preview = ok(await coord.post(`/cases/${C.caseId}/creditor-registers/preview`, { csv: bad }), 'preview');
    expect(preview.approvable).toBe(false);
    const fields = (preview.issues as { severity: string; field: string; line: number }[]).filter((i) => i.severity === 'ERROR').map((i) => `${i.line}:${i.field}`);
    expect(fields).toEqual(expect.arrayContaining(['3:party_ref', '4:category', '4:related_party', '4:representative_email', '4:admitted_amount', '5:voting_share_percent']));
    // Nothing was saved by the preview.
    expect(ok(await coord.get(`/cases/${C.caseId}/creditor-registers`), 'list')).toHaveLength(0);

    const imp = ok(await coord.post(`/cases/${C.caseId}/creditor-registers/import`, { fileName: 'bad.csv', csv: bad, effectiveAt: today() }), 'import with errors');
    expect(imp.approvable).toBe(false);
    const check = await as(EMAIL.checker).post(`/cases/${C.caseId}/creditor-registers/${imp.id}/check`);
    refused(check, 409, 'check a version with errors');
    expect(check.body.code).toBe('REGISTER_HAS_ERRORS');
    refused(await as(EMAIL.rp).post(`/cases/${C.caseId}/creditor-registers/${imp.id}/approve`), [403, 409], 'approve a version with errors');
  });

  it('approves the corrected snapshot after maker, checker and RP; an earlier approved version is kept as superseded', async () => {
    // Maker cannot check own work; RP cannot approve before a check.
    const imp = ok(await coord.post(`/cases/${C.caseId}/creditor-registers/import`, { fileName: 'corrected.csv', csv: GOOD_REGISTER, effectiveAt: today() }), 'import corrected');
    refused(await as(EMAIL.rp).post(`/cases/${C.caseId}/creditor-registers/${imp.id}/approve`), 403, 'approve before check');
    refused(await coord.post(`/cases/${C.caseId}/creditor-registers/${imp.id}/check`), 403, 'maker checks own import');
    ok(await as(EMAIL.checker).post(`/cases/${C.caseId}/creditor-registers/${imp.id}/check`), 'check');
    ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/creditor-registers/${imp.id}/approve`), 'approve');
    const second = await approveRegister(C.caseId, GOOD_REGISTER, 'corrected-again.csv');
    const list = ok(await coord.get(`/cases/${C.caseId}/creditor-registers`), 'list') as { id: string; status: string }[];
    expect(list.find((v) => v.id === imp.id)?.status).toBe('SUPERSEDED');
    expect(list.find((v) => v.id === second)?.status).toBe('APPROVED');
    expect(list.filter((v) => v.status === 'APPROVED')).toHaveLength(1);
  });

  it('issues a notice pack once, however often issue is replayed', async () => {
    M = await issuedMeeting(C.caseId, 'AT-02 meeting of the CoC (test)');
    const again = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${M.noticeId}/issue`), 'replay issue');
    expect(again.alreadyIssued).toBe(true);
    const d = ok(await coord.get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'meeting');
    expect(d.notices.filter((n: { status: string }) => n.status === 'ISSUED')).toHaveLength(1);
    // One delivery record per recipient (Bank A, Bank B, Supplier C, Director D under the test rules).
    const dispatches = d.notices[0].dispatches as { email: string }[];
    expect(dispatches.map((x) => x.email).sort()).toEqual([EMAIL.director, EMAIL.fc1, EMAIL.fc2, EMAIL.oc].sort());
    const events = await db().calendarEvent.count({ where: { caseId: C.caseId, type: 'COC_MEETING' } });
    expect(events).toBe(1);
  });

  it('sends each recipient one email; a replay sends nothing twice', async () => {
    const first = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${M.noticeId}/send`), 'send');
    expect(first.attempted).toBe(4);
    expect(first.sent).toBe(4);
    const replay = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${M.noticeId}/send`), 'send again');
    expect(replay.attempted).toBe(0);
  });

  it('records a failed delivery and its manual re-delivery, both traceable, still one record per recipient', async () => {
    const d = ok(await coord.get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'meeting');
    const target = (d.notices[0].dispatches as { id: string; email: string }[]).find((x) => x.email === EMAIL.fc2)!;
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/dispatches/${target.id}`, { status: 'FAILED' }), 400, 'failure without a reason');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/dispatches/${target.id}`, { status: 'FAILED', error: 'Mailbox full (test: transient failure)' }), 'record failure');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/dispatches/${target.id}`, { status: 'DELIVERED_MANUALLY', receipt: 'Re-sent from the RP office mailbox (test), message id TEST-1' }), 'record re-delivery');
    const rows = await db().dispatchAttempt.findMany({ where: { noticeVersionId: M.noticeId, email: EMAIL.fc2 } });
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('DELIVERED_MANUALLY');
    const trail = await db().auditEvent.findMany({ where: { caseId: C.caseId, entityId: target.id, action: 'NOTICE_DELIVERY_RECORDED' }, orderBy: { seq: 'asc' } });
    expect(trail.map((t) => (t.details as { to: string }).to)).toEqual(['FAILED', 'DELIVERED_MANUALLY']);
  });

  it('needs a new approval and recirculation after the agenda wording changes; the original pack stays retrievable', async () => {
    const before = ok(await coord.get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'meeting before');
    const original = before.notices.find((n: { id: string }) => n.id === M.noticeId);
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/items/${M.itemId}/edit`, { wording: 'RESOLVED THAT the CIRP costs up to 31 December, as revised, be approved (test).' }), 'edit wording');

    const v2 = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions`, { documentIds: [] }), 'prepare v2');
    expect(v2.versionNo).toBe(2);
    expect(v2.packHash).not.toBe(original.packHash);
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${v2.id}/issue`), 409, 'issue v2 without approval');
    ok(await as(EMAIL.checker).post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${v2.id}/check`), 'check v2');
    ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${v2.id}/approve`), 'approve v2');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/notice-versions/${v2.id}/issue`), 'issue v2');

    const after = ok(await coord.get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'meeting after');
    const v1 = after.notices.find((n: { id: string }) => n.id === M.noticeId);
    expect(v1.status).toBe('SUPERSEDED');
    expect(v1.packHash).toBe(original.packHash);
    expect(v1.items[0].wording).toBe(original.items[0].wording);
    expect(after.notices.find((n: { id: string }) => n.id === v2.id).items[0].wording).toContain('as revised');
    // Recirculation: a fresh delivery record for every recipient of v2.
    expect(await db().dispatchAttempt.count({ where: { noticeVersionId: v2.id } })).toBe(4);
    // A creditor sees both issued versions, without the other recipients' emails.
    const fc = ok(await as(EMAIL.fc1).get(`/cases/${C.caseId}/meetings/${M.meetingId}`), 'creditor view');
    expect(fc.notices.map((n: { versionNo: number }) => n.versionNo).sort()).toEqual([1, 2]);
    expect(JSON.stringify(fc.notices)).not.toContain(EMAIL.fc2);
  });
});
