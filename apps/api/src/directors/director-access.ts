import { ForbiddenException } from '@nestjs/common';
import { TEAM } from '../access/capacities';
import { CaseActor, requireCap } from '../auth/actor';
import { Tx } from '../prisma/prisma.service';

const DIRECTOR_ONLY = { code: 'DIRECTOR_ONLY', message: 'This page is for a suspended director (or their counsel).' };

/**
 * The director's party an actor speaks for: a suspended director, or counsel bound to a suspended
 * director's party. Everything on the director's screens is scoped to that party.
 */
export async function directorParty(tx: Tx, actor: CaseActor): Promise<{ id: string; name: string }> {
  requireCap(actor, 'CASE_VIEW');
  if (!(actor.capacity === 'SUSPENDED_DIRECTOR' || actor.capacity === 'COUNSEL') || !actor.representedPartyId) throw new ForbiddenException(DIRECTOR_ONLY);
  const p = await tx.party.findFirst({ where: { id: actor.representedPartyId, caseId: actor.caseId }, select: { id: true, name: true, kind: true } });
  if (!p || p.kind !== 'SUSPENDED_DIRECTOR') throw new ForbiddenException(DIRECTOR_ONLY);
  return { id: p.id, name: p.name };
}

/** The professional's team on the case (appointed professional, coordinators). */
export const isTeam = (actor: CaseActor) => actor.isAppointed || actor.capacity === 'COORDINATOR';

/** The team, keeping case records: the appointed professional or a member with maker rights in case records. */
export function requireTeamWriter(actor: CaseActor) {
  if (!TEAM.includes(actor.capacity) || actor.capacity === 'SUPPORT') throw new ForbiddenException({ code: 'TEAM_ONLY', message: "This is recorded by the professional's team." });
  if (!(actor.isAppointed || actor.rights.maker.includes('CASE'))) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'You do not keep case records on this case. The appointed professional sets this on the Team tab.' });
}
