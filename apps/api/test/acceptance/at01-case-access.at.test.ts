/**
 * AT-01 · Case access (AGIRCP-SSD-PKG-001 §7).
 * Log in as a multi-case advocate. Switch between permitted cases and capacities. Attempt another
 * party's draft, URL, attachment, search entry and calendar notification. Expect correct scoped
 * results and denied discovery. A switched case shall not receive the prior case's draft.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { as, at, CaseFixture, DAY, EMAIL, freshCase, grant, ok, refused, upload } from './lib';

describe('AT-01 case access', () => {
  let A: CaseFixture;
  let B: CaseFixture;
  let counselForBankA: string;
  let counselForDirector: string;
  let counselInB: string;
  let draftId: string;

  beforeAll(async () => {
    A = await freshCase('AT-01 A', { register: false });
    B = await freshCase('AT-01 B', { register: false });
    // One advocate: for Bank A and for the director in case A, and for Bank B in case B.
    counselForBankA = await grant(A.caseId, EMAIL.counsel, 'COUNSEL', A.parties.bankA, 'Test: vakalatnama for Bank A');
    counselForDirector = await grant(A.caseId, EMAIL.counsel, 'COUNSEL', A.parties.director, 'Test: vakalatnama for the director');
    counselInB = await grant(B.caseId, EMAIL.counsel, 'COUNSEL', B.parties.bankB, 'Test: vakalatnama for Bank B');
  });

  it('lists every case the advocate may open, and only those', async () => {
    const mine = ok(await as(EMAIL.counsel).get('/me/cases'), 'my cases') as { id?: string; caseId?: string }[];
    const ids = JSON.stringify(mine);
    expect(ids).toContain(A.caseId);
    expect(ids).toContain(B.caseId);
    const fc2 = JSON.stringify(ok(await as(EMAIL.fc2).get('/me/cases'), 'fc2 cases'));
    expect(fc2).toContain(A.caseId);
    const outsider = JSON.stringify(ok(await as(EMAIL.outsider).get('/me/cases'), 'outsider cases'));
    expect(outsider).not.toContain(A.caseId);
    expect(outsider).not.toContain(B.caseId);
  });

  it('asks the advocate to choose a capacity where they hold two, and accepts either', async () => {
    const r = await as(EMAIL.counsel).get(`/cases/${A.caseId}`);
    refused(r, 409, 'two capacities without a choice');
    expect(r.body.code).toBe('CAPACITY_REQUIRED');
    expect(r.body.options.map((o: { assignmentId: string }) => o.assignmentId).sort()).toEqual([counselForBankA, counselForDirector].sort());
    const asBankA = ok(await as(EMAIL.counsel, counselForBankA).get(`/cases/${A.caseId}`), 'as counsel for Bank A');
    expect(asBankA.actingAs.partyId).toBe(A.parties.bankA);
    const asDirector = ok(await as(EMAIL.counsel, counselForDirector).get(`/cases/${A.caseId}`), 'as counsel for the director');
    expect(asDirector.actingAs.partyId).toBe(A.parties.director);
    // In case B there is one capacity: no choice needed. An assignment of case A is refused there.
    expect(ok(await as(EMAIL.counsel).get(`/cases/${B.caseId}`), 'case B').actingAs.assignmentId).toBe(counselInB);
    refused(await as(EMAIL.counsel, counselForBankA).get(`/cases/${B.caseId}`), 409, "case A's assignment used on case B");
  });

  it("keeps a party's draft from other parties, other capacities and other cases", async () => {
    const counselA = as(EMAIL.counsel, counselForBankA);
    const up = ok(await upload(counselA, A.caseId, 'Bank A draft reply (test)', 'Draft for Bank A only', 'PARTY', A.parties.bankA), 'upload Bank A draft');
    draftId = up.id;
    expect(up.scan).toBe('CLEAN');
    const path = `/cases/${A.caseId}/documents/${draftId}/versions/1/download`;

    // Bank A's own representative and the RP's team see it.
    expect((await as(EMAIL.fc1).raw(path)).status).toBe(200);
    expect((await as(EMAIL.rp).raw(path)).status).toBe(200);
    expect((await counselA.raw(path)).bytes.toString()).toBe('Draft for Bank A only');

    // Bank B, the same advocate acting for the director, and outsiders do not: not in lists, not by URL.
    for (const [who, c] of [['Bank B', as(EMAIL.fc2)], ['counsel for the director', as(EMAIL.counsel, counselForDirector)], ['supplier', as(EMAIL.oc)]] as const) {
      const list = ok(await c.get(`/cases/${A.caseId}/documents`), `${who} lists documents`) as { id: string }[];
      expect(list.map((d) => d.id), who).not.toContain(draftId);
      refused(await c.call('GET', path), 404, `${who} opens the draft by URL`);
      const f = new FormData();
      f.set('file', new Blob(['overwrite attempt']), 'x.txt');
      refused(await c.call('POST', `/cases/${A.caseId}/documents/${draftId}/versions`, f), [403, 404], `${who} adds a version`);
    }
    refused(await as(EMAIL.outsider).call('GET', path), 404, 'outsider opens the draft by URL');
  });

  it('does not carry a draft into the next case the advocate switches to', async () => {
    const inB = as(EMAIL.counsel);
    const list = ok(await inB.get(`/cases/${B.caseId}/documents`), 'case B documents') as { id: string }[];
    expect(list.map((d) => d.id)).not.toContain(draftId);
    // The case A document id under case B's address is not found.
    refused(await inB.call('GET', `/cases/${B.caseId}/documents/${draftId}/versions/1/download`), 404, "case A draft through case B's address");
  });

  it('answers the same for a case that exists but is not yours and one that does not exist', async () => {
    const real = await as(EMAIL.outsider).get(`/cases/${A.caseId}`);
    const none = await as(EMAIL.outsider).get(`/cases/${randomUUID()}`);
    refused(real, 404, 'outsider opens case A');
    refused(none, 404, 'outsider opens a made-up case');
    expect(real.body.message).toBe(none.body.message);
    for (const sub of ['documents', 'calendar', 'meetings', 'audit', 'people']) {
      refused(await as(EMAIL.outsider).get(`/cases/${A.caseId}/${sub}`), 404, `outsider opens ${sub}`);
      refused(await as(EMAIL.counsel).get(`/cases/${A.caseId}/${sub}`.replace(A.caseId, randomUUID())), 404, `counsel opens ${sub} of a made-up case`);
    }
  });

  it("sends a party's calendar notice only to that party", async () => {
    const ev = ok(await as(EMAIL.coord).post(`/cases/${A.caseId}/calendar`, {
      type: 'DEADLINE', title: 'Bank A: reply to the RP on its claim (test)', startsAt: at(4 * DAY), audience: 'PARTY', partyId: A.parties.bankA, source: 'Test',
    }), 'party event');
    const sees = async (email: string, acting?: string) => JSON.stringify(ok(await as(email, acting).get(`/me/upcoming?caseId=${A.caseId}`), `${email} upcoming`)).includes(ev.id);
    expect(await sees(EMAIL.fc1)).toBe(true);
    expect(await sees(EMAIL.fc2)).toBe(false);
    expect(await sees(EMAIL.oc)).toBe(false);
    expect(await sees(EMAIL.outsider)).toBe(false);
    const cal = ok(await as(EMAIL.fc2).get(`/cases/${A.caseId}/calendar`), 'Bank B calendar') as { id: string }[];
    expect(JSON.stringify(cal)).not.toContain(ev.id);
  });

  it.todo('search entry: there is no case search yet, so a search result cannot leak another party\'s draft (nothing to test until search is built)');
});
