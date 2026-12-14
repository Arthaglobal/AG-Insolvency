/**
 * AT-04 · Decisions and minutes (AGIRCP-SSD-PKG-001 §7).
 * Record an authorised decision and resolve any late result. Authenticate, lock and attempt an
 * unauthorised edit. Expect immutable bytes and an approved correction path. Generate an Action
 * Taken Report with sources, open actions and an as-of date.
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { as, at, CaseFixture, db, DAY, EMAIL, entitlement, freshCase, HOUR, issuedMeeting, MeetingFixture, ok, refused, today } from './lib';

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('AT-04 decisions and minutes', () => {
  let C: CaseFixture;
  let M: MeetingFixture;
  let decisionId: string;
  let minutesId: string;
  let lockedBody: string;
  const coord = as(EMAIL.coord);
  const rp = as(EMAIL.rp);

  beforeAll(async () => {
    C = await freshCase('AT-04');
    M = await issuedMeeting(C.caseId, 'AT-04 meeting of the CoC (test)');
  });

  it('records an authorised decision; a late ballot is refused and does not change it', async () => {
    const r = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/resolutions`, { agendaItemId: M.itemId, opensAt: at(-14 * HOUR), closesAt: at(-HOUR) }), 'open');
    const [a, b] = await Promise.all(['FC-A', 'FC-B'].map((x) => entitlement(C.caseId, M.meetingId, x)));
    const rec = (entitlementId: string, choice: string, castAt: string, key: string) =>
      coord.post(`/cases/${C.caseId}/resolutions/${r.id}/ballots`, { entitlementId, choice, idempotencyKey: key, evidence: 'Ballot received by email (test)', castAt });
    ok(await rec(a, 'FOR', at(-3 * HOUR), 'at04-a-0001'), 'Bank A in time');
    const late = await rec(b, 'AGAINST', at(-30 * 60_000), 'at04-b-late1');
    refused(late, 409, 'Bank B after the window closed');
    expect(late.body.code).toBe('OUTSIDE_WINDOW');
    // Only the appointed professional confirms.
    refused(await coord.post(`/cases/${C.caseId}/resolutions/${r.id}/confirm`), 403, 'coordinator confirms');
    const c = ok(await rp.post(`/cases/${C.caseId}/resolutions/${r.id}/confirm`), 'RP confirms');
    expect(c.outcome).toMatchObject({ outcome: 'PASSED', for: '60', against: '0', notVoted: '40' });
    decisionId = r.id;
    const decisions = ok(await rp.get(`/cases/${C.caseId}/decisions`), 'decisions') as { id: string; outcome: string }[];
    expect(decisions).toEqual(expect.arrayContaining([expect.objectContaining({ id: decisionId, outcome: 'PASSED' })]));
  });

  it('takes minutes through check, circulation, authentication and lock; locked text cannot be edited by anyone', async () => {
    ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/status`, { to: 'IN_SESSION' }), 'in session');
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/status`, { to: 'HELD' }), 403, 'coordinator closes the meeting');
    ok(await rp.post(`/cases/${C.caseId}/meetings/${M.meetingId}/status`, { to: 'HELD' }), 'RP records the meeting as held');

    const v = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/minutes`, {}), 'draft minutes');
    minutesId = v.id;
    expect(v.body).toMatch(/Result of voting: for 60%, against 0%, abstained 0%, not voted 40%\. .*Passed\./);
    const body = `${v.body}\n\nThe chair thanked the members (test).`;
    ok(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/edit`, { body }), 'edit draft');
    ok(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'IN_REVIEW' }), 'send for check');
    refused(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/check`), 403, 'preparer checks own minutes');
    ok(await as(EMAIL.checker).post(`/cases/${C.caseId}/minutes/${minutesId}/check`), 'checker checks');
    refused(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'CIRCULATED' }), 403, 'coordinator circulates');
    ok(await rp.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'CIRCULATED' }), 'RP circulates');
    refused(await rp.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'AUTHENTICATED' }), 400, 'authenticate without evidence');
    ok(await rp.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'AUTHENTICATED', evidence: 'Signed by the chair on paper (test), scan on file' }), 'authenticate');
    ok(await rp.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'LOCKED' }), 'lock');

    refused(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/edit`, { body: 'Rewritten after locking (test) — should be refused.' }), 409, 'team edits locked minutes');
    refused(await as(EMAIL.fc1).post(`/cases/${C.caseId}/minutes/${minutesId}/edit`, { body: 'A creditor rewrites the minutes (test) — refused.' }), 403, 'creditor edits minutes');
    refused(await coord.post(`/cases/${C.caseId}/minutes/${minutesId}/status`, { to: 'DRAFT' }), 409, 'move locked minutes back to draft');

    const row = await db().minutesVersion.findUniqueOrThrow({ where: { id: minutesId } });
    expect(row.status).toBe('LOCKED');
    expect(row.body).toBe(body);
    expect(row.bodyHash).toBe(sha(body));
    lockedBody = row.body;
    // Creditors read the locked minutes.
    const seen = ok(await as(EMAIL.fc1).get(`/cases/${C.caseId}/meetings/${M.meetingId}/minutes`), 'creditor reads minutes') as { id: string }[];
    expect(seen.map((x) => x.id)).toContain(minutesId);
  });

  it('corrects locked minutes only through a new, approved version; the original bytes stay', async () => {
    refused(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/minutes`, {}), 400, 'correction without a reason');
    const v2 = ok(await coord.post(`/cases/${C.caseId}/meetings/${M.meetingId}/minutes`, { correctionReason: 'Name of the Bank B representative misspelt (test)' }), 'start correction');
    expect(v2.versionNo).toBe(2);
    expect(v2.supersedesId).toBe(minutesId);
    const fixed = `${lockedBody}\n\nCorrection: name of the Bank B representative (test).`;
    ok(await coord.post(`/cases/${C.caseId}/minutes/${v2.id}/edit`, { body: fixed }), 'edit correction');
    ok(await coord.post(`/cases/${C.caseId}/minutes/${v2.id}/status`, { to: 'IN_REVIEW' }), 'send correction for check');
    ok(await as(EMAIL.checker).post(`/cases/${C.caseId}/minutes/${v2.id}/check`), 'check correction');
    ok(await rp.post(`/cases/${C.caseId}/minutes/${v2.id}/status`, { to: 'CIRCULATED' }), 'circulate correction');
    ok(await rp.post(`/cases/${C.caseId}/minutes/${v2.id}/status`, { to: 'AUTHENTICATED', evidence: 'Corrected copy signed by the chair (test)' }), 'authenticate correction');

    const v1 = await db().minutesVersion.findUniqueOrThrow({ where: { id: minutesId } });
    expect(v1.status).toBe('SUPERSEDED');
    expect(v1.body).toBe(lockedBody);
    expect(v1.bodyHash).toBe(sha(lockedBody));
    const trail = await db().auditEvent.findMany({ where: { caseId: C.caseId, entityId: v2.id }, orderBy: { seq: 'asc' } });
    expect(trail.map((e) => e.action)).toEqual(['MINUTES_CORRECTION_STARTED', 'MINUTES_EDITED', 'MINUTES_IN_REVIEW', 'MINUTES_CHECKED', 'MINUTES_CIRCULATED', 'MINUTES_AUTHENTICATED']);
  });

  it('produces an Action Taken Report as on a date, with sources, open and completed actions', async () => {
    const coordUser = await db().appUser.findUniqueOrThrow({ where: { email: EMAIL.coord } });
    const open = ok(await coord.post(`/cases/${C.caseId}/actions`, { sourceType: 'RESOLUTION', sourceId: decisionId, title: 'Pay the approved CIRP costs (test)', ownerName: 'Test Coordinator', ownerUserId: coordUser.id, dueOn: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10) }), 'open action');
    expect(open.sourceLabel).toMatch(/CoC meeting \d+, item 1/);
    const done = ok(await coord.post(`/cases/${C.caseId}/actions`, { sourceType: 'MEETING', sourceLabel: 'AT-04 meeting (test)', title: 'Circulate the minutes (test)', ownerName: 'Test Coordinator', dueOn: today() }), 'second action');
    refused(await coord.post(`/cases/${C.caseId}/actions/${done.id}/complete`, {}), 400, 'complete without evidence');
    ok(await coord.post(`/cases/${C.caseId}/actions/${done.id}/complete`, { evidence: 'Emailed to all members on the same day (test)' }), 'complete with evidence');

    const atr = ok(await coord.post(`/cases/${C.caseId}/actions/atr`, { asOf: today() }), 'ATR');
    const file = await as(EMAIL.fc1).raw(`/cases/${C.caseId}/documents/${atr.documentId}/versions/1/download`);
    expect(file.status).toBe(200);
    const text = file.bytes.toString('utf8');
    expect(text).toContain(`As on ${today()}`);
    expect(text).toMatch(/OPEN\n- Pay the approved CIRP costs \(test\) \| owner: Test Coordinator \| due .* \| \d+ days overdue \| from: CoC meeting \d+, item 1/);
    expect(text).toContain('Circulate the minutes (test) | owner: Test Coordinator | done');
    expect(text).toContain('evidence: Emailed to all members on the same day (test)');
  });
});
