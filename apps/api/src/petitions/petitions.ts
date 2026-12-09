import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AppUser, Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CurrentUser } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { ISSUE_KEYS, ISSUES } from '../caselaw/issues';
import { relevantOrders } from '../caselaw/library';
import { parse, refuseIf } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { admissionMeans, checklistFor, cpKey, Facts, petitionProblems, Role, ROLE_LABEL, ROLES, roleFits, SECTION_LABEL, SECTIONS, sideOf, signals } from './petition-rules';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date.');
const Uuid = z.string().uuid();
const Create = z.object({
  orgId: Uuid.optional(),
  bench: z.string().trim().min(1).max(80),
  cpNumber: z.string().trim().min(1).max(80),
  section: z.enum(SECTIONS),
  applicantName: z.string().trim().max(200),
  debtorName: z.string().trim().max(200),
  debtorCin: z.string().trim().max(30).nullable().optional(),
  filedOn: Day.nullable().optional(),
  role: z.enum(ROLES),
  clientName: z.string().trim().max(200).nullable().optional(),
}).strict();
const FactsBody = z.object({
  defaultDate: Day.nullable().optional(), demandNoticeServedOn: Day.nullable().optional(), disputeNoticeOn: Day.nullable().optional(),
  amountInDefault: z.string().trim().max(30).nullable().optional(),
}).strict();
const Tick = z.object({ key: z.string().min(1).max(40), done: z.boolean(), note: z.string().trim().max(1000).nullable().optional() }).strict();
const Issues = z.object({ issues: z.array(z.enum(ISSUE_KEYS as [string, ...string[]])).max(20) }).strict();
const Item = z.object({ kind: z.enum(['NOTE', 'TASK', 'DEADLINE']), title: z.string().trim().min(1).max(200), body: z.string().trim().max(5000).nullable().optional(), dueOn: Day.nullable().optional() }).strict();
const ItemEdit = z.object({ title: z.string().trim().min(1).max(200).optional(), body: z.string().trim().max(5000).nullable().optional(), dueOn: Day.nullable().optional(), done: z.boolean().optional() }).strict();
const Event = z.object({
  kind: z.enum(['FILED', 'HEARING', 'ORDER', 'NOTE']), eventOn: Day, title: z.string().trim().min(2).max(300), details: z.string().trim().max(3000).nullable().optional(),
  setsStatus: z.enum(['FILED', 'NOTICE_ISSUED', 'RESERVED', 'ADMITTED', 'DISMISSED', 'WITHDRAWN', 'SETTLED']).nullable().optional(),
  nextHearing: Day.nullable().optional(), sourceUrl: z.string().url().max(500).nullable().optional(),
}).strict();
const LinkCase = z.object({ caseId: Uuid }).strict();
const AddAdvocate = z.object({ email: z.string().trim().toLowerCase().email().max(200), name: z.string().trim().min(2).max(200).optional() }).strict();
const NewClient = z.object({ name: z.string().trim().min(2).max(200) }).strict();
const EditClient = z.object({ advocateUserIds: z.array(Uuid).max(20).optional(), ended: z.boolean().optional() }).strict();

const date = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const today = () => new Date().toISOString().slice(0, 10);
const asDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
const ORG_KIND_FOR: Partial<Record<Role, string[]>> = { PROPOSED_IRP: ['IP_PRACTICE'], COUNSEL_APPLICANT: ['LAW_FIRM'], COUNSEL_DEBTOR: ['LAW_FIRM'] };

/**
 * Pre-admission: petitions before the Adjudicating Authority, followed separately by each side.
 * Every read of a subscriber's matter runs in a transaction scoped to the caller's organisations
 * (row-level security), so the corporate debtor's file and the applicant's file on the same
 * petition never meet. The petition and its timeline of hearings and orders are the public record
 * and are shown to every subscriber; who else follows a petition is never shown.
 */
@Controller('petitions')
@UseGuards(AuthGuard)
export class PetitionsController {
  constructor(private readonly prisma: PrismaService) {}

  private async orgs(user: AppUser) {
    const m = await this.prisma.orgMember.findMany({ where: { userId: user.id }, include: { org: true } });
    return m;
  }

  /** The matter, if it belongs to one of the caller's organisations (row security does the check). */
  private async matter(tx: Tx, id: string) {
    const m = await tx.matter.findUnique({ where: { id }, include: { petition: true } });
    if (!m) throw new NotFoundException({ code: 'NO_MATTER', message: 'No such matter in your organisation.' });
    return m;
  }

  private scoped<T>(user: AppUser, fn: (tx: Tx, orgIds: string[]) => Promise<T>) {
    return this.orgs(user).then((m) => this.prisma.withOrgs(m.map((x) => x.orgId), (tx) => fn(tx, m.map((x) => x.orgId))));
  }

  @Get()
  async mine(@CurrentUser() user: AppUser) {
    const memberships = await this.orgs(user);
    return this.prisma.withOrgs(memberships.map((x) => x.orgId), async (tx) => {
      const matters = await tx.matter.findMany({ where: { closed: false }, include: { petition: { include: { events: { orderBy: { eventOn: 'desc' }, take: 20 } } }, items: { where: { done: false } } }, orderBy: { updatedAt: 'desc' } });
      const mine = new Set(memberships.map((x) => x.orgId));
      const owners = await tx.organisation.findMany({ where: { id: { in: [...new Set(matters.map((m) => m.orgId))] } }, select: { id: true, name: true } });
      const ownerName = (id: string) => owners.find((o) => o.id === id)?.name ?? null;
      const t = today();
      return {
        canFollow: memberships.length > 0,
        orgs: memberships.map((x) => ({ id: x.orgId, name: x.org.name, kind: x.org.kind })),
        matters: matters.map((m) => {
          const ev = m.petition.events;
          const next = ev.map((e) => date(e.nextHearing)).filter((x): x is string => Boolean(x) && x! >= t).sort()[0] ?? null;
          const lastOrder = ev.find((e) => e.kind === 'ORDER');
          const sig = signals(m.petition.section, { ...(m.facts as unknown as Facts), filedOn: date(m.petition.filedOn) }, t);
          // A file shared with the caller's law firm (an advocate's seat) is shown as counsel's brief for that client.
          const viaSeat = !mine.has(m.orgId);
          const ownRole = m.role as Role;
          const role: Role = viaSeat ? (sideOf(ownRole) === 'APPLICANT' ? 'COUNSEL_APPLICANT' : 'COUNSEL_DEBTOR') : ownRole;
          return {
            id: m.id, role, roleLabel: viaSeat ? `${ROLE_LABEL[role]} (in the client's file)` : ROLE_LABEL[role], side: sideOf(role), viaSeat,
            clientName: viaSeat ? ownerName(m.orgId) : m.clientName, org: viaSeat ? ownerName(m.orgId) : memberships.find((x) => x.orgId === m.orgId)?.org.name ?? null,
            petition: { id: m.petition.id, bench: m.petition.bench, cpNumber: m.petition.cpNumber, section: m.petition.section, applicantName: m.petition.applicantName, debtorName: m.petition.debtorName, status: m.petition.status, admittedOn: date(m.petition.admittedOn), caseId: m.petition.caseId },
            nextHearing: next, lastOrder: lastOrder ? { on: date(lastOrder.eventOn), title: lastOrder.title } : null,
            openTasks: m.items.filter((i) => i.kind !== 'NOTE').length,
            dueSoon: m.items.filter((i) => i.dueOn && date(i.dueOn)! <= new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)).map((i) => ({ title: i.title, dueOn: date(i.dueOn) })),
            flags: sig.filter((s) => s.state === 'BAR' || s.state === 'WARN').map((s) => ({ label: s.label, state: s.state })),
          };
        }),
      };
    });
  }

  /** Follow a petition: finds it by bench and number (or records it) and opens this organisation's private matter. */
  @Post()
  async follow(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const b = parse(Create, body);
    refuseIf(petitionProblems({ ...b, filedOn: b.filedOn ?? null }));
    if (!roleFits(b.section, b.role)) refuseIf([`A ${ROLE_LABEL[b.role].toLowerCase()} does not fit a section ${b.section} petition.`]);
    const memberships = await this.orgs(user);
    const mem = b.orgId ? memberships.find((x) => x.orgId === b.orgId) : memberships[0];
    if (!mem) throw new ForbiddenException({ code: 'NO_ORG', message: 'Join or create an organisation before following a petition.' });
    const kinds = ORG_KIND_FOR[b.role];
    if (kinds && !kinds.includes(mem.org.kind)) refuseIf([`${ROLE_LABEL[b.role]} is followed from ${kinds.includes('IP_PRACTICE') ? 'an insolvency practice' : 'a law firm'}.`]);
    const key = cpKey(b.cpNumber);
    return this.prisma.withOrgs([mem.orgId], async (tx) => {
      let petition = await tx.petition.findUnique({ where: { bench_cpKey: { bench: b.bench, cpKey: key } } });
      if (petition && petition.section !== b.section) refuseIf([`${petition.cpNumber} is already recorded as a section ${petition.section} petition.`]);
      if (!petition) {
        petition = await tx.petition.create({ data: { bench: b.bench, cpNumber: b.cpNumber, cpKey: key, section: b.section, applicantName: b.applicantName, debtorName: b.debtorName, debtorCin: b.debtorCin ?? null, filedOn: asDate(b.filedOn), createdById: user.id } });
        if (b.filedOn) await tx.petitionEvent.create({ data: { petitionId: petition.id, kind: 'FILED', eventOn: asDate(b.filedOn)!, title: `Filed under section ${b.section}`, recordedByOrgId: mem.orgId, recordedById: user.id } });
      }
      // One organisation cannot act on both sides of a petition, and the proposed IRP acts for nobody.
      const mine = await tx.matter.findMany({ where: { petitionId: petition.id, orgId: mem.orgId } });
      const side = sideOf(b.role);
      // A law firm keeps one file per client (several clients on the same side are allowed).
      let firmClientId: string | null = null;
      if (b.role === 'COUNSEL_APPLICANT' || b.role === 'COUNSEL_DEBTOR') {
        if (!b.clientName) refuseIf(['Name the client you act for.']);
        const fc = await tx.firmClient.upsert({ where: { orgId_name: { orgId: mem.orgId, name: b.clientName! } }, update: {}, create: { orgId: mem.orgId, name: b.clientName!, advocateUserIds: [user.id], createdById: user.id } });
        firmClientId = fc.id;
        if (mine.some((m) => m.role === b.role && m.firmClientId === fc.id)) throw new ConflictException({ code: 'ALREADY_FOLLOWING', message: 'Your firm already follows this petition for that client.' });
      } else if (mine.some((m) => m.role === b.role)) throw new ConflictException({ code: 'ALREADY_FOLLOWING', message: 'Your organisation already follows this petition in that role.' });
      if (mine.some((m) => sideOf(m.role as Role) !== side && sideOf(m.role as Role) !== 'OBSERVER' && side !== 'OBSERVER')) throw new ConflictException({ code: 'CONFLICT_OF_INTEREST', message: 'Your organisation already acts for the other side of this petition.' });
      if (b.role === 'PROPOSED_IRP' && mine.length) throw new ConflictException({ code: 'IRP_INDEPENDENCE', message: 'A proposed IRP cannot also act for a party to the petition.' });
      if (mine.some((m) => m.role === 'PROPOSED_IRP')) throw new ConflictException({ code: 'IRP_INDEPENDENCE', message: 'Your practice is the proposed IRP on this petition and cannot act for a party.' });
      const m = await tx.matter.create({ data: { petitionId: petition.id, orgId: mem.orgId, role: b.role, clientName: b.clientName ?? null, firmClientId, createdById: user.id } });
      await writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'PETITION_FOLLOWED', entityType: 'Matter', entityId: m.id, details: { petitionId: petition.id, role: b.role, orgId: mem.orgId } });
      return { matterId: m.id, petitionId: petition.id };
    });
  }

  @Get('matters/:id')
  async detail(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string) {
    const memberships = await this.orgs(user);
    const out = await this.prisma.withOrgs(memberships.map((x) => x.orgId), async (tx) => {
      const m = await this.matter(tx, id);
      const events = await tx.petitionEvent.findMany({ where: { petitionId: m.petitionId }, orderBy: [{ eventOn: 'desc' }, { createdAt: 'desc' }] });
      const items = await tx.matterItem.findMany({ where: { matterId: id }, orderBy: [{ done: 'asc' }, { dueOn: 'asc' }, { createdAt: 'desc' }] });
      const seats = await tx.matterSeat.findMany({ where: { matterId: id, removedAt: null }, orderBy: { addedAt: 'asc' } });
      const recorders = await tx.appUser.findMany({ where: { id: { in: [...new Set(events.map((e) => e.recordedById).concat(items.map((i) => i.createdById)).concat(seats.map((x) => x.userId)))] } }, select: { id: true, fullName: true, email: true } });
      const name = (uid: string) => recorders.find((r) => r.id === uid)?.fullName ?? 'someone';
      const owner = await tx.organisation.findUnique({ where: { id: m.orgId }, select: { name: true } });
      const firms = await tx.organisation.findMany({ where: { id: { in: seats.map((x) => x.orgId) } }, select: { id: true, name: true } });
      return { m, events, items, name, seats: seats.map((x) => ({ id: x.id, advocate: name(x.userId), email: recorders.find((r) => r.id === x.userId)?.email ?? null, firm: firms.find((f) => f.id === x.orgId)?.name ?? null, addedAt: x.addedAt, billable: x.billable })), ownerName: owner?.name ?? null };
    });
    const { m, events, items, name, seats, ownerName } = out;
    const viaSeat = !memberships.some((x) => x.orgId === m.orgId);
    const role = m.role as Role;
    const facts = m.facts as unknown as Facts;
    const ticks = m.checklist as unknown as Record<string, { done: boolean; note?: string | null; at?: string }>;
    const t = today();
    const next = events.map((e) => date(e.nextHearing)).filter((x): x is string => Boolean(x) && x! >= t).sort()[0] ?? null;
    return {
      id: m.id, role, roleLabel: viaSeat ? `Advocate in the file of ${ownerName} (${ROLE_LABEL[role]})` : ROLE_LABEL[role], side: sideOf(role), clientName: m.clientName, org: viaSeat ? ownerName : memberships.find((x) => x.orgId === m.orgId)?.org.name ?? null, orgKind: memberships.find((x) => x.orgId === m.orgId)?.org.kind ?? null,
      viaSeat, seats: viaSeat ? [] : seats, canAddAdvocate: !viaSeat,
      petition: { id: m.petition.id, bench: m.petition.bench, cpNumber: m.petition.cpNumber, section: m.petition.section, sectionLabel: SECTION_LABEL[m.petition.section] ?? m.petition.section, applicantName: m.petition.applicantName, debtorName: m.petition.debtorName, debtorCin: m.petition.debtorCin, filedOn: date(m.petition.filedOn), status: m.petition.status, admittedOn: date(m.petition.admittedOn), caseId: m.petition.caseId },
      nextHearing: next,
      // Who recorded an entry is shown only for the subscriber's own entries: the other side's identity stays private.
      events: events.map((e) => ({ id: e.id, kind: e.kind, on: date(e.eventOn), title: e.title, details: e.details, setsStatus: e.setsStatus, nextHearing: date(e.nextHearing), sourceUrl: e.sourceUrl, recordedBy: e.recordedByOrgId === m.orgId ? name(e.recordedById) : 'another subscriber' })),
      facts,
      signals: signals(m.petition.section, { ...facts, filedOn: date(m.petition.filedOn) }, t),
      checklist: checklistFor(m.petition.section, role).map((c) => ({ ...c, done: Boolean(ticks[c.key]?.done), note: ticks[c.key]?.note ?? null, at: ticks[c.key]?.at ?? null })),
      items: items.map((i) => ({ id: i.id, kind: i.kind, title: i.title, body: i.body, dueOn: date(i.dueOn), done: i.done, by: name(i.createdById) })),
      issues: m.issues,
      allIssues: ISSUES.filter((i) => i.stage === 'ADMISSION' || i.stage === 'GENERAL' || i.stage === 'PERSONAL').map((i) => ({ key: i.key, label: i.label, stage: i.stage })),
      caseLaw: await relevantOrders(this.prisma, m.issues),
      admissionMeans: admissionMeans(role),
      note: 'Your notes, checklist, facts and points of law are seen only by your organisation. Hearings and orders you add are shared with everyone following this petition.',
    };
  }

  @Post('matters/:id/facts')
  async facts(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(FactsBody, body);
    return this.scoped(user, async (tx) => {
      const m = await this.matter(tx, id);
      const facts = { ...(m.facts as unknown as object), ...b };
      await tx.matter.update({ where: { id }, data: { facts: facts as Prisma.InputJsonValue } });
      return { ok: true, facts };
    });
  }

  @Post('matters/:id/checklist')
  async tick(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Tick, body);
    return this.scoped(user, async (tx) => {
      const m = await this.matter(tx, id);
      if (!checklistFor(m.petition.section, m.role as Role).some((c) => c.key === b.key)) refuseIf(['No such checklist item for this matter.']);
      const ticks = { ...(m.checklist as unknown as object), [b.key]: { done: b.done, note: b.note ?? null, by: user.id, at: new Date().toISOString() } };
      await tx.matter.update({ where: { id }, data: { checklist: ticks as Prisma.InputJsonValue } });
      return { ok: true };
    });
  }

  @Post('matters/:id/issues')
  async issues(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Issues, body);
    return this.scoped(user, async (tx) => {
      await this.matter(tx, id);
      await tx.matter.update({ where: { id }, data: { issues: b.issues } });
      return { ok: true, issues: b.issues };
    });
  }

  @Post('matters/:id/items')
  async addItem(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Item, body);
    if (b.kind === 'DEADLINE' && !b.dueOn) refuseIf(['A deadline needs its date.']);
    return this.scoped(user, async (tx) => {
      const m = await this.matter(tx, id);
      const i = await tx.matterItem.create({ data: { matterId: id, orgId: m.orgId, kind: b.kind, title: b.title, body: b.body ?? null, dueOn: asDate(b.dueOn), createdById: user.id } });
      return { id: i.id };
    });
  }

  @Post('matters/:id/items/:itemId')
  async editItem(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown) {
    const b = parse(ItemEdit, body);
    return this.scoped(user, async (tx) => {
      await this.matter(tx, id);
      const r = await tx.matterItem.updateMany({ where: { id: itemId, matterId: id }, data: { title: b.title, body: b.body === undefined ? undefined : b.body, dueOn: b.dueOn === undefined ? undefined : asDate(b.dueOn), done: b.done } });
      if (r.count !== 1) throw new NotFoundException('No such item.');
      return { ok: true };
    });
  }

  /** Adds an entry to the petition's public timeline (a hearing, an order). Shared with every subscriber; cannot be changed afterwards. */
  @Post('matters/:id/events')
  async addEvent(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Event, body);
    if (b.setsStatus && b.kind !== 'ORDER' && !(b.kind === 'HEARING' && (b.setsStatus === 'NOTICE_ISSUED' || b.setsStatus === 'RESERVED'))) refuseIf(['Only an order changes the status of the petition (a hearing can record notice issued or orders reserved).']);
    if (b.eventOn > today()) refuseIf(['An entry is for something that has happened; put future dates in "next hearing".']);
    return this.scoped(user, async (tx) => {
      const m = await this.matter(tx, id);
      const e = await tx.petitionEvent.create({ data: { petitionId: m.petitionId, kind: b.kind, eventOn: asDate(b.eventOn)!, title: b.title, details: b.details ?? null, setsStatus: b.setsStatus ?? null, nextHearing: asDate(b.nextHearing), sourceUrl: b.sourceUrl ?? null, recordedByOrgId: m.orgId, recordedById: user.id } });
      if (b.setsStatus) await tx.petition.update({ where: { id: m.petitionId }, data: { status: b.setsStatus, ...(b.setsStatus === 'ADMITTED' ? { admittedOn: asDate(b.eventOn) } : {}) } });
      await writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'PETITION_EVENT_ADDED', entityType: 'PetitionEvent', entityId: e.id, details: { petitionId: m.petitionId, kind: b.kind, setsStatus: b.setsStatus ?? null } });
      return { id: e.id };
    });
  }

  /**
   * Adds an advocate to this subscriber's file (an extra, billable seat). The advocate's law firm sees
   * and works in the file, and the subscriber appears among the firm's clients. An advocate without a
   * law-firm subscription gets one of their own.
   */
  @Post('matters/:id/advocates')
  async addAdvocate(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(AddAdvocate, body);
    const memberships = await this.orgs(user);
    const ownOrgIds = memberships.map((x) => x.orgId);
    const m = await this.prisma.withOrgs(ownOrgIds, (tx) => this.matter(tx, id));
    if (!ownOrgIds.includes(m.orgId)) throw new ForbiddenException({ code: 'OWNER_ONLY', message: 'Only the subscriber whose file this is adds advocates to it.' });
    const owner = await this.prisma.organisation.findUniqueOrThrow({ where: { id: m.orgId } });
    // The advocate and their firm.
    let adv = await this.prisma.appUser.findUnique({ where: { email: b.email } });
    if (!adv) adv = await this.prisma.appUser.create({ data: { email: b.email, fullName: b.name ?? b.email } });
    let firm = (await this.prisma.orgMember.findMany({ where: { userId: adv.id }, include: { org: true } })).find((x) => x.org.kind === 'LAW_FIRM')?.org ?? null;
    if (!firm) {
      firm = await this.prisma.organisation.create({ data: { name: `${adv.fullName} (advocate)`, kind: 'LAW_FIRM' } });
      await this.prisma.orgMember.create({ data: { orgId: firm.id, userId: adv.id, isAdmin: true } });
    }
    if (firm.id === m.orgId) refuseIf(['That advocate is already part of your organisation.']);
    const seat = await this.prisma.withOrgs([m.orgId], async (tx) => {
      const existing = await tx.matterSeat.findFirst({ where: { matterId: id, orgId: firm!.id, removedAt: null } });
      if (existing) throw new ConflictException({ code: 'ALREADY_ADDED', message: `${firm!.name} is already in this file.` });
      const s2 = await tx.matterSeat.create({ data: { matterId: id, ownerOrgId: m.orgId, orgId: firm!.id, userId: adv!.id, addedById: user.id } });
      await writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'MATTER_ADVOCATE_ADDED', entityType: 'MatterSeat', entityId: s2.id, details: { matterId: id, firmOrgId: firm!.id, advocate: b.email, billable: true } });
      return s2;
    });
    // The subscriber becomes (or already is) a client of the firm, with this advocate acting.
    await this.prisma.withOrgs([firm.id], async (tx) => {
      const fc = await tx.firmClient.findUnique({ where: { orgId_name: { orgId: firm!.id, name: owner.name } } });
      if (fc) { if (!fc.advocateUserIds.includes(adv!.id)) await tx.firmClient.update({ where: { id: fc.id }, data: { advocateUserIds: [...fc.advocateUserIds, adv!.id], clientOrgId: owner.id, endedOn: null } }); }
      else await tx.firmClient.create({ data: { orgId: firm!.id, name: owner.name, clientOrgId: owner.id, advocateUserIds: [adv!.id], createdById: user.id } });
    });
    return { seatId: seat.id, firm: firm.name, billable: true, note: 'An advocate added to your file is an additional seat on your subscription.' };
  }

  @Post('matters/:id/advocates/:seatId/remove')
  async removeAdvocate(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Param('seatId', ParseUUIDPipe) seatId: string) {
    const ownOrgIds = (await this.orgs(user)).map((x) => x.orgId);
    return this.prisma.withOrgs(ownOrgIds, async (tx) => {
      const m = await this.matter(tx, id);
      if (!ownOrgIds.includes(m.orgId)) throw new ForbiddenException({ code: 'OWNER_ONLY', message: 'Only the subscriber whose file this is removes advocates.' });
      const r = await tx.matterSeat.updateMany({ where: { id: seatId, matterId: id, removedAt: null }, data: { removedAt: new Date(), removedById: user.id } });
      if (r.count !== 1) throw new NotFoundException('No such advocate on this file.');
      await writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'MATTER_ADVOCATE_REMOVED', entityType: 'MatterSeat', entityId: seatId, details: { matterId: id } });
      return { ok: true };
    });
  }

  /** After admission the proposed IRP's practice opens the CIRP case; this links it to the petition. */
  @Post('matters/:id/link-case')
  async linkCase(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(LinkCase, body);
    return this.scoped(user, async (tx) => {
      const m = await this.matter(tx, id);
      if (m.role !== 'PROPOSED_IRP') throw new ForbiddenException({ code: 'IRP_ONLY', message: 'Only the proposed IRP links the CIRP case.' });
      if (m.petition.status !== 'ADMITTED') refuseIf(['The petition has not been recorded as admitted.']);
      await tx.petition.update({ where: { id: m.petitionId }, data: { caseId: b.caseId } });
      await writeAudit(tx, { caseId: null, actorId: user.id, capacity: 'PRACTICE', action: 'PETITION_CASE_LINKED', entityType: 'Petition', entityId: m.petitionId, details: { caseId: b.caseId } });
      return { ok: true };
    });
  }
}

/**
 * A law firm's clients (as a professional firm's client list in AGCSCM): the firm's advocates, which
 * of them act for each client, and the petition files for each — the firm's own files and the
 * clients' files it has been added to.
 */
@Controller('firm')
@UseGuards(AuthGuard)
export class FirmController {
  constructor(private readonly prisma: PrismaService) {}

  private async firm(user: AppUser) {
    const m = (await this.prisma.orgMember.findMany({ where: { userId: user.id }, include: { org: true } })).find((x) => x.org.kind === 'LAW_FIRM');
    if (!m) throw new ForbiddenException({ code: 'LAW_FIRM_ONLY', message: 'This page is for a law firm.' });
    return m;
  }

  @Get('clients')
  async clients(@CurrentUser() user: AppUser) {
    const m = await this.firm(user);
    const staff = await this.prisma.orgMember.findMany({ where: { orgId: m.orgId }, include: { user: { select: { id: true, fullName: true, email: true } } } });
    return this.prisma.withOrgs([m.orgId], async (tx) => {
      const clients = await tx.firmClient.findMany({ where: { orgId: m.orgId }, orderBy: [{ endedOn: 'asc' }, { name: 'asc' }] });
      const own = await tx.matter.findMany({ where: { orgId: m.orgId }, include: { petition: true } });
      const seats = await tx.matterSeat.findMany({ where: { orgId: m.orgId, removedAt: null }, include: { matter: { include: { petition: true } } } });
      const file = (x: { id: string; petition: { cpNumber: string; bench: string; applicantName: string; debtorName: string; status: string } }, kind: string) => ({ matterId: x.id, kind, cpNumber: x.petition.cpNumber, bench: x.petition.bench, parties: `${x.petition.applicantName} v. ${x.petition.debtorName}`, status: x.petition.status });
      return {
        firm: m.org.name, isAdmin: m.isAdmin,
        advocates: staff.map((x) => ({ userId: x.userId, name: x.user.fullName, email: x.user.email, isAdmin: x.isAdmin, title: x.title })),
        clients: clients.map((c) => ({
          id: c.id, name: c.name, subscriber: Boolean(c.clientOrgId), since: c.startedOn.toISOString().slice(0, 10), ended: Boolean(c.endedOn),
          advocates: c.advocateUserIds.map((uid) => staff.find((x) => x.userId === uid)?.user.fullName ?? 'former member'), advocateUserIds: c.advocateUserIds,
          files: [...own.filter((x) => x.firmClientId === c.id).map((x) => file(x, 'Firm file')), ...seats.filter((x) => c.clientOrgId && x.ownerOrgId === c.clientOrgId).map((x) => file(x.matter, "Client's file"))],
        })),
        note: "Each client's files are seen by the firm's advocates; the firm's administrator chooses who acts for which client.",
      };
    });
  }

  @Post('clients')
  async addClient(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const m = await this.firm(user);
    const b = parse(NewClient, body);
    return this.prisma.withOrgs([m.orgId], async (tx) => {
      const c = await tx.firmClient.upsert({ where: { orgId_name: { orgId: m.orgId, name: b.name } }, update: { endedOn: null }, create: { orgId: m.orgId, name: b.name, advocateUserIds: [user.id], createdById: user.id } });
      return { id: c.id };
    });
  }

  @Post('clients/:id')
  async editClient(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const m = await this.firm(user);
    if (!m.isAdmin) throw new ForbiddenException({ code: 'ORG_ADMIN_ONLY', message: "Only the firm's administrator assigns advocates." });
    const b = parse(EditClient, body);
    if (b.advocateUserIds) {
      const members = await this.prisma.orgMember.findMany({ where: { orgId: m.orgId, userId: { in: b.advocateUserIds } } });
      if (members.length !== b.advocateUserIds.length) refuseIf(['Choose advocates who are members of the firm.']);
    }
    return this.prisma.withOrgs([m.orgId], async (tx) => {
      const r = await tx.firmClient.updateMany({ where: { id, orgId: m.orgId }, data: { ...(b.advocateUserIds ? { advocateUserIds: b.advocateUserIds } : {}), ...(b.ended === undefined ? {} : { endedOn: b.ended ? new Date() : null }) } });
      if (r.count !== 1) throw new NotFoundException('No such client.');
      return { ok: true };
    });
  }
}

@Module({ controllers: [PetitionsController, FirmController] })
export class PetitionsModule {}
