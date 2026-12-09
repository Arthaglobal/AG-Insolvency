import { Prisma } from '@prisma/client';
import { toScaled } from '../common/decimal';
import { PACKS, Route, selectPack } from './rulepack';
import { Entitlement } from './meeting-rules';

/**
 * Which rule pack applies on this server. Test rules are used only when COC_SYNTHETIC_RULES=on, and
 * never in production. Until the legal reviewer approves a real pack, outcomes stay provisional.
 */
export function packFor(route: string, onDate: Date) {
  const synthetic = process.env.COC_SYNTHETIC_RULES === 'on' && process.env.NODE_ENV !== 'production';
  const iso = new Date(onDate.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  return selectPack(PACKS, route as Route, iso, { synthetic });
}

/** The pack recorded on a notice or resolution (by id and version). */
export function packById(id: string, version: number) {
  return PACKS.find((p) => p.id === id && p.version === version) ?? null;
}

/**
 * Whether an outcome under this pack may be confirmed. Approved packs always; synthetic packs only
 * on a developer's machine with COC_ALLOW_TEST_CONFIRM=on (to demonstrate the flow end to end).
 */
export function confirmable(pack: { status: string }) {
  if (pack.status === 'APPROVED') return true;
  return pack.status === 'SYNTHETIC' && process.env.COC_ALLOW_TEST_CONFIRM === 'on' && process.env.NODE_ENV !== 'production';
}

export const share = (d: Prisma.Decimal | string | number) => toScaled(d.toString());

export function toEntitlements(rows: { id: string; votingShare: Prisma.Decimal; votes: boolean }[]): Entitlement[] {
  return rows.map((r) => ({ id: r.id, votingShare: share(r.votingShare), votes: r.votes }));
}
