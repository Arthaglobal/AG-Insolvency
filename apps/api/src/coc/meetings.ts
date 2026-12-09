import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, ParseUUIDPipe, Patch, Post, PreconditionFailedException, Query, UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { APPOINTED, TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { canonicalJson } from '../audit/chain';
import { assertAreaHasChecker, CaseActor, CurrentActor, requireApproval, requireCap, requireCheck } from '../auth/actor';
import { caseTeam } from '../access/team';
import { Inject } from '@nestjs/common';
import { letter } from '../mail/mail.module';
import { MAILER, Mailer } from '../mail/mailer';
import { AuthGuard } from '../auth/auth.guard';
import { isHttpsUrl } from '../calendar/calendar-rules';
import { versionMatches } from '../cases/case-rules';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { canMove, noticeCheck, overlappingIntervals, quorumAt } from './meeting-rules';
import { cocTemplate, COC_TEMPLATES } from './resolution-bank';
import { packById, packFor, toEntitlements } from './packs';
import { CocRulePack } from './rulepack';

const When = z.string().datetime({ offset: true, message: 'Enter the date and time with its time zone.' });
const NewMeeting = z.object({
  title: z.string().trim().min(3).max(200),
  scheduledAt: When,
  mode: z.enum(['IN_PERSON', 'VIDEO', 'HYBRID']),
  venue: z.string().trim().max(300).optional().nullable(),
  providerUrl: z.string().trim().url().max(1000).optional().nullable(),
}).strict();
const EditMeeting = NewMeeting.partial().extend({ shortNoticeApproval: z.string().trim().min(5).max(500).nullable().optional() }).strict();
const NewItem = z.object({
  title: z.string().trim().min(3).max(200),
  wording: z.string().trim().min(3).max(10_000),
  resolutionClass: z.string().trim().max(60).optional().nullable(),
  templateKey: z.string().trim().max(60).optional().nullable(),
}).strict();
const BuildNotice = z.object({ documentIds: z.array(Uuid).max(50).default([]) }).strict();
const Dispatch = z.object({
  status: z.enum(['SENT', 'FAILED', 'DELIVERED_MANUALLY']),
  receipt: z.string().trim().max(500).optional().nullable(),
  error: z.string().trim().max(500).optional().nullable(),
}).strict();
const Status = z.object({ to: z.enum(['IN_SESSION', 'HELD', 'ADJOURNED', 'CANCELLED']), reason: z.string().trim().max(500).optional().nullable() }).strict();
const Attend = z.object({
  entitlementId: Uuid,
  attendeeName: z.string().trim().min(2).max(200),
  joinedAt: When,
  leftAt: When.optional().nullable(),
  note: z.string().trim().max(300).optional().nullable(),
}).strict();
const Leave = z.object({ leftAt: When }).strict();

const PUBLIC_STATES = ['ISSUED', 'IN_SESSION', 'HELD', 'ADJOURNED'] as const;
const EDITABLE = ['DRAFT', 'IN_REVIEW'];

/** The issued notice in force for a meeting (its register and rule pack govern attendance and votes). */
export async function issuedNotice(tx: Tx, meetingId: string) {
  return tx.noticePackVersion.findFirst({ where: { meetingId, status: 'ISSUED' }, orderBy: { versionNo: 'desc' } });
}

export function packOf(n: { rulePackId: string; rulePackVersion: number }): CocRulePack {
  const p = packById(n.rulePackId, n.rulePackVersion);
  if (!p) throw new ConflictException({ code: 'RULE_PACK_MISSING', message: `Rule pack ${n.rulePackId} v${n.rulePackVersion} is no longer available on this server.` });
  return p;
}

/**
 * CoC meetings (SC-05, COC-02 … COC-04): preparation, a notice pack pinned to bytes, recipients and
 * register version, dispatch with one record per recipient, sittings, attendance and quorum. The
 * meeting provider (Zoom/Teams) only carries video; AG Insolvency keeps the record.
 */
@Controller('cases/:caseId/meetings')
@UseGuards(AuthGuard)
export class MeetingsController {
  constructor(private readonly prisma: PrismaService, @Inject(MAILER) private readonly mailer: Mailer) {}

  private async meeting(tx: Tx, actor: CaseActor, id: string) {
    const m = await tx.cocMeeting.findFirst({ where: { id, caseId: actor.caseId } });
    const team = TEAM.includes(actor.capacity);
    if (!m || (!team && !(PUBLIC_STATES as readonly string[]).includes(m.status))) throw new NotFoundException('No such meeting on this case.');
    return m;
  }

  @Post()
  async create(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(NewMeeting, body);
    if (b.providerUrl) refuseIf(isHttpsUrl(b.providerUrl) ? [] : ['The meeting link must start with https://.']);
    if (b.mode === 'IN_PERSON') refuseIf(b.venue ? [] : ['Give the venue for an in-person meeting.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const last = await tx.cocMeeting.findFirst({ where: { caseId: actor.caseId }, orderBy: { seq: 'desc' }, select: { seq: true } });
      const m = await tx.cocMeeting.create({
        data: { caseId: actor.caseId, seq: (last?.seq ?? 0) + 1, title: b.title, scheduledAt: new Date(b.scheduledAt), mode: b.mode, venue: b.venue ?? null, providerUrl: b.providerUrl ?? null, createdById: actor.userId },
      });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COC_MEETING_CREATED', entityType: 'CocMeeting', entityId: m.id, details: { seq: m.seq, title: m.title, scheduledAt: m.scheduledAt.toISOString(), mode: m.mode }, correlationId: actor.requestId });
      return m;
    });
  }

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, (tx) => tx.cocMeeting.findMany({
      where: { caseId: actor.caseId, ...(team ? {} : { status: { in: [...PUBLIC_STATES] } }) },
      orderBy: { seq: 'desc' },
      select: { id: true, seq: true, title: true, scheduledAt: true, mode: true, status: true, venue: true },
    }));
  }

  @Get(':id')
  async detail(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      const [items, notices, attendance, resolutions, c] = await Promise.all([
        tx.cocAgendaItem.findMany({ where: { meetingId: id }, orderBy: { seq: 'asc' } }),
        tx.noticePackVersion.findMany({ where: { meetingId: id, ...(team ? {} : { status: { in: ['ISSUED', 'SUPERSEDED'] }, issuedAt: { not: null } }) }, orderBy: { versionNo: 'desc' }, include: team ? { dispatches: { orderBy: { email: 'asc' } } } : undefined }),
        team ? tx.attendanceInterval.findMany({ where: { meetingId: id }, orderBy: { joinedAt: 'asc' } }) : Promise.resolve([]),
        tx.cocResolution.findMany({ where: { meetingId: id }, orderBy: { createdAt: 'asc' } }),
        tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { route: true } }),
      ]);
      const issued = notices.find((n) => n.status === 'ISSUED') ?? null;
      const choice = packFor(c.route, m.scheduledAt);
      const pack = issued ? packOf(issued) : choice.ok ? choice.pack : null;
      // Invitees see the provider link only once notice has been issued; recipients' emails stay with the team.
      return {
        meeting: { ...m, providerUrl: team || issued ? m.providerUrl : null },
        items,
        notices: notices.map((n) => ({ ...n, recipients: team ? n.recipients : (n.recipients as { partyName: string }[]).map((r) => ({ partyName: r.partyName })) })),
        attendance,
        attendanceWarnings: team ? overlappingIntervals(attendance.map((a) => ({ entitlementId: a.entitlementId, joinedAt: a.joinedAt, leftAt: a.leftAt }))) : [],
        resolutions,
        rulePack: pack ? { id: pack.id, version: pack.version, status: pack.status, thresholds: Object.entries(pack.thresholds).map(([key, t]) => ({ key, label: t.label, percent: t.percent, comparison: t.comparison })), quorum: pack.quorum.percent, noticeDays: pack.notice.minDays } : null,
        rulePackNote: !pack && !choice.ok ? choice.message : choice.ok ? choice.note : null,
      };
    });
  }

  @Patch(':id')
  async edit(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(EditMeeting, body);
    if (b.providerUrl) refuseIf(isHttpsUrl(b.providerUrl) ? [] : ['The meeting link must start with https://.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      if (!versionMatches(ifMatch, m.version)) throw new PreconditionFailedException({ code: 'STALE_VERSION', message: 'Someone else changed this meeting. Reload and try again.' });
      const material = b.scheduledAt !== undefined || b.mode !== undefined || b.venue !== undefined || b.providerUrl !== undefined;
      if (material && !EDITABLE.includes(m.status) && m.status !== 'ISSUED') throw new ConflictException({ code: 'MEETING_LOCKED', message: `A meeting that is ${m.status.toLowerCase().replace(/_/g, ' ')} cannot be changed.` });
      if (b.shortNoticeApproval !== undefined && !APPOINTED.includes(actor.capacity)) {
        throw new ForbiddenException({ code: 'CAPACITY_CANNOT', message: 'Only the appointed professional records the approval for short notice.' });
      }
      const data: Prisma.CocMeetingUpdateManyMutationInput = {
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.scheduledAt !== undefined ? { scheduledAt: new Date(b.scheduledAt) } : {}),
        ...(b.mode !== undefined ? { mode: b.mode } : {}),
        ...(b.venue !== undefined ? { venue: b.venue } : {}),
        ...(b.providerUrl !== undefined ? { providerUrl: b.providerUrl } : {}),
        ...(b.shortNoticeApproval !== undefined ? { shortNoticeApproval: b.shortNoticeApproval } : {}),
        // A material change sends an approved (not yet issued) notice back to draft; after issue a new notice version is needed.
        ...(material && m.status === 'APPROVED_FOR_NOTICE' ? { status: 'DRAFT' } : {}),
        version: { increment: 1 },
      };
      const r = await tx.cocMeeting.updateMany({ where: { id, version: m.version }, data });
      if (r.count !== 1) throw new PreconditionFailedException({ code: 'STALE_VERSION', message: 'Someone else changed this meeting. Reload and try again.' });
      if (material) await tx.noticePackVersion.updateMany({ where: { meetingId: id, status: { in: ['DRAFT', 'APPROVED'] } }, data: { status: 'SUPERSEDED' } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'COC_MEETING_EDITED', entityType: 'CocMeeting', entityId: id, details: JSON.parse(JSON.stringify({ changes: b, material, recirculationNeeded: material && m.status === 'ISSUED' })), correlationId: actor.requestId });
      return { version: m.version + 1, recirculationNeeded: material && m.status === 'ISSUED' };
    });
  }

  @Post(':id/items')
  async addItem(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(NewItem, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      if (!EDITABLE.includes(m.status) && m.status !== 'ISSUED') throw new ConflictException({ code: 'MEETING_LOCKED', message: 'Agenda items can no longer be added to this meeting.' });
      const last = await tx.cocAgendaItem.findFirst({ where: { meetingId: id }, orderBy: { seq: 'desc' }, select: { seq: true } });
      const item = await tx.cocAgendaItem.create({ data: { meetingId: id, caseId: actor.caseId, seq: (last?.seq ?? 0) + 1, title: b.title, wording: b.wording, resolutionClass: b.resolutionClass ?? null, templateKey: cocTemplate(b.templateKey)?.key ?? null, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'AGENDA_ITEM_ADDED', entityType: 'CocAgendaItem', entityId: item.id, details: { meetingId: id, seq: item.seq, title: item.title, resolutionClass: item.resolutionClass }, correlationId: actor.requestId });
      return item;
    });
  }

  @Post(':id/items/:itemId/edit')
  async editItem(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(NewItem.partial().strict(), body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      if (!EDITABLE.includes(m.status) && m.status !== 'ISSUED' && m.status !== 'APPROVED_FOR_NOTICE') throw new ConflictException({ code: 'MEETING_LOCKED', message: 'This agenda can no longer be changed.' });
      const before = await tx.cocAgendaItem.findFirst({ where: { id: itemId, meetingId: id } });
      if (!before) throw new NotFoundException('No such agenda item.');
      const item = await tx.cocAgendaItem.update({ where: { id: itemId }, data: { ...(b.title !== undefined ? { title: b.title } : {}), ...(b.wording !== undefined ? { wording: b.wording } : {}), ...(b.resolutionClass !== undefined ? { resolutionClass: b.resolutionClass } : {}), ...(b.templateKey !== undefined ? { templateKey: cocTemplate(b.templateKey)?.key ?? null } : {}) } });
      // Wording changed after approval or issue: the approved notice no longer matches; a new version and recirculation are needed.
      await tx.noticePackVersion.updateMany({ where: { meetingId: id, status: { in: ['DRAFT', 'APPROVED'] } }, data: { status: 'SUPERSEDED' } });
      if (m.status === 'APPROVED_FOR_NOTICE') await tx.cocMeeting.update({ where: { id }, data: { status: 'DRAFT', version: { increment: 1 } } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'AGENDA_ITEM_EDITED', entityType: 'CocAgendaItem', entityId: itemId, details: { from: { title: before.title, wording: before.wording, resolutionClass: before.resolutionClass }, to: { title: item.title, wording: item.wording, resolutionClass: item.resolutionClass }, recirculationNeeded: m.status === 'ISSUED' }, correlationId: actor.requestId });
      return item;
    });
  }

  /** Builds a draft notice pack from the agenda, chosen papers and the approved register, pinned by one hash. */
  @Post(':id/notice-versions')
  async buildNotice(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const { documentIds } = parse(BuildNotice, body ?? {});
    return this.prisma.withCase(actor.caseId, async (tx) => {
      assertAreaHasChecker(await caseTeam(tx, actor.caseId), actor.userId, 'MEETINGS');
      const m = await this.meeting(tx, actor, id);
      if (!['DRAFT', 'IN_REVIEW', 'ISSUED'].includes(m.status)) throw new ConflictException({ code: 'MEETING_LOCKED', message: `A notice cannot be prepared for a meeting that is ${m.status.toLowerCase().replace(/_/g, ' ')}.` });
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { route: true } });
      const choice = packFor(c.route, m.scheduledAt);
      if (!choice.ok) throw new ConflictException({ code: `RULE_PACK_${choice.reason}`, message: choice.message });
      const pack = choice.pack;
      const register = await tx.creditorRegisterVersion.findFirst({ where: { caseId: actor.caseId, status: 'APPROVED' } });
      if (!register) throw new ConflictException({ code: 'NO_APPROVED_REGISTER', message: 'Approve a creditor register first: the notice goes to the people in it.' });
      const items = await tx.cocAgendaItem.findMany({ where: { meetingId: id }, orderBy: { seq: 'asc' } });
      if (!items.length) throw new BadRequestException({ code: 'NO_AGENDA', message: 'Add at least one agenda item.' });
      const badClass = items.filter((i) => i.resolutionClass && !pack.thresholds[i.resolutionClass]);
      refuseIf(badClass.map((i) => `Item ${i.seq}: the rule pack has no resolution class "${i.resolutionClass}".`));
      const docs = documentIds.length ? await tx.document.findMany({ where: { id: { in: documentIds }, caseId: actor.caseId }, include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } } }) : [];
      if (docs.length !== documentIds.length) throw new BadRequestException('One of the chosen papers is not on this case.');
      const notForAll = docs.filter((d) => d.audience !== 'PARTICIPANTS');
      refuseIf(notForAll.map((d) => `"${d.title}" is not shared with everyone on the case; change its audience before sending it with the notice.`));
      const unclean = docs.filter((d) => d.versions[0]?.scanVerdict !== 'CLEAN');
      refuseIf(unclean.map((d) => `"${d.title}" has not passed the malware scan.`));
      const lines = await tx.creditorEntitlement.findMany({ where: { registerVersionId: register.id }, orderBy: { line: 'asc' } });
      const recipients = lines.filter((l) => (pack.notice.recipients as string[]).includes(l.category)).map((l) => ({ partyRef: l.partyRef, partyName: l.partyName, email: l.email, category: l.category }));
      const itemSnap = items.map((i) => ({ seq: i.seq, title: i.title, wording: i.wording, resolutionClass: i.resolutionClass }));
      const papers = docs.map((d) => ({ documentId: d.id, title: d.title, versionNo: d.versions[0].versionNo, sha256: d.versions[0].sha256 }));
      const meetingSnap = { title: m.title, scheduledAt: m.scheduledAt.toISOString(), mode: m.mode, venue: m.venue };
      const packHash = createHash('sha256').update(canonicalJson({ meeting: meetingSnap, items: itemSnap, papers, recipients, registerVersionId: register.id, rulePack: `${pack.id}:${pack.version}` })).digest('hex');
      const check = noticeCheck(new Date(), m.scheduledAt, pack, Boolean(m.shortNoticeApproval));
      await tx.noticePackVersion.updateMany({ where: { meetingId: id, status: { in: ['DRAFT', 'APPROVED'] } }, data: { status: 'SUPERSEDED' } });
      const last = await tx.noticePackVersion.findFirst({ where: { meetingId: id }, orderBy: { versionNo: 'desc' }, select: { versionNo: true } });
      const n = await tx.noticePackVersion.create({
        data: {
          meetingId: id, caseId: actor.caseId, versionNo: (last?.versionNo ?? 0) + 1, registerVersionId: register.id, rulePackId: pack.id, rulePackVersion: pack.version,
          items: itemSnap, papers, recipients, noticeCheck: JSON.parse(JSON.stringify({ ...check, asOf: new Date().toISOString(), meeting: meetingSnap })), packHash, createdById: actor.userId,
        },
      });
      if (m.status === 'DRAFT') await tx.cocMeeting.update({ where: { id }, data: { status: 'IN_REVIEW', version: { increment: 1 } } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_PREPARED', entityType: 'NoticePackVersion', entityId: n.id, details: { meetingId: id, versionNo: n.versionNo, packHash, registerVersionId: register.id, recipients: recipients.length, papers: papers.length, rulePack: `${pack.id} v${pack.version}`, noticeCheck: check.kind }, correlationId: actor.requestId });
      return { ...n, rulePackNote: choice.note };
    });
  }

  /** A checker (not the maker) checks the draft notice pack, bound to its hash. */
  @Post(':id/notice-versions/:versionId/check')
  async checkNotice(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.meeting(tx, actor, id);
      const n = await tx.noticePackVersion.findFirst({ where: { id: versionId, meetingId: id } });
      if (!n || n.status !== 'DRAFT' || n.checkedById) throw new ConflictException({ code: 'NOTICE_NOT_AWAITING_CHECK', message: 'Only the current draft notice, not yet checked, can be checked.' });
      requireCheck(actor, 'MEETINGS', n.createdById);
      await tx.noticePackVersion.update({ where: { id: versionId }, data: { checkedById: actor.userId, checkedAt: new Date() } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_CHECKED', entityType: 'NoticePackVersion', entityId: versionId, details: { packHash: n.packHash, versionNo: n.versionNo }, correlationId: actor.requestId });
      return { checked: true, packHash: n.packHash };
    });
  }

  /** The appointed professional's approval binds to the exact pack (hash), after a checker has checked it. */
  @Post(':id/notice-versions/:versionId/approve')
  async approveNotice(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    requireCap(actor, 'COC_APPROVE');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      const n = await tx.noticePackVersion.findFirst({ where: { id: versionId, meetingId: id } });
      if (!n || n.status !== 'DRAFT') throw new ConflictException({ code: 'NOTICE_NOT_DRAFT', message: 'Only the current draft notice can be approved.' });
      requireApproval(actor, { makerId: n.createdById, checkedById: n.checkedById });
      const snap = (n.noticeCheck as { meeting?: { scheduledAt?: string } }).meeting;
      if (snap?.scheduledAt !== m.scheduledAt.toISOString()) throw new ConflictException({ code: 'NOTICE_STALE', message: 'The meeting was changed after this notice was prepared. Prepare it again.' });
      await tx.noticePackVersion.update({ where: { id: versionId }, data: { status: 'APPROVED', approvedById: actor.userId, approvedAt: new Date() } });
      if (m.status === 'IN_REVIEW' || m.status === 'DRAFT') await tx.cocMeeting.update({ where: { id }, data: { status: 'APPROVED_FOR_NOTICE', version: { increment: 1 } } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_APPROVED', entityType: 'NoticePackVersion', entityId: versionId, details: { packHash: n.packHash, versionNo: n.versionNo }, correlationId: actor.requestId });
      return { status: 'APPROVED', packHash: n.packHash };
    });
  }

  /**
   * Issues an approved notice: checks the notice period now, writes one dispatch intent per
   * recipient (a replay creates no duplicates), supersedes an earlier issued version, and puts the
   * meeting on the case calendar. Emails are sent by the RP's office for now; each delivery is then
   * recorded against its intent.
   */
  @Post(':id/notice-versions/:versionId/issue')
  async issue(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      const n = await tx.noticePackVersion.findFirst({ where: { id: versionId, meetingId: id } });
      if (!n) throw new NotFoundException('No such notice version.');
      if (n.status === 'ISSUED') return { status: 'ISSUED', alreadyIssued: true, issuedAt: n.issuedAt };
      if (n.status !== 'APPROVED') throw new ConflictException({ code: 'NOTICE_NOT_APPROVED', message: 'The notice must be approved before it is issued.' });
      const pack = packOf(n);
      const now = new Date();
      const check = noticeCheck(now, m.scheduledAt, pack, Boolean(m.shortNoticeApproval));
      if (!check.ok) throw new ConflictException({ code: `NOTICE_${check.kind}`, message: check.explanation });
      const recipients = n.recipients as { partyRef: string; partyName: string; email: string }[];
      // Addresses come from Contacts (the creditor's people in the Financial / Operational creditors
      // folders, matched to the party by link or by name); the register's email column is the fallback.
      const contacts = await tx.caseContact.findMany({ where: { caseId: actor.caseId, folder: { in: ['FINANCIAL_CREDITORS', 'OPERATIONAL_CREDITORS'] }, email: { not: null } }, });
      const parties = await tx.party.findMany({ where: { caseId: actor.caseId }, select: { id: true, name: true } });
      const partyName = new Map(parties.map((p) => [p.id, p.name.trim().toLowerCase()]));
      const norm = (x: string | null | undefined) => (x ?? '').trim().toLowerCase();
      const resolved = recipients.flatMap((r) => {
        const target = norm(r.partyName);
        const mine = contacts.filter((c) => (c.partyId && partyName.get(c.partyId) === target) || norm(c.organisation) === target || norm(c.name) === target);
        const emails = [...new Set(mine.map((c) => c.email!.toLowerCase()))];
        return (emails.length ? emails : [r.email.toLowerCase()]).map((email) => ({ partyRef: r.partyRef, email, source: emails.length ? 'CONTACTS' : 'REGISTER' }));
      });
      await tx.dispatchAttempt.createMany({
        data: resolved.map((r) => ({ noticeVersionId: n.id, caseId: actor.caseId, partyRef: r.partyRef, email: r.email, channel: r.source === 'CONTACTS' ? 'CONTACT' : 'REGISTER', status: 'INTENDED' as const, recordedById: actor.userId })),
        skipDuplicates: true,
      });
      await tx.noticePackVersion.updateMany({ where: { meetingId: id, status: 'ISSUED' }, data: { status: 'SUPERSEDED' } });
      await tx.noticePackVersion.update({ where: { id: n.id }, data: { status: 'ISSUED', issuedAt: now, noticeCheck: JSON.parse(JSON.stringify({ ...check, asOf: now.toISOString(), meeting: (n.noticeCheck as { meeting?: unknown }).meeting })) } });
      let calendarEventId = m.calendarEventId;
      const ev = {
        type: 'COC_MEETING' as const, title: `${m.title} (CoC meeting ${m.seq})`, startsAt: m.scheduledAt, audience: 'PARTICIPANTS' as const, state: m.mode === 'IN_PERSON' ? ('PHYSICAL_ONLY' as const) : ('VERIFIED' as const),
        providerUrl: m.providerUrl, source: `Notice v${n.versionNo} issued ${now.toISOString()}`, checkedById: actor.userId, checkedAt: now,
      };
      if (calendarEventId) {
        await tx.calendarEvent.update({ where: { id: calendarEventId }, data: ev });
      } else {
        calendarEventId = (await tx.calendarEvent.create({ data: { ...ev, caseId: actor.caseId, createdById: actor.userId } })).id;
      }
      if (m.status !== 'ISSUED') await tx.cocMeeting.update({ where: { id }, data: { status: 'ISSUED', calendarEventId, version: { increment: 1 } } });
      else await tx.cocMeeting.update({ where: { id }, data: { calendarEventId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_ISSUED', entityType: 'NoticePackVersion', entityId: n.id, details: { packHash: n.packHash, versionNo: n.versionNo, recipients: recipients.length, addresses: resolved.length, fromContacts: resolved.filter((r) => r.source === 'CONTACTS').length, noticeCheck: check.kind, clearDays: check.clearDays, shortNoticeApproval: m.shortNoticeApproval }, correlationId: actor.requestId });
      return { status: 'ISSUED', issuedAt: now, noticeCheck: check };
    });
  }

  /**
   * Sends the issued notice by email to every recipient still marked as intended (one attempt each,
   * a replay sends to nobody twice). The text is built from the pinned pack: meeting details, agenda
   * and the papers' titles; papers are read in AG Insolvency after sign-in, not attached. Each result
   * is recorded against its intent (SENT with the provider's id, or FAILED with the reason).
   */
  @Post(':id/notice-versions/:versionId/send')
  async send(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const prep = await this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      const n = await tx.noticePackVersion.findFirst({ where: { id: versionId, meetingId: id } });
      if (!n || n.status !== 'ISSUED') throw new ConflictException({ code: 'NOTICE_NOT_ISSUED', message: 'Issue the notice first; only an issued notice is sent.' });
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorName: true, ownerOrg: { select: { name: true } } } });
      const pending = await tx.dispatchAttempt.findMany({ where: { noticeVersionId: n.id, status: 'INTENDED' } });
      return { m, n, c, pending };
    });
    const { m, n, c, pending } = prep;
    const items = n.items as { seq: number; title: string; wording: string }[];
    const papers = n.papers as { title: string }[];
    const whenIst = m.scheduledAt.toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
    const appUrl = (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');
    const body = letter([
      `Notice of the ${m.seq}${m.seq === 1 ? 'st' : m.seq === 2 ? 'nd' : m.seq === 3 ? 'rd' : 'th'} meeting of the Committee of Creditors of ${c.debtorName}`,
      `The meeting will be held on ${whenIst} (IST)${m.mode === 'IN_PERSON' ? ` at ${m.venue ?? 'the venue notified'}` : ' by video conference'}.${m.providerUrl ? ` Joining details: ${m.providerUrl}` : ''}`,
      `Agenda:\n${items.map((i) => `${i.seq}. ${i.title}${i.wording ? ` — ${i.wording}` : ''}`).join('\n')}`,
      papers.length ? `Papers for the meeting (available after sign-in): ${papers.map((p) => p.title).join('; ')}.` : 'No papers accompany this notice.',
      `Open the case: ${appUrl}/cases/${actor.caseId}`,
      `Issued by ${actor.name} for ${c.ownerOrg.name}. Notice version ${n.versionNo}, reference ${n.packHash.slice(0, 12)}.`,
    ]);
    const results: { email: string; status: string; receipt?: string; error?: string }[] = [];
    for (const d of pending) {
      try {
        const receipt = await this.mailer.send({ to: [d.email], subject: `CoC meeting ${m.seq}: ${c.debtorName} — ${whenIst}`, ...body, fromName: c.ownerOrg.name });
        results.push({ email: d.email, status: 'SENT', receipt });
      } catch (e) {
        results.push({ email: d.email, status: 'FAILED', error: e instanceof Error ? e.message.slice(0, 500) : 'send failed' });
      }
    }
    await this.prisma.withCase(actor.caseId, async (tx) => {
      for (const r of results) {
        await tx.dispatchAttempt.updateMany({ where: { noticeVersionId: n.id, email: r.email, status: 'INTENDED' }, data: { status: r.status as 'SENT' | 'FAILED', channel: `EMAIL:${this.mailer.name}`, receipt: r.receipt ?? null, error: r.error ?? null, recordedById: actor.userId } });
      }
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_EMAILED', entityType: 'NoticePackVersion', entityId: n.id, details: { versionNo: n.versionNo, mailer: this.mailer.name, sent: results.filter((r) => r.status === 'SENT').length, failed: results.filter((r) => r.status === 'FAILED').length }, correlationId: actor.requestId });
    });
    return { mailer: this.mailer.name, attempted: results.length, sent: results.filter((r) => r.status === 'SENT').length, failed: results.filter((r) => r.status === 'FAILED'), note: this.mailer.name === 'file' ? 'Local development: the emails were written as .eml files in apps/api/.mail-outbox; nothing was sent.' : null };
  }

  @Post(':id/dispatches/:dispatchId')
  async recordDispatch(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('dispatchId', ParseUUIDPipe) dispatchId: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(Dispatch, body);
    if (b.status === 'DELIVERED_MANUALLY' && !b.receipt) refuseIf(['Note how it was delivered (for example: emailed from the RP office on 6 Dec at 10:15, message id …).']);
    if (b.status === 'FAILED' && !b.error) refuseIf(['Note why delivery failed.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.meeting(tx, actor, id);
      const d = await tx.dispatchAttempt.findFirst({ where: { id: dispatchId, caseId: actor.caseId, notice: { meetingId: id } } });
      if (!d) throw new NotFoundException('No such delivery record.');
      const updated = await tx.dispatchAttempt.update({ where: { id: dispatchId }, data: { status: b.status, receipt: b.receipt ?? d.receipt, error: b.error ?? null, recordedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'NOTICE_DELIVERY_RECORDED', entityType: 'DispatchAttempt', entityId: dispatchId, details: { from: d.status, to: b.status, email: d.email, receipt: b.receipt ?? null, error: b.error ?? null }, correlationId: actor.requestId });
      return updated;
    });
  }

  @Post(':id/status')
  async status(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Status, body);
    requireCap(actor, b.to === 'IN_SESSION' ? 'COC_PREPARE' : 'COC_APPROVE');
    if ((b.to === 'CANCELLED' || b.to === 'ADJOURNED') && !b.reason) refuseIf(['Give the reason.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      if (!canMove(m.status, b.to)) throw new ConflictException({ code: 'MEETING_STATE', message: `A meeting that is ${m.status.toLowerCase().replace(/_/g, ' ')} cannot become ${b.to.toLowerCase().replace(/_/g, ' ')}.` });
      // Closing the video call does not close the proceeding: only this step does.
      await tx.cocMeeting.update({ where: { id }, data: { status: b.to, version: { increment: 1 } } });
      if (b.to === 'CANCELLED' && m.calendarEventId) await tx.calendarEvent.update({ where: { id: m.calendarEventId }, data: { state: 'CANCELLED' } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `COC_MEETING_${b.to}`, entityType: 'CocMeeting', entityId: id, details: { from: m.status, reason: b.reason ?? null }, correlationId: actor.requestId });
      return { status: b.to };
    });
  }

  /** Records attendance for an entitlement in the register pinned by the issued notice. */
  @Post(':id/attendance')
  async attend(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const b = parse(Attend, body);
    const joinedAt = new Date(b.joinedAt);
    const leftAt = b.leftAt ? new Date(b.leftAt) : null;
    if (leftAt && leftAt.getTime() <= joinedAt.getTime()) refuseIf(['The time of leaving must be after the time of joining.']);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const m = await this.meeting(tx, actor, id);
      if (!['ISSUED', 'IN_SESSION', 'HELD'].includes(m.status)) throw new ConflictException({ code: 'MEETING_STATE', message: 'Attendance is recorded once the notice is issued.' });
      const n = await issuedNotice(tx, id);
      if (!n) throw new ConflictException({ code: 'NO_ISSUED_NOTICE', message: 'No issued notice for this meeting.' });
      const e = await tx.creditorEntitlement.findFirst({ where: { id: b.entitlementId, registerVersionId: n.registerVersionId } });
      if (!e) throw new BadRequestException({ code: 'NOT_IN_REGISTER', message: 'That person is not in the register used for this meeting.' });
      const a = await tx.attendanceInterval.create({ data: { meetingId: id, caseId: actor.caseId, entitlementId: e.id, attendeeName: b.attendeeName, joinedAt, leftAt, source: 'MANUAL', recordedById: actor.userId, note: b.note ?? null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ATTENDANCE_RECORDED', entityType: 'AttendanceInterval', entityId: a.id, details: { meetingId: id, partyRef: e.partyRef, attendee: b.attendeeName, joinedAt: joinedAt.toISOString(), leftAt: leftAt?.toISOString() ?? null }, correlationId: actor.requestId });
      return a;
    });
  }

  @Post(':id/attendance/:intervalId/leave')
  async leave(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Param('intervalId', ParseUUIDPipe) intervalId: string, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'MEETINGS');
    const leftAt = new Date(parse(Leave, body).leftAt);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.meeting(tx, actor, id);
      const a = await tx.attendanceInterval.findFirst({ where: { id: intervalId, meetingId: id } });
      if (!a) throw new NotFoundException('No such attendance record.');
      if (a.leftAt) throw new ConflictException({ code: 'ALREADY_LEFT', message: 'This interval already has a time of leaving. Record a new interval if they rejoined.' });
      if (leftAt.getTime() <= a.joinedAt.getTime()) refuseIf(['The time of leaving must be after the time of joining.']);
      const u = await tx.attendanceInterval.update({ where: { id: intervalId }, data: { leftAt } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ATTENDANCE_LEFT', entityType: 'AttendanceInterval', entityId: intervalId, details: { leftAt: leftAt.toISOString() }, correlationId: actor.requestId });
      return u;
    });
  }

  /** Quorum at a moment (default now), under the issued notice's rule pack and register. */
  @Get(':id/quorum')
  async quorum(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Query('at') at?: string) {
    requireCap(actor, 'COC_PREPARE');
    const when = at ? new Date(at) : new Date();
    if (Number.isNaN(when.getTime())) throw new BadRequestException('Give the time as an ISO date-time.');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.meeting(tx, actor, id);
      const n = await issuedNotice(tx, id);
      if (!n) throw new ConflictException({ code: 'NO_ISSUED_NOTICE', message: 'No issued notice for this meeting.' });
      const [ents, intervals] = await Promise.all([
        tx.creditorEntitlement.findMany({ where: { registerVersionId: n.registerVersionId }, select: { id: true, votingShare: true, votes: true, partyName: true } }),
        tx.attendanceInterval.findMany({ where: { meetingId: id } }),
      ]);
      const q = quorumAt(toEntitlements(ents), intervals, when, packOf(n));
      const names = new Map(ents.map((e) => [e.id, e.partyName]));
      return { at: when.toISOString(), ...q, presentNames: q.present.map((p) => names.get(p)) };
    });
  }

  /** Entitlements in the register pinned by the issued notice, for attendance and voting screens. */
  @Get(':id/entitlements')
  async entitlements(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await this.meeting(tx, actor, id);
      const n = await issuedNotice(tx, id);
      if (!n) return [];
      const rows = await tx.creditorEntitlement.findMany({ where: { registerVersionId: n.registerVersionId, ...(team ? {} : { email: actor.email }) }, orderBy: { line: 'asc' } });
      return rows.map((r) => ({ id: r.id, partyRef: r.partyRef, partyName: r.partyName, category: r.category, email: r.email, votingShare: r.votingShare.toString(), votes: r.votes }));
    });
  }
}

/** Visibility helper used by other modules: an outsider may see a meeting only once notice is issued. */
export const meetingVisible = (capacity: CaseActor['capacity'], status: string) => TEAM.includes(capacity) || (PUBLIC_STATES as readonly string[]).includes(status);

/**
 * The CoC resolution bank: draft resolutions for the RP's team to start agenda items from, and for
 * creditors the points to weigh and questions to raise on each. Everyone on the case may read it;
 * it holds no case data.
 */
@Controller('cases/:caseId/coc')
@UseGuards(AuthGuard)
export class CocBankController {
  @Get('resolution-bank')
  bank(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const team = actor.isAppointed || actor.capacity === 'COORDINATOR';
    return {
      draft: true,
      note: 'Draft wording for the RP to edit; the class sets the majority under the rule pack. For creditors: points to weigh and questions to raise, not advice on how to vote.',
      templates: COC_TEMPLATES.map((t) => ({ key: t.key, group: t.group, title: t.title, cls: t.cls, basis: t.basis, explanatory: t.explanatory, documents: t.documents, advice: t.advice, ...(team ? { params: t.params, text: t.text } : {}) })),
    };
  }
}
