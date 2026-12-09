import { Prisma } from '@prisma/client';
import { Tx } from '../prisma/prisma.service';
import { eventHash, GENESIS } from './chain';

export interface AuditInput {
  caseId: string | null;
  actorId: string | null;
  /** The capacity claimed when acting, e.g. "RP" (null for account-level events). */
  capacity: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Prisma.InputJsonObject;
  correlationId?: string | null;
}

/**
 * Records an audit event in the same transaction as the change it describes, chained to the case's
 * previous event. A transaction-level advisory lock serialises writers on the same chain so two
 * requests never take the same position.
 */
export async function writeAudit(tx: Tx, e: AuditInput) {
  const chainKey = e.caseId ?? 'account';
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chainKey}))`;
  const last = await tx.auditEvent.findFirst({ where: { caseId: e.caseId }, orderBy: { seq: 'desc' }, select: { seq: true, hash: true } });
  const content = {
    caseId: e.caseId,
    seq: (last?.seq ?? 0) + 1,
    actorId: e.actorId,
    capacity: e.capacity,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId ?? null,
    details: e.details ?? {},
    at: new Date(),
  };
  const prevHash = last?.hash ?? GENESIS;
  return tx.auditEvent.create({
    data: { ...content, correlationId: e.correlationId ?? null, prevHash, hash: eventHash(prevHash, content) },
  });
}
