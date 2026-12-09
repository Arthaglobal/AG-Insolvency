import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AppUser, Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, CurrentUser } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { APPOINTED, Capacity, inForce } from './capacities';
import { appointedRights, AREA_LABEL, AREAS, CHECK_AREAS, Duty, readRights, Rights, rightsProblems, teamRights } from './rights';

type Tx = Prisma.TransactionClient | PrismaService;

/**
 * Everyone on the case who makes or checks, with their rights now: used to refuse sending an entry
 * for checking when nobody else could check it.
 */
export async function caseTeam(db: Tx, caseId: string): Promise<{ userId: string; rights: Rights }[]> {
  const c = await db.insolvencyCase.findUnique({ where: { id: caseId }, select: { ownerOrgId: true, rpMayCheck: true } });
  if (!c) return [];
  const now = new Date();
  // Disabled logins do not count as checkers (as AGCSCM).
  const rows = (await db.caseAssignment.findMany({ where: { caseId, state: 'ACTIVE', user: { disabledAt: null } } })).filter((a) => inForce(a, now));
  const seats = await db.orgMember.findMany({ where: { orgId: c.ownerOrgId }, select: { userId: true, duty: true } });
  const seat = new Map(seats.map((s) => [s.userId, s.duty as Duty]));
  return rows.flatMap((a) => {
    if (APPOINTED.includes(a.capacity as Capacity)) return [{ userId: a.userId, rights: appointedRights(c.rpMayCheck) }];
    if (a.capacity === 'COORDINATOR') return [{ userId: a.userId, rights: teamRights(a.rights, (seat.get(a.userId) ?? null) as Duty | null) }];
    return [];
  });
}

const SetRights = z.object({
  maker: z.array(z.enum(AREAS)).max(AREAS.length),
  checker: z.array(z.enum(CHECK_AREAS)).max(CHECK_AREAS.length),
  download: z.boolean(),
}).strict();
const AddMember = z.object({ userId: z.string().uuid(), note: z.string().trim().max(300).optional() }).strict();
const OnePerson = z.object({ rpMayCheck: z.boolean(), reason: z.string().trim().min(3, 'Give a reason.').max(300) }).strict();
const Seat = z.object({ duty: z.enum(['MAKER', 'CHECKER', 'BOTH', 'NONE']), title: z.string().trim().max(80).nullable().optional(), isAdmin: z.boolean().optional() }).strict();

function requireAppointed(actor: CaseActor) {
  if (!actor.isAppointed) throw new ForbiddenException({ code: 'APPROVER_ONLY', message: 'Only the appointed professional sets up the case team.' });
}

/**
 * Case team set-up (AGCSCM's pattern): the appointed professional picks people from the practice
 * for this case and ticks, area by area, who prepares and who checks. Practice seats are kept by
 * the practice's administrator.
 */
@Controller()
@UseGuards(AuthGuard)
export class TeamController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('cases/:caseId/team')
  async team(@CurrentActor() actor: CaseActor) {
    if (!actor.isAppointed && actor.capacity !== 'COORDINATOR') throw new ForbiddenException({ code: 'TEAM_ONLY', message: "Only the professional's team sees the team set-up." });
    const c = await this.prisma.withCase(actor.caseId, (tx) => tx.insolvencyCase.findUnique({ where: { id: actor.caseId }, select: { ownerOrgId: true, rpMayCheck: true, ownerOrg: { select: { name: true } } } }));
    if (!c) throw new NotFoundException();
    const now = new Date();
    const rows = (await this.prisma.caseAssignment.findMany({
      where: { caseId: actor.caseId, state: 'ACTIVE', capacity: { in: ['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR'] } },
      include: { user: { select: { fullName: true, email: true } } }, orderBy: { createdAt: 'asc' },
    })).filter((a) => inForce(a, now));
    const seats = await this.prisma.orgMember.findMany({ where: { orgId: c.ownerOrgId }, include: { user: { select: { fullName: true, email: true, disabledAt: true } } } });
    const seat = new Map(seats.map((s) => [s.userId, s]));
    const members = rows.map((a) => {
      const s = seat.get(a.userId);
      const appointed = APPOINTED.includes(a.capacity as Capacity);
      const duty = (s?.duty ?? null) as Duty | null;
      return {
        assignmentId: a.id, userId: a.userId, name: a.user.fullName, email: a.user.email, capacity: a.capacity, appointed,
        duty, title: s?.title ?? null, customised: !appointed && readRights(a.rights) !== null,
        rights: appointed ? appointedRights(c.rpMayCheck) : teamRights(a.rights, duty), isMe: a.userId === actor.userId,
      };
    });
    const onCase = new Set(rows.map((r) => r.userId));
    const team = members.map((m) => ({ userId: m.userId, rights: m.rights }));
    const gaps = CHECK_AREAS.filter((area) => {
      const makers = team.filter((m) => m.rights.maker.includes(area));
      return makers.length > 0 && !makers.every((mk) => team.some((o) => o.userId !== mk.userId && o.rights.checker.includes(area)));
    });
    return {
      practice: c.ownerOrg.name, rpMayCheck: c.rpMayCheck, areas: AREAS.map((a) => ({ area: a, label: AREA_LABEL[a], checkable: (CHECK_AREAS as readonly string[]).includes(a) })),
      members,
      available: actor.isAppointed ? seats.filter((s) => !onCase.has(s.userId) && !s.user.disabledAt).map((s) => ({ userId: s.userId, name: s.user.fullName, email: s.user.email, duty: s.duty, title: s.title })) : [],
      /** Areas where someone prepares but nobody else checks: entries there cannot be sent for checking. */
      gaps: gaps.map((a) => ({ area: a, label: AREA_LABEL[a] })),
    };
  }

  /** Adds a member of the practice to this case's team (seat defaults until rights are set). */
  @Post('cases/:caseId/team')
  async add(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireAppointed(actor);
    const b = parse(AddMember, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { ownerOrgId: true } });
      const s = await tx.orgMember.findUnique({ where: { orgId_userId: { orgId: c.ownerOrgId, userId: b.userId } }, include: { user: { select: { fullName: true } } } });
      if (!s) throw new NotFoundException({ code: 'NOT_IN_PRACTICE', message: 'This person is not on the staff of the practice that runs the case. Invite them from the People tab instead.' });
      const existing = await tx.caseAssignment.findFirst({ where: { caseId: actor.caseId, userId: b.userId, capacity: 'COORDINATOR', state: 'ACTIVE' } });
      if (existing) throw new ConflictException({ code: 'ALREADY_ON_TEAM', message: `${s.user.fullName} is already on this case's team.` });
      const a = await tx.caseAssignment.create({ data: {
        caseId: actor.caseId, userId: b.userId, capacity: 'COORDINATOR', authorityNote: b.note || 'Assigned to the case team by the appointed professional',
        state: 'ACTIVE', proposedById: actor.userId, approvedById: actor.userId, approvedAt: new Date(),
      } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'TEAM_MEMBER_ADDED', entityType: 'CaseAssignment', entityId: a.id, details: { userId: b.userId, duty: s.duty }, correlationId: actor.requestId });
      return { assignmentId: a.id };
    });
  }

  /** Sets what a team member prepares and checks on this case. Rights never go beyond the practice seat. */
  @Put('cases/:caseId/team/:assignmentId/rights')
  async setRights(@CurrentActor() actor: CaseActor, @Param('assignmentId', ParseUUIDPipe) assignmentId: string, @Body() body: unknown) {
    requireAppointed(actor);
    const r = parse(SetRights, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const a = await tx.caseAssignment.findFirst({ where: { id: assignmentId, caseId: actor.caseId, state: 'ACTIVE' } });
      if (!a) throw new NotFoundException({ code: 'NOT_ON_TEAM', message: 'This person is not on the case team.' });
      if (a.capacity !== 'COORDINATOR') throw new ConflictException({ code: 'NOT_TEAM_MEMBER', message: "The appointed professional's rights are fixed: approve, and check only in a one-person setting." });
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { ownerOrgId: true } });
      const s = await tx.orgMember.findUnique({ where: { orgId_userId: { orgId: c.ownerOrgId, userId: a.userId } } });
      refuseIf(rightsProblems(r, (s?.duty ?? null) as Duty | null));
      const before = readRights(a.rights);
      await tx.caseAssignment.update({ where: { id: a.id }, data: { rights: r as unknown as Prisma.InputJsonValue } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'TEAM_RIGHTS_SET', entityType: 'CaseAssignment', entityId: a.id, details: JSON.parse(JSON.stringify({ userId: a.userId, before, after: r })), correlationId: actor.requestId });
      return { ok: true };
    });
  }

  /** Removes a team member from the case (their past entries stay, with their name). */
  @Post('cases/:caseId/team/:assignmentId/remove')
  async remove(@CurrentActor() actor: CaseActor, @Param('assignmentId', ParseUUIDPipe) assignmentId: string) {
    requireAppointed(actor);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.caseAssignment.updateMany({ where: { id: assignmentId, caseId: actor.caseId, state: 'ACTIVE', capacity: 'COORDINATOR' }, data: { state: 'ENDED', effectiveTo: new Date(), endedReason: 'Removed from the case team' } });
      if (r.count !== 1) throw new NotFoundException({ code: 'NOT_ON_TEAM', message: 'This person is not on the case team.' });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'TEAM_MEMBER_REMOVED', entityType: 'CaseAssignment', entityId: assignmentId, details: {}, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  /** One-person setting: lets the appointed professional also check on this case. Off by default; audited with a reason. */
  @Post('cases/:caseId/team/one-person')
  async onePerson(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireAppointed(actor);
    const b = parse(OnePerson, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.insolvencyCase.update({ where: { id: actor.caseId }, data: { rpMayCheck: b.rpMayCheck } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: b.rpMayCheck ? 'ONE_PERSON_ON' : 'ONE_PERSON_OFF', entityType: 'InsolvencyCase', entityId: actor.caseId, details: { reason: b.reason }, correlationId: actor.requestId });
      return { rpMayCheck: b.rpMayCheck };
    });
  }

  // ---- Practice staff seats (the practice's administrator) ----

  @Get('orgs/mine/staff')
  async staff(@CurrentUser() user: AppUser) {
    const mine = await this.prisma.orgMember.findMany({ where: { userId: user.id, org: { kind: 'IP_PRACTICE' } }, include: { org: true } });
    const out: { orgId: string; name: string; iAmAdmin: boolean; members: unknown[] }[] = [];
    for (const m of mine) {
      const members = await this.prisma.orgMember.findMany({ where: { orgId: m.orgId }, include: { user: { select: { fullName: true, email: true, ibbiRegNo: true, disabledAt: true } } } });
      out.push({
        orgId: m.orgId, name: m.org.name, iAmAdmin: m.isAdmin,
        members: members.map((x) => ({ userId: x.userId, name: x.user.fullName, email: m.isAdmin ? x.user.email : null, ibbiRegNo: x.user.ibbiRegNo, isAdmin: x.isAdmin, duty: x.duty, title: x.title, disabled: Boolean(x.user.disabledAt) })),
      });
    }
    return out;
  }

  @Put('orgs/:orgId/staff/:userId')
  async setSeat(@CurrentUser() user: AppUser, @Param('orgId', ParseUUIDPipe) orgId: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const b = parse(Seat, body);
    const me = await this.prisma.orgMember.findUnique({ where: { orgId_userId: { orgId, userId: user.id } } });
    if (!me?.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the practice's administrator sets staff seats." });
    if (userId === user.id && b.isAdmin === false) throw new ConflictException({ code: 'LAST_ADMIN', message: 'You cannot remove your own administrator role here.' });
    const r = await this.prisma.orgMember.updateMany({ where: { orgId, userId }, data: { duty: b.duty, ...(b.title !== undefined ? { title: b.title } : {}), ...(b.isAdmin !== undefined ? { isAdmin: b.isAdmin } : {}) } });
    if (r.count !== 1) throw new NotFoundException({ code: 'NOT_IN_PRACTICE', message: 'This person is not on the staff of the practice.' });
    return { ok: true };
  }
}

@Module({ controllers: [TeamController] })
export class TeamModule {}
