import { Body, ConflictException, Controller, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { canSee, TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { canVerify, eventProblems, isLive, joinAction, STATE_LABEL, verifyProblems } from './calendar-rules';

const TYPES = ['COC_MEETING', 'TRIBUNAL_HEARING', 'DEADLINE', 'OTHER'] as const;
const AUDIENCES = ['TEAM', 'PARTICIPANTS', 'PARTY'] as const;
const Url = z.string().trim().url().max(1000);
const When = z.string().datetime({ offset: true, message: 'Enter the date and time with its time zone.' });

const NewEvent = z.object({
  type: z.enum(TYPES),
  title: z.string().trim().min(1).max(200),
  startsAt: When,
  endsAt: When.optional().nullable(),
  audience: z.enum(AUDIENCES),
  partyId: Uuid.optional().nullable(),
  proceedingId: Uuid.optional().nullable(),
  officialUrl: Url.optional().nullable(),
  providerUrl: Url.optional().nullable(),
  itemNo: z.string().trim().max(20).optional().nullable(),
  source: z.string().trim().max(300).optional().nullable(),
}).strict();

const Verify = z.object({
  to: z.enum(['VERIFIED', 'LINK_UNAVAILABLE', 'PHYSICAL_ONLY']),
  /** Where it was checked: cause list of <date>, notice dated …, tribunal website. */
  source: z.string().trim().min(3).max(300),
  officialUrl: Url.optional().nullable(),
}).strict();

const Reschedule = z.object({
  startsAt: When,
  endsAt: When.optional().nullable(),
  officialUrl: Url.optional().nullable(),
  providerUrl: Url.optional().nullable(),
  itemNo: z.string().trim().max(20).optional().nullable(),
  source: z.string().trim().min(3).max(300),
}).strict();

const Reason = z.object({ reason: z.string().trim().min(3).max(300) }).strict();

const toDate = (s: string | null | undefined) => (s ? new Date(s) : null);

/**
 * The case calendar (SC-04, TRB-01): CoC meetings, tribunal hearings and deadlines in one list,
 * with verification state. Rescheduling supersedes; nothing is overwritten.
 */
@Controller('cases/:caseId/calendar')
@UseGuards(AuthGuard)
export class CalendarController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentActor() actor: CaseActor, @Query('history') history?: string) {
    requireCap(actor, 'CASE_VIEW');
    const events = await this.prisma.withCase(actor.caseId, (tx) => tx.calendarEvent.findMany({
      where: { caseId: actor.caseId, ...(history === '1' ? {} : { state: { not: 'SUPERSEDED' } }) },
      include: { proceeding: { select: { forum: true, bench: true, docketRaw: true } } },
      orderBy: { startsAt: 'asc' },
    }));
    const team = TEAM.includes(actor.capacity);
    return events.filter((e) => canSee(actor, e)).map((e) => ({
      id: e.id, type: e.type, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, timezone: e.timezone,
      audience: e.audience, state: e.state, stateLabel: STATE_LABEL[e.state], itemNo: e.itemNo, proceeding: e.proceeding,
      officialUrl: e.officialUrl, source: team ? e.source : null, checkedAt: e.checkedAt, supersedesId: e.supersedesId,
      join: joinAction(e),
    }));
  }

  @Post()
  async create(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'CALENDAR_EDIT');
    const b = parse(NewEvent, body);
    const e = { type: b.type, title: b.title, startsAt: new Date(b.startsAt), endsAt: toDate(b.endsAt), officialUrl: b.officialUrl ?? null, providerUrl: b.providerUrl ?? null };
    refuseIf(eventProblems(e));
    if (b.audience === 'PARTY') refuseIf(b.partyId ? [] : ['Choose the party this event is for.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      if (b.proceedingId) await tx.proceeding.findFirstOrThrow({ where: { id: b.proceedingId, caseId: actor.caseId } });
      const ev = await tx.calendarEvent.create({
        data: {
          caseId: actor.caseId, proceedingId: b.proceedingId ?? null, ...e, audience: b.audience, partyId: b.partyId ?? null,
          state: 'PROPOSED', itemNo: b.itemNo ?? null, source: b.source ?? null, createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'EVENT_ADDED', entityType: 'CalendarEvent', entityId: ev.id, details: { type: ev.type, title: ev.title, startsAt: ev.startsAt.toISOString(), audience: ev.audience }, correlationId: actor.requestId });
      return ev;
    });
  }

  @Post(':id/verify')
  async verify(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'HEARING_VERIFY');
    const b = parse(Verify, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const ev = await tx.calendarEvent.findFirst({ where: { id, caseId: actor.caseId } });
      if (!ev) throw new NotFoundException('No such event on this case.');
      if (!canVerify(ev.state)) throw new ConflictException({ code: 'EVENT_NOT_LIVE', message: `This event is ${STATE_LABEL[ev.state].toLowerCase()}; it cannot be verified.` });
      const officialUrl = b.officialUrl !== undefined ? b.officialUrl : ev.officialUrl;
      refuseIf(eventProblems({ ...ev, officialUrl }));
      refuseIf(verifyProblems({ type: ev.type, officialUrl }, b.to));
      const updated = await tx.calendarEvent.update({ where: { id }, data: { state: b.to, officialUrl, source: b.source, checkedById: actor.userId, checkedAt: new Date() } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'EVENT_VERIFIED', entityType: 'CalendarEvent', entityId: id, details: { from: ev.state, to: b.to, source: b.source, officialUrl }, correlationId: actor.requestId });
      return updated;
    });
  }

  /** A new event replaces the old one, which is kept as "rescheduled". It must be verified again. */
  @Post(':id/reschedule')
  async reschedule(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CALENDAR_EDIT');
    const b = parse(Reschedule, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const old = await tx.calendarEvent.findFirst({ where: { id, caseId: actor.caseId } });
      if (!old) throw new NotFoundException('No such event on this case.');
      if (!isLive(old.state)) throw new ConflictException({ code: 'EVENT_NOT_LIVE', message: 'Only a current event can be rescheduled.' });
      const next = {
        type: old.type, title: old.title, startsAt: new Date(b.startsAt), endsAt: toDate(b.endsAt),
        officialUrl: b.officialUrl !== undefined ? b.officialUrl : old.officialUrl, providerUrl: b.providerUrl !== undefined ? b.providerUrl : old.providerUrl,
      };
      refuseIf(eventProblems(next));
      await tx.calendarEvent.update({ where: { id }, data: { state: 'SUPERSEDED' } });
      const ev = await tx.calendarEvent.create({
        data: {
          caseId: actor.caseId, proceedingId: old.proceedingId, ...next, timezone: old.timezone, audience: old.audience, partyId: old.partyId,
          state: 'PROPOSED', itemNo: b.itemNo !== undefined ? b.itemNo : old.itemNo, source: b.source, supersedesId: old.id, createdById: actor.userId,
        },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'EVENT_RESCHEDULED', entityType: 'CalendarEvent', entityId: ev.id, details: { supersedes: old.id, from: old.startsAt.toISOString(), to: ev.startsAt.toISOString(), source: b.source }, correlationId: actor.requestId });
      return ev;
    });
  }

  @Post(':id/cancel')
  async cancel(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CALENDAR_EDIT');
    const { reason } = parse(Reason, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.calendarEvent.updateMany({ where: { id, caseId: actor.caseId, state: { notIn: ['CANCELLED', 'SUPERSEDED'] } }, data: { state: 'CANCELLED' } });
      if (r.count !== 1) throw new NotFoundException('No current event with that id on this case.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'EVENT_CANCELLED', entityType: 'CalendarEvent', entityId: id, details: { reason }, correlationId: actor.requestId });
      return { state: 'CANCELLED' };
    });
  }
}

@Module({ controllers: [CalendarController] })
export class CalendarModule {}
