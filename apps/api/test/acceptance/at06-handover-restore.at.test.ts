/**
 * AT-06 · Handover and recovery (AGIRCP-SSD-PKG-001 §7).
 * Change RP and revoke an obsolete grant. Verify denial across direct and indirect paths, preserve
 * historic approvals, and reassign open actions. Restore a test backup and verify roles, document
 * hashes, audit links and replay evidence.
 *
 * The backup is a pg_dump (custom format, as scripts/backup.ps1 makes) of the test database, restored
 * into a scratch database whose name also ends in "_test"; that scratch database is dropped at the end.
 */
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { verifyChain } from '../../src/audit/chain';
import { as, at, CaseFixture, db, DAY, EMAIL, freshCase, grant, ok, refused, today, upload, userId } from './lib';
import { testDb } from './setup/env';

const REG = 'IBBI/IPA-000/IP-P00000/2026-27/00000';
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function pgTool(name: 'pg_dump' | 'pg_restore'): string {
  if (process.env.PG_BIN) return join(process.env.PG_BIN, name);
  const base = 'C:\\Program Files\\PostgreSQL';
  if (process.platform === 'win32' && existsSync(base)) {
    const v = readdirSync(base).filter((d) => existsSync(join(base, d, 'bin', `${name}.exe`))).sort((a, b) => Number(b) - Number(a))[0];
    if (v) return join(base, v, 'bin', `${name}.exe`);
  }
  return name;
}

/** Connection parts for the PostgreSQL tools; the password goes in the environment, not the command line. */
function pgArgs(url: string) {
  const u = new URL(url);
  return { args: ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username)], env: { ...process.env, PGPASSWORD: decodeURIComponent(u.password) } };
}

describe('AT-06 handover and recovery', () => {
  let C: CaseFixture;
  let oldRpAssignment: string;
  let newRpAssignment: string;
  let docId: string;
  let actionId: string;
  let pendingToken: string;
  const oldRp = as(EMAIL.rp);
  const newRp = as(EMAIL.otherRp);

  beforeAll(async () => {
    C = await freshCase('AT-06');
    oldRpAssignment = ok(await oldRp.get(`/cases/${C.caseId}`), 'case').actingAs.assignmentId;
    docId = ok(await upload(as(EMAIL.coord), C.caseId, 'Information memorandum (test)', 'IM text (test)', 'PARTICIPANTS'), 'upload').id;
    ok(await as(EMAIL.coord).post(`/cases/${C.caseId}/calendar`, { type: 'DEADLINE', title: 'Claims update (test)', startsAt: at(3 * DAY), audience: 'TEAM', source: 'Test' }), 'team deadline');
    actionId = ok(await as(EMAIL.coord).post(`/cases/${C.caseId}/actions`, { sourceType: 'OTHER', sourceLabel: 'RP office (test)', title: 'Reply to Bank A on its claim (test)', ownerName: 'Test RP', ownerUserId: await userId(EMAIL.rp), dueOn: today() }), 'action for the RP').id;
  });

  it('records the replacement of the RP and brings in the successor', async () => {
    const appt = ok(await oldRp.post(`/cases/${C.caseId}/appointments`, { role: 'RP', appointeeType: 'INDIVIDUAL', ipName: 'Test RP (VRC Insolvency)', ipRegNo: REG, orderRef: 'Order appointing the RP (test)', orderDate: '2026-11-25' }), 'record RP appointment');
    ok(await oldRp.post(`/cases/${C.caseId}/appointments/${appt.id}/outcome`, { outcome: 'REPLACED', endOrderRef: 'NCLT order replacing the RP (test)', endedOn: today() }), 'record replacement');
    ok(await oldRp.post(`/cases/${C.caseId}/appointments`, { role: 'RP', appointeeType: 'INDIVIDUAL', userId: await userId(EMAIL.otherRp), ipName: 'Test RP of another case', ipRegNo: REG, orderRef: 'NCLT order appointing the new RP (test)', orderDate: today(), previousId: appt.id }), 'record new RP');
    newRpAssignment = await grant(C.caseId, EMAIL.otherRp, 'RP', null, 'Test: NCLT order appointing the new RP');
    // An invitation the outgoing RP approved in advance, not yet accepted when the RP's access ends.
    const inv = ok(await oldRp.post(`/cases/${C.caseId}/invitations`, { email: EMAIL.outsider, capacity: 'OPERATIONAL_CREDITOR', representedPartyId: C.parties.supplier, authorityNote: 'Test: invited by the outgoing RP' }), 'invite before handover');
    pendingToken = String(inv.link).split('/invitations/')[1];

    const appts = ok(await newRp.get(`/cases/${C.caseId}/appointments`), 'appointments');
    expect(JSON.stringify(appts)).toContain('REPLACED');
    expect(ok(await newRp.get(`/cases/${C.caseId}`), 'new RP opens').actingAs.isAppointed).toBe(true);
  });

  it('revokes the outgoing RP and denies every path afterwards', async () => {
    const r = await oldRp.post(`/cases/${C.caseId}/assignments/${newRpAssignment}/revoke`, { reason: 'x' });
    refused(r, 400, 'revoke without a proper reason');
    ok(await newRp.post(`/cases/${C.caseId}/assignments/${oldRpAssignment}/revoke`, { reason: 'Replaced by order of the NCLT (test)' }), 'new RP revokes the old grant');

    // Direct paths.
    for (const p of ['', '/documents', '/calendar', '/meetings', '/actions', '/audit', '/people', '/creditor-registers', '/appointments']) {
      refused(await oldRp.get(`/cases/${C.caseId}${p}`), 404, `old RP opens ${p || 'the case'}`);
    }
    expect((await oldRp.raw(`/cases/${C.caseId}/documents/${docId}/versions/1/download`)).status).toBe(404);
    refused(await oldRp.post(`/cases/${C.caseId}/creditor-registers/${C.registerId}/approve`), 404, 'old RP approves');
    refused(await oldRp.post(`/cases/${C.caseId}/invitations`, { email: 'someone@new.test', fullName: 'Someone New', capacity: 'OPERATIONAL_CREDITOR', representedPartyId: C.parties.supplier, authorityNote: 'Test' }), 404, 'old RP invites');
    // Indirect paths: case lists and calendar notices.
    expect(JSON.stringify(ok(await oldRp.get('/me/cases'), 'old RP cases'))).not.toContain(C.caseId);
    expect(ok(await oldRp.get(`/me/upcoming?caseId=${C.caseId}`), 'old RP upcoming')).toEqual([]);
  });

  it('does not let an invitation pre-approved by the revoked RP give access without the new RP', async () => {
    expect(ok(await as(EMAIL.outsider).post('/invitations/preview', { token: pendingToken }), 'preview').needsApproval).toBe(true);
    const acc = ok(await as(EMAIL.outsider).post('/invitations/accept', { token: pendingToken }), 'accept');
    // Accepted only as a proposal waiting for the new RP's approval.
    expect(acc.state).toBe('PROPOSED');
    refused(await as(EMAIL.outsider).get(`/cases/${C.caseId}`), 404, 'invitee opens the case');
    ok(await newRp.post(`/cases/${C.caseId}/assignments/${acc.assignmentId}/approve`), 'new RP approves');
    expect(ok(await as(EMAIL.outsider).get(`/cases/${C.caseId}`), 'invitee opens the case after approval').actingAs.capacity).toBe('OPERATIONAL_CREDITOR');
  });

  it("keeps the outgoing RP's approvals as they were", async () => {
    const reg = await db().creditorRegisterVersion.findUniqueOrThrow({ where: { id: C.registerId } });
    expect(reg.status).toBe('APPROVED');
    expect(reg.approvedById).toBe(await userId(EMAIL.rp));
    const list = ok(await newRp.get(`/cases/${C.caseId}/creditor-registers`), 'new RP sees registers') as { id: string; approvedById: string }[];
    expect(list.find((v) => v.id === C.registerId)?.approvedById).toBe(await userId(EMAIL.rp));
    const audit = await db().auditEvent.findFirst({ where: { caseId: C.caseId, action: 'REGISTER_APPROVED', entityId: C.registerId } });
    expect(audit?.actorId).toBe(await userId(EMAIL.rp));
  });

  it("shows the outgoing RP's open actions to the new RP", async () => {
    const actions = ok(await newRp.get(`/cases/${C.caseId}/actions`), 'actions') as { id: string; status: string }[];
    expect(actions.find((a) => a.id === actionId)?.status).toBe('OPEN');
  });

  it.todo("reassign open actions: there is no way yet to change an action's owner, so the outgoing RP's open actions keep their name (the new RP can complete or drop them)");

  describe('restore a test backup', () => {
    const src = testDb();
    const restoreName = `${src.name.replace(/_test$/, '')}_restore_test`;
    const restoreOwner = (() => { const u = new URL(src.ownerUrl); u.pathname = `/${restoreName}`; return u.toString(); })();
    const restoreApp = (() => { const u = new URL(src.appUrl); u.pathname = `/${restoreName}`; return u.toString(); })();
    let restored: PrismaClient;
    let work: string;

    beforeAll(async () => {
      if (!/^[a-z0-9_]+_restore_test$/.test(restoreName)) throw new Error('Unexpected restore database name.');
      work = mkdtempSync(join(tmpdir(), 'agi-restore-'));
      const dump = join(work, 'backup.dump');
      const s = pgArgs(src.ownerUrl);
      const d = spawnSync(pgTool('pg_dump'), [...s.args, '--format=custom', '--file', dump, src.name], { env: s.env, encoding: 'utf8' });
      if (d.status !== 0) throw new Error(`pg_dump failed: ${d.stderr}`);
      const server = new PrismaClient({ datasourceUrl: src.serverUrl });
      await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${restoreName}" WITH (FORCE)`);
      await server.$executeRawUnsafe(`CREATE DATABASE "${restoreName}"`);
      await server.$disconnect();
      const r = spawnSync(pgTool('pg_restore'), [...s.args, '--dbname', restoreName, '--exit-on-error', dump], { env: s.env, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`pg_restore failed: ${r.stderr}`);
      restored = new PrismaClient({ datasourceUrl: restoreOwner });
    });

    afterAll(async () => {
      await restored?.$disconnect();
      const server = new PrismaClient({ datasourceUrl: src.serverUrl });
      await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${restoreName}" WITH (FORCE)`).catch(() => undefined);
      await server.$disconnect();
      if (work) rmSync(work, { recursive: true, force: true });
    });

    it('restores the same roles and grants, including the revocation', async () => {
      const pick = (rows: { id: string; userId: string; capacity: string; state: string; representedPartyId: string | null }[]) =>
        rows.map((a) => `${a.id}|${a.userId}|${a.capacity}|${a.state}|${a.representedPartyId}`).sort();
      const where = { where: { caseId: C.caseId } };
      expect(pick(await restored.caseAssignment.findMany(where))).toEqual(pick(await db().caseAssignment.findMany(where)));
      const old = await restored.caseAssignment.findUniqueOrThrow({ where: { id: oldRpAssignment } });
      expect(old.state).toBe('REVOKED');
    });

    it('restores document hashes that still match the stored bytes', async () => {
      const storage = inject('storageDir');
      const versions = await restored.documentVersion.findMany({ where: { document: { caseId: C.caseId } } });
      expect(versions.length).toBeGreaterThan(0);
      for (const v of versions) {
        const live = await db().documentVersion.findUniqueOrThrow({ where: { id: v.id } });
        expect(v.sha256).toBe(live.sha256);
        if (v.storageKey) expect(sha(readFileSync(resolve(storage, 'vault', v.storageKey)))).toBe(v.sha256);
      }
    });

    it('restores every audit chain unbroken, ending where the original ends', async () => {
      const cases = await restored.insolvencyCase.findMany({ select: { id: true } });
      for (const { id } of cases) {
        const events = await restored.auditEvent.findMany({ where: { caseId: id }, orderBy: { seq: 'asc' } });
        const check = verifyChain(events.map((e) => ({ ...e, details: e.details })));
        expect(check, `audit chain of case ${id}`).toMatchObject({ ok: true });
        const last = await db().auditEvent.findFirst({ where: { caseId: id }, orderBy: { seq: 'desc' }, select: { hash: true } });
        expect(events.at(-1)?.hash ?? null).toBe(last?.hash ?? null);
      }
    });

    it('restores replay evidence: ballots with their idempotency keys and every delivery attempt', async () => {
      const keys = async (p: PrismaClient) => (await p.ballot.findMany({ select: { id: true, idempotencyKey: true, replacesId: true, source: true, evidence: true } })).map((b) => JSON.stringify(b)).sort();
      const attempts = async (p: PrismaClient) => (await p.dispatchAttempt.findMany({ select: { id: true, status: true, receipt: true, error: true } })).map((b) => JSON.stringify(b)).sort();
      expect(await keys(restored)).toEqual(await keys(db()));
      expect(await attempts(restored)).toEqual(await attempts(db()));
    });

    it('keeps the database protections after restore: case scoping and append-only audit for the application role', async () => {
      const app = new PrismaClient({ datasourceUrl: restoreApp });
      try {
        const unscoped = await app.$transaction(async (tx) => tx.document.count());
        expect(unscoped).toBe(0);
        const scoped = await app.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.case_ids', ${`{${C.caseId}}`}, true)`;
          return tx.document.count();
        });
        expect(scoped).toBe(await db().document.count({ where: { caseId: C.caseId } }));
        await expect(app.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.case_ids', ${`{${C.caseId}}`}, true)`;
          await tx.$executeRaw`UPDATE audit_events SET action = 'TAMPERED' WHERE case_id = ${C.caseId}::uuid`;
        })).rejects.toThrow();
      } finally {
        await app.$disconnect();
      }
    });
  });
});
