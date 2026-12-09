import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AppUser } from '@prisma/client';
import { CAPACITY_LABEL, Capacity, canSee, inForce, TEAM } from '../access/capacities';
import { joinAction, STATE_LABEL } from '../calendar/calendar-rules';
import { processDay } from '../cases/case-rules';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser } from './actor';
import { AuthGuard } from './auth.guard';

/**
 * Who is signed in, and their portfolio (SC-01): the cases they are assigned to, with their
 * capacities and next event, and "Upcoming" across those cases. Only assigned cases appear.
 */
@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  private async activeAssignments(userId: string) {
    const now = new Date();
    const rows = await this.prisma.caseAssignment.findMany({
      where: { userId, state: 'ACTIVE' },
      select: { id: true, caseId: true, capacity: true, representedPartyId: true, state: true, effectiveFrom: true, effectiveTo: true },
    });
    return rows.filter((a) => inForce(a, now));
  }

  @Get()
  async me(@CurrentUser() user: AppUser) {
    const orgs = await this.prisma.orgMember.findMany({ where: { userId: user.id }, include: { org: true }, orderBy: { org: { name: 'asc' } } });
    return {
      id: user.id,
      email: user.email,
      name: user.fullName,
      ibbiRegNo: user.ibbiRegNo,
      platformRole: user.platformRole,
      organisations: orgs.map((m) => ({ id: m.org.id, name: m.org.name, kind: m.org.kind, isAdmin: m.isAdmin })),
    };
  }

  @Get('cases')
  async cases(@CurrentUser() user: AppUser) {
    const mine = await this.activeAssignments(user.id);
    const caseIds = [...new Set(mine.map((a) => a.caseId))];
    if (!caseIds.length) return [];
    const now = new Date();
    const [cases, events, parties, proposals] = await this.prisma.withCases(caseIds, (tx) => Promise.all([
      tx.insolvencyCase.findMany({ where: { id: { in: caseIds } }, include: { ownerOrg: { select: { name: true } } } }),
      tx.calendarEvent.findMany({ where: { caseId: { in: caseIds }, startsAt: { gte: now }, state: { notIn: ['CANCELLED', 'SUPERSEDED'] } }, orderBy: { startsAt: 'asc' } }),
      tx.party.findMany({ where: { caseId: { in: caseIds } }, select: { id: true, name: true } }),
      this.prisma.caseAssignment.groupBy({ by: ['caseId'], where: { caseId: { in: caseIds }, state: 'PROPOSED' }, _count: true }),
    ]));
    const partyName = new Map(parties.map((p) => [p.id, p.name]));
    const pending = new Map(proposals.map((p) => [p.caseId, p._count]));
    return cases
      .map((c) => {
        const caps = mine.filter((a) => a.caseId === c.id);
        const viewers = caps.map((a) => ({ capacity: a.capacity as Capacity, representedPartyId: a.representedPartyId }));
        const next = events.find((e) => e.caseId === c.id && viewers.some((v) => canSee(v, e)));
        const isTeam = viewers.some((v) => TEAM.includes(v.capacity));
        return {
          caseId: c.id,
          debtorName: c.debtorName,
          debtorCin: c.debtorCin,
          internalRef: c.internalRef,
          ownerOrg: c.ownerOrg.name,
          route: c.route,
          status: c.status,
          commencementDate: c.commencementDate,
          processDay: c.commencementDate ? processDay(c.commencementDate, now) : null,
          capacities: caps.map((a) => ({
            assignmentId: a.id,
            capacity: a.capacity,
            label: CAPACITY_LABEL[a.capacity as Capacity],
            party: a.representedPartyId ? partyName.get(a.representedPartyId) ?? null : null,
          })),
          nextEvent: next ? { id: next.id, type: next.type, title: next.title, startsAt: next.startsAt, state: next.state, stateLabel: STATE_LABEL[next.state] } : null,
          pendingApprovals: isTeam ? pending.get(c.id) ?? 0 : 0,
        };
      })
      .sort((a, b) => (a.nextEvent?.startsAt.getTime() ?? Infinity) - (b.nextEvent?.startsAt.getTime() ?? Infinity) || a.debtorName.localeCompare(b.debtorName));
  }

  @Get('upcoming')
  async upcoming(@CurrentUser() user: AppUser, @Query('caseId') caseFilter?: string, @Query('type') type?: string, @Query('days') days?: string) {
    const mine = await this.activeAssignments(user.id);
    let caseIds = [...new Set(mine.map((a) => a.caseId))];
    if (caseFilter) caseIds = caseIds.filter((id) => id === caseFilter);
    if (!caseIds.length) return [];
    const from = new Date();
    const to = new Date(from.getTime() + Math.min(Math.max(Number(days) || 30, 1), 365) * 86_400_000);
    const types = ['COC_MEETING', 'TRIBUNAL_HEARING', 'DEADLINE', 'OTHER'] as const;
    const typeFilter = types.find((t) => t === type);
    const [events, cases] = await this.prisma.withCases(caseIds, (tx) => Promise.all([
      tx.calendarEvent.findMany({
        where: { caseId: { in: caseIds }, startsAt: { gte: from, lte: to }, state: { notIn: ['SUPERSEDED'] }, ...(typeFilter ? { type: typeFilter } : {}) },
        orderBy: { startsAt: 'asc' },
      }),
      tx.insolvencyCase.findMany({ where: { id: { in: caseIds } }, select: { id: true, debtorName: true, internalRef: true } }),
    ]));
    const caseOf = new Map(cases.map((c) => [c.id, c]));
    return events
      .filter((e) => mine.some((a) => a.caseId === e.caseId && canSee({ capacity: a.capacity as Capacity, representedPartyId: a.representedPartyId }, e)))
      .map((e) => ({
        id: e.id,
        caseId: e.caseId,
        debtorName: caseOf.get(e.caseId)?.debtorName,
        internalRef: caseOf.get(e.caseId)?.internalRef,
        type: e.type,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        timezone: e.timezone,
        state: e.state,
        stateLabel: STATE_LABEL[e.state],
        join: joinAction(e),
      }));
  }
}
