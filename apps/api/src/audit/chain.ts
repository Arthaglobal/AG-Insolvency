import { createHash } from 'node:crypto';

/**
 * Hash chain for the audit trail. Each event's hash covers its content and the previous event's
 * hash in the same chain (one chain per case), so any later change or removal breaks the chain.
 * The database also refuses updates and deletes (prisma/sql/protect.sql).
 */

export const GENESIS = '0'.repeat(64);

export interface AuditContent {
  caseId: string | null;
  seq: number;
  actorId: string | null;
  capacity: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  at: Date;
}

/** JSON with object keys sorted at every level, so the same content always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

export function eventHash(prevHash: string, e: AuditContent): string {
  // Only the content fields: a stored event also carries prevHash and hash, which must not be hashed.
  const body = canonicalJson({
    caseId: e.caseId, seq: e.seq, actorId: e.actorId, capacity: e.capacity, action: e.action,
    entityType: e.entityType, entityId: e.entityId, details: e.details ?? null, at: e.at.toISOString(),
  });
  return createHash('sha256').update(prevHash).update('\n').update(body).digest('hex');
}

export interface StoredEvent extends AuditContent {
  prevHash: string;
  hash: string;
}

/** Checks a chain read in seq order. Returns the first broken position, if any. */
export function verifyChain(events: StoredEvent[]): { ok: true; count: number } | { ok: false; brokenAtSeq: number; reason: string } {
  let prev = GENESIS;
  let expectSeq = 1;
  for (const e of events) {
    if (e.seq !== expectSeq) return { ok: false, brokenAtSeq: e.seq, reason: `Expected entry ${expectSeq}, found ${e.seq}: an entry is missing.` };
    if (e.prevHash !== prev) return { ok: false, brokenAtSeq: e.seq, reason: 'Entry does not follow the one before it.' };
    if (eventHash(prev, e) !== e.hash) return { ok: false, brokenAtSeq: e.seq, reason: 'Entry content has been changed.' };
    prev = e.hash;
    expectSeq += 1;
  }
  return { ok: true, count: events.length };
}
