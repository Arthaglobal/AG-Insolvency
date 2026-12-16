/**
 * Helpers for the acceptance tests: sign in as a made-up person (header sign-in, test switches on),
 * call the API over HTTP, and build a fresh case with its team, creditors, register and a meeting
 * through the same API the screens use. Each test file builds its own case, so files do not depend
 * on each other or on the order they run in.
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { BASE, testDb } from './setup/env';

export const EMAIL = {
  rp: 'rp@vrc.test', coord: 'coordinator@vrc.test', checker: 'checker@vrc.test',
  fc1: 'fc1@bank-a.test', fc2: 'fc2@bank-b.test', oc: 'oc@supplier.test', director: 'director@debtor.test',
  counsel: 'counsel@lawfirm.test', otherRp: 'other-rp@elsewhere.test', outsider: 'outsider@nowhere.test',
} as const;

export interface Res<T = any> { status: number; body: T }

export class Client {
  constructor(readonly email: string, private readonly actingAs?: string) {}
  /** The same person acting in a chosen capacity (or assignment id) on the case. */
  acting(capacityOrAssignment: string) { return new Client(this.email, capacityOrAssignment); }

  async call<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res<T>> {
    const h: Record<string, string> = { 'x-user-email': this.email, ...headers };
    if (this.actingAs) h['x-acting-as'] = this.actingAs;
    let payload: FormData | string | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(`${BASE}${path}`, { method, headers: h, body: payload });
    const text = await r.text();
    let parsed: unknown = text;
    try { parsed = text ? JSON.parse(text) : null; } catch { /* plain text or file */ }
    return { status: r.status, body: parsed as T };
  }
  get<T = any>(p: string) { return this.call<T>('GET', p); }
  post<T = any>(p: string, b: unknown = {}, h?: Record<string, string>) { return this.call<T>('POST', p, b, h); }
  patch<T = any>(p: string, b: unknown, h?: Record<string, string>) { return this.call<T>('PATCH', p, b, h); }
  async raw(p: string): Promise<{ status: number; bytes: Buffer }> {
    const h: Record<string, string> = { 'x-user-email': this.email };
    if (this.actingAs) h['x-acting-as'] = this.actingAs;
    const r = await fetch(`${BASE}${p}`, { headers: h });
    return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) };
  }
}

export const as = (email: string, actingAs?: string) => new Client(email, actingAs);

/** Fails with the API's own message, so a failing step says why. */
export function ok<T>(r: Res<T>, what: string): T {
  if (r.status < 200 || r.status >= 300) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 600)}`);
  return r.body;
}

export function refused(r: Res, status: number | number[], what: string) {
  const want = Array.isArray(status) ? status : [status];
  expect(want, `${what}: got HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`).toContain(r.status);
}

let owner: PrismaClient | undefined;
/** Owner connection to the test database, for checks the API does not expose (never the live database). */
export function db(): PrismaClient {
  owner ??= new PrismaClient({ datasourceUrl: testDb().ownerUrl });
  return owner;
}

export async function userId(email: string): Promise<string> {
  return (await db().appUser.findUniqueOrThrow({ where: { email } })).id;
}

const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString();
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const at = iso;
export const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

export interface CaseFixture {
  caseId: string;
  label: string;
  parties: { bankA: string; bankB: string; supplier: string; director: string };
  /** Assignment ids of the creditors' and director's access, by email. */
  grants: Record<string, string>;
  registerId: string;
}

/** Invites someone (by the RP, so pre-approved) and has them accept. Returns the assignment id. */
export async function grant(caseId: string, email: string, capacity: string, partyId: string | null, note: string): Promise<string> {
  const inv = ok(await as(EMAIL.rp).post(`/cases/${caseId}/invitations`, { email, capacity, representedPartyId: partyId, authorityNote: note }), `invite ${email}`);
  const token = String(inv.link).split('/invitations/')[1];
  const acc = ok(await as(email).post('/invitations/accept', { token }), `${email} accepts`);
  expect(acc.state).toBe('ACTIVE');
  return acc.assignmentId;
}

export function registerCsv(rows: string[][]): string {
  const head = 'party_ref,party_name,category,related_party,representative_email,admitted_amount,voting_share_percent,evidence_ref';
  return [head, ...rows.map((r) => r.join(','))].join('\n');
}

export const GOOD_REGISTER = registerCsv([
  ['FC-A', 'Bank A (test)', 'FINANCIAL_CREDITOR', 'no', EMAIL.fc1, '60000000', '60', 'CLAIM-A'],
  ['FC-B', 'Bank B (test)', 'FINANCIAL_CREDITOR', 'no', EMAIL.fc2, '40000000', '40', 'CLAIM-B'],
  ['OC-C', 'Supplier C (test)', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'no', EMAIL.oc, '', '0', ''],
  ['DIR-D', 'Director D (test)', 'SUSPENDED_DIRECTOR', 'no', EMAIL.director, '', '0', ''],
]);

/** Imports a register (coordinator), checks it (checker) and approves it (RP). Returns the version id. */
export async function approveRegister(caseId: string, csv: string, fileName = 'register.csv'): Promise<string> {
  const imp = ok(await as(EMAIL.coord).post(`/cases/${caseId}/creditor-registers/import`, { fileName, csv, effectiveAt: today() }), 'import register');
  expect(imp.approvable, JSON.stringify(imp.issues)).toBe(true);
  ok(await as(EMAIL.checker).post(`/cases/${caseId}/creditor-registers/${imp.id}/check`), 'check register');
  ok(await as(EMAIL.rp).post(`/cases/${caseId}/creditor-registers/${imp.id}/approve`), 'approve register');
  return imp.id;
}

/**
 * A new CIRP case of the test practice: RP, a coordinator (maker) and a checker on the team; Bank A,
 * Bank B, Supplier C and Director D as parties with their people invited and accepted; an approved
 * creditor register (Bank A 60%, Bank B 40%).
 */
export async function freshCase(label: string, opts: { register?: boolean } = {}): Promise<CaseFixture> {
  const rp = as(EMAIL.rp);
  const me = ok(await rp.get('/me'), 'me');
  const practice = me.organisations.find((o: { kind: string; isAdmin: boolean }) => o.kind === 'IP_PRACTICE' && o.isAdmin);
  expect(practice, 'the test RP administers a practice').toBeTruthy();
  const tag = randomUUID().slice(0, 8);
  const opened = ok(await rp.post('/cases', {
    ownerOrgId: practice.id, debtorName: `${label} Debtor Private Limited (test ${tag})`, internalRef: `AT/${tag}`, route: 'CIRP',
    myCapacity: 'RP', authorityNote: `Test: admission order (made up) for ${label}`,
  }), 'open case');
  const caseId: string = opened.caseId;
  for (const email of [EMAIL.coord, EMAIL.checker]) {
    ok(await rp.post(`/cases/${caseId}/team`, { userId: await userId(email), note: 'Test team' }), `add ${email} to team`);
  }
  const party = async (kind: string, name: string) => ok(await rp.post(`/cases/${caseId}/parties`, { kind, name }), `party ${name}`).id as string;
  const parties = {
    bankA: await party('FINANCIAL_CREDITOR', 'Bank A (test)'),
    bankB: await party('FINANCIAL_CREDITOR', 'Bank B (test)'),
    supplier: await party('OPERATIONAL_CREDITOR', 'Supplier C (test)'),
    director: await party('SUSPENDED_DIRECTOR', 'Director D (test)'),
  };
  const grants: Record<string, string> = {
    [EMAIL.fc1]: await grant(caseId, EMAIL.fc1, 'FINANCIAL_CREDITOR', parties.bankA, 'Test: board resolution of Bank A'),
    [EMAIL.fc2]: await grant(caseId, EMAIL.fc2, 'FINANCIAL_CREDITOR', parties.bankB, 'Test: board resolution of Bank B'),
    [EMAIL.oc]: await grant(caseId, EMAIL.oc, 'OPERATIONAL_CREDITOR', parties.supplier, 'Test: authorisation letter'),
    [EMAIL.director]: await grant(caseId, EMAIL.director, 'SUSPENDED_DIRECTOR', parties.director, 'Test: suspended director'),
  };
  const registerId = opts.register === false ? '' : await approveRegister(caseId, GOOD_REGISTER);
  return { caseId, label, parties, grants, registerId };
}

export interface MeetingFixture { meetingId: string; itemId: string; noticeId: string; extraItemIds: string[] }

/**
 * A video meeting five days ahead with one routine item (plus `extraItems` more; each item can be put
 * to vote once), notice prepared, checked, approved and issued.
 */
export async function issuedMeeting(caseId: string, title = 'Meeting of the CoC (test)', extraItems = 0): Promise<MeetingFixture> {
  const coord = as(EMAIL.coord);
  const m = ok(await coord.post(`/cases/${caseId}/meetings`, { title, scheduledAt: at(5 * DAY), mode: 'VIDEO', providerUrl: 'https://meet.example.test/j/111' }), 'create meeting');
  const item = ok(await coord.post(`/cases/${caseId}/meetings/${m.id}/items`, { title: 'Approval of CIRP costs (test)', wording: 'RESOLVED THAT the CIRP costs placed before the committee be approved.', resolutionClass: 'ROUTINE' }), 'agenda item');
  const extraItemIds: string[] = [];
  for (let i = 1; i <= extraItems; i++) {
    extraItemIds.push(ok(await coord.post(`/cases/${caseId}/meetings/${m.id}/items`, { title: `Routine matter ${i} (test)`, wording: `RESOLVED THAT routine matter ${i} be approved (test).`, resolutionClass: 'ROUTINE' }), `agenda item ${i + 1}`).id);
  }
  const n = ok(await coord.post(`/cases/${caseId}/meetings/${m.id}/notice-versions`, { documentIds: [] }), 'prepare notice');
  ok(await as(EMAIL.checker).post(`/cases/${caseId}/meetings/${m.id}/notice-versions/${n.id}/check`), 'check notice');
  ok(await as(EMAIL.rp).post(`/cases/${caseId}/meetings/${m.id}/notice-versions/${n.id}/approve`), 'approve notice');
  ok(await coord.post(`/cases/${caseId}/meetings/${m.id}/notice-versions/${n.id}/issue`), 'issue notice');
  return { meetingId: m.id, itemId: item.id, noticeId: n.id, extraItemIds };
}

export async function entitlement(caseId: string, meetingId: string, partyRef: string): Promise<string> {
  const rows = ok(await as(EMAIL.coord).get(`/cases/${caseId}/meetings/${meetingId}/entitlements`), 'entitlements') as { id: string; partyRef: string }[];
  const e = rows.find((r) => r.partyRef === partyRef);
  if (!e) throw new Error(`No entitlement ${partyRef}`);
  return e.id;
}

/** Uploads a small text document through the API. */
export async function upload(client: Client, caseId: string, title: string, text: string, audience: string, partyId?: string) {
  const f = new FormData();
  f.set('title', title);
  f.set('category', 'CORRESPONDENCE');
  f.set('audience', audience);
  if (partyId) f.set('partyId', partyId);
  f.set('file', new Blob([text], { type: 'text/plain' }), `${title.replace(/\W+/g, '-')}.txt`);
  return client.call('POST', `/cases/${caseId}/documents`, f);
}
