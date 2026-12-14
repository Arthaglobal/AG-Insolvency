import { Prisma } from '@prisma/client';
import { toScaled } from '../common/decimal';
import { switchActive } from '../config/machine';
import { PACKS, Route, selectPack } from './rulepack';
import { Entitlement } from './meeting-rules';

/**
 * Which rule pack applies on this server. Test rules are used only when COC_SYNTHETIC_RULES=on on a machine
 * marked AGI_MACHINE=development, and never in production. Until the legal reviewer approves a real
 * pack, outcomes stay provisional.
 */
export function packFor(route: string, onDate: Date) {
  const synthetic = switchActive('COC_SYNTHETIC_RULES');
  const iso = new Date(onDate.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  return selectPack(PACKS, route as Route, iso, { synthetic });
}

/** The pack recorded on a notice or resolution (by id and version). */
export function packById(id: string, version: number) {
  return PACKS.find((p) => p.id === id && p.version === version) ?? null;
}

/**
 * Whether an outcome under this pack may be confirmed. Approved packs always; synthetic packs only
 * on a machine marked AGI_MACHINE=development with COC_ALLOW_TEST_CONFIRM=on (to demonstrate the flow
 * end to end).
 */
export function confirmable(pack: { status: string }) {
  if (pack.status === 'APPROVED') return true;
  return pack.status === 'SYNTHETIC' && switchActive('COC_ALLOW_TEST_CONFIRM');
}

export const share = (d: Prisma.Decimal | string | number) => toScaled(d.toString());

export function toEntitlements(rows: { id: string; votingShare: Prisma.Decimal; votes: boolean }[]): Entitlement[] {
  return rows.map((r) => ({ id: r.id, votingShare: share(r.votingShare), votes: r.votes }));
}
