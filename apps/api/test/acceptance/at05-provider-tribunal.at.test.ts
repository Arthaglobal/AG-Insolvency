/**
 * AT-05 · Provider and tribunal (AGIRCP-SSD-PKG-001 §7).
 * Simulate failed meeting provisioning after a timeout and reconcile without duplicate meetings.
 * Test verified manual fallback. Update an official hearing listing and ensure authorised recipients
 * receive the corrected link. Clicking Join shall never assert appearance.
 *
 * No meeting-provider adapter (Zoom/Teams) is built yet: the meeting link is entered by hand. So the
 * provisioning-timeout part is pending; the manual fallback is what runs today.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { as, at, CaseFixture, db, DAY, EMAIL, freshCase, ok, refused } from './lib';

const MANUAL_LINK = 'https://meet.example.test/j/222';

describe('AT-05 provider and tribunal', () => {
  let C: CaseFixture;
  const coord = as(EMAIL.coord);

  beforeAll(async () => { C = await freshCase('AT-05'); });

  it.todo('provider provisioning: no Zoom/Teams adapter yet, so a provisioning timeout and its reconciliation cannot be simulated (M3 "selected provider adapter if ready")');

  it('manual fallback: a hand-entered link reaches invitees only after the notice is approved and issued', async () => {
    const m = ok(await coord.post(`/cases/${C.caseId}/meetings`, { title: 'AT-05 meeting (test)', scheduledAt: at(5 * DAY), mode: 'VIDEO' }), 'meeting without a link');
    refused(await coord.patch(`/cases/${C.caseId}/meetings/${m.id}`, { providerUrl: 'http://meet.example.test/j/insecure' }, { 'if-match': String(m.version) }), 400, 'non-https link');
    const e = ok(await coord.patch(`/cases/${C.caseId}/meetings/${m.id}`, { providerUrl: MANUAL_LINK }, { 'if-match': String(m.version) }), 'add manual link');
    refused(await coord.patch(`/cases/${C.caseId}/meetings/${m.id}`, { title: 'Stale edit (test)' }, { 'if-match': String(m.version) }), 412, 'edit with a stale version');
    expect(e.version).toBe(m.version + 1);
    // Invitees do not see a meeting in preparation at all.
    refused(await as(EMAIL.fc1).get(`/cases/${C.caseId}/meetings/${m.id}`), 404, 'creditor opens a draft meeting');

    ok(await coord.post(`/cases/${C.caseId}/meetings/${m.id}/items`, { title: 'Update by the RP (test)', wording: 'To note the update by the RP.' }), 'item');
    const n = ok(await coord.post(`/cases/${C.caseId}/meetings/${m.id}/notice-versions`, { documentIds: [] }), 'notice');
    ok(await as(EMAIL.checker).post(`/cases/${C.caseId}/meetings/${m.id}/notice-versions/${n.id}/check`), 'check');
    ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/meetings/${m.id}/notice-versions/${n.id}/approve`), 'approve');
    ok(await coord.post(`/cases/${C.caseId}/meetings/${m.id}/notice-versions/${n.id}/issue`), 'issue');
    // Issuing twice creates no second meeting or calendar entry.
    ok(await coord.post(`/cases/${C.caseId}/meetings/${m.id}/notice-versions/${n.id}/issue`), 'issue again');
    expect(await db().cocMeeting.count({ where: { caseId: C.caseId } })).toBe(1);
    expect(await db().calendarEvent.count({ where: { caseId: C.caseId, type: 'COC_MEETING' } })).toBe(1);

    const seen = ok(await as(EMAIL.fc1).get(`/cases/${C.caseId}/meetings/${m.id}`), 'creditor opens the issued meeting');
    expect(seen.meeting.providerUrl).toBe(MANUAL_LINK);
    const up = ok(await as(EMAIL.fc1).get(`/me/upcoming?caseId=${C.caseId}`), 'creditor upcoming') as { type: string; state: string; join: { kind: string; url?: string; official?: boolean } }[];
    expect(up.find((x) => x.type === 'COC_MEETING')).toMatchObject({ state: 'VERIFIED', join: { kind: 'OPEN', url: MANUAL_LINK, official: false } });
  });

  it('a corrected hearing listing reaches authorised recipients with the corrected official link only', async () => {
    const first = 'https://nclt.gov.in/hearing/test-111';
    const corrected = 'https://nclt.gov.in/hearing/test-222';
    const ev = ok(await coord.post(`/cases/${C.caseId}/calendar`, { type: 'TRIBUNAL_HEARING', title: 'NCLT – IA hearing (test)', startsAt: at(7 * DAY), audience: 'PARTICIPANTS', itemNo: '12', source: 'Counsel (test)' }), 'add hearing');
    const join = async (email: string) => (ok(await as(email).get(`/me/upcoming?caseId=${C.caseId}&type=TRIBUNAL_HEARING`), `${email} upcoming`) as { id: string; join: { kind: string; url?: string } }[]);

    expect((await join(EMAIL.fc1)).find((x) => x.id === ev.id)?.join.kind).toBe('NONE'); // not yet verified
    refused(await as(EMAIL.fc1).post(`/cases/${C.caseId}/calendar/${ev.id}/verify`, { to: 'VERIFIED', source: 'I checked (test)', officialUrl: first }), 403, 'creditor verifies a hearing');
    refused(await as(EMAIL.rp).post(`/cases/${C.caseId}/calendar/${ev.id}/verify`, { to: 'VERIFIED', source: 'Cause list (test)' }), 400, 'verify without the official link');
    refused(await as(EMAIL.rp).post(`/cases/${C.caseId}/calendar/${ev.id}/verify`, { to: 'VERIFIED', source: 'Cause list (test)', officialUrl: 'https://zoom.us/j/123' }), 400, 'verify with a non-official link');
    ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/calendar/${ev.id}/verify`, { to: 'VERIFIED', source: 'Cause list of the bench (test)', officialUrl: first }), 'verify');
    expect((await join(EMAIL.fc1)).find((x) => x.id === ev.id)?.join).toMatchObject({ kind: 'OPEN', url: first });

    // The tribunal changes the listing: a new entry supersedes the old one and must be verified again.
    const next = ok(await coord.post(`/cases/${C.caseId}/calendar/${ev.id}/reschedule`, { startsAt: at(8 * DAY), officialUrl: corrected, itemNo: '7', source: 'Revised cause list (test)' }), 'reschedule');
    ok(await as(EMAIL.rp).post(`/cases/${C.caseId}/calendar/${next.id}/verify`, { to: 'VERIFIED', source: 'Revised cause list (test)' }), 'verify corrected listing');
    for (const email of [EMAIL.fc1, EMAIL.fc2, EMAIL.oc, EMAIL.director]) {
      const rows = await join(email);
      expect(rows.map((r) => r.id), email).not.toContain(ev.id);
      expect(rows.find((r) => r.id === next.id)?.join, email).toMatchObject({ kind: 'OPEN', url: corrected });
      expect(JSON.stringify(rows), email).not.toContain(first);
    }
    expect((await join(EMAIL.outsider)).map((r) => r.id)).not.toContain(next.id);
    const old = await db().calendarEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(old.state).toBe('SUPERSEDED');
  });

  it('opening Join records nothing: no attendance, no appearance', async () => {
    const actor = await db().appUser.findUniqueOrThrow({ where: { email: EMAIL.fc1 } });
    const before = await db().auditEvent.count({ where: { caseId: C.caseId, actorId: actor.id } });
    const intervals = await db().attendanceInterval.count({ where: { caseId: C.caseId } });
    for (let i = 0; i < 3; i++) ok(await as(EMAIL.fc1).get(`/me/upcoming?caseId=${C.caseId}`), 'read join links');
    expect(await db().auditEvent.count({ where: { caseId: C.caseId, actorId: actor.id } })).toBe(before);
    expect(await db().attendanceInterval.count({ where: { caseId: C.caseId } })).toBe(intervals);
  });
});
