import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { caseTeam } from '../access/team';
import { writeAudit } from '../audit/audit';
import { assertAreaHasChecker, CaseActor, CurrentActor, requireApproval, requireCap, requireCheck } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { DateOnly, parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { appointmentProblems, DEEMED_RP_ITEMS, formThreeDueOn, HANDOVER_ITEMS, outcomeProblems, STATUS_LABEL, AppointmentStatus } from './appointment-rules';
import { delay, dueOn, FORMS, formByCode, monthlyPeriods } from './filing-rules';
import { addDays, currentClock, entryProblems, indiaDate, timeline } from './timeline-rules';

type Tx = Prisma.TransactionClient;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const NewAppointment = z.object({
  role: z.enum(['IRP', 'RP', 'LIQUIDATOR']),
  appointeeType: z.enum(['INDIVIDUAL', 'IPE']),
  /** The professional's login; defaults to the person recording it when they hold the appointment. */
  userId: Uuid.optional(),
  ipName: z.string().trim().min(2).max(200),
  ipRegNo: z.string().trim().max(60),
  afaRef: z.string().trim().max(100).nullable().optional(),
  ipeName: z.string().trim().max(200).nullable().optional(),
  ipeRegNo: z.string().trim().max(60).nullable().optional(),
  ipeOrgId: Uuid.nullable().optional(),
  orderRef: z.string().trim().max(300),
  orderDate: DateOnly,
  previousId: Uuid.nullable().optional(),
}).strict();

/** What the RP does once the CoC confirms the IRP as RP. TO VERIFY (legal reviewer): the filings and their timing. */
const CONFIRMED_RP_ITEMS = [
  'Attach the approved minutes of the CoC meeting that confirmed the IRP as RP',
  'Intimate the Adjudicating Authority of the appointment as RP, with the CoC resolution and minutes (s.22)',
  'Report the appointment to the IPA / IBBI as required, with the written consent and AFA',
];

const Outcome = z.object({
  outcome: z.enum(['CONFIRMED', 'DEEMED_PENDING', 'REPLACED', 'ENDED']),
  decisionId: Uuid.nullable().optional(),
  endOrderRef: z.string().trim().max(300).nullable().optional(),
  endedOn: DateOnly.nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
}).strict();

const HandoverTick = z.object({ index: z.number().int().min(0).max(100), done: z.boolean(), note: z.string().trim().max(300).nullable().optional() }).strict();
const Fees = z.object({ amount: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Enter the amount in rupees, e.g. 125000.00'), placedOn: DateOnly.nullable().optional(), decisionId: Uuid.nullable().optional(), ratified: z.boolean() }).strict();
const FormThree = z.object({ filedOn: DateOnly, ackRef: z.string().trim().max(100).nullable().optional() }).strict();

const NewTimeline = z.object({ kind: z.enum(['EXTENSION', 'EXCLUSION']), days: z.number().int(), orderRef: z.string().trim().max(300), orderDate: DateOnly, decisionId: Uuid.nullable().optional(), documentId: Uuid.nullable().optional() }).strict();

const NewFiling = z.object({ formCode: z.enum(FORMS.map((f) => f.code) as [string, ...string[]]), eventOn: DateOnly, period: z.string().trim().max(120).optional(), notes: z.string().trim().max(1000).nullable().optional() }).strict();
const Filed = z.object({ filedOn: DateOnly, ackRef: z.string().trim().min(3, 'Enter the acknowledgement or reference number shown by the IBBI portal.').max(100), ackDocumentId: Uuid.nullable().optional() }).strict();

/** Adds a statutory filing that is due (status PREPARED waits for a maker; created here as the due item). */
async function addDueFiling(tx: Tx, caseId: string, formCode: string, period: string, eventOn: string, actorId: string, notes: string | null) {
  const f = formByCode(formCode)!;
  const exists = await tx.statutoryFiling.findUnique({ where: { caseId_formCode_period: { caseId, formCode, period } } });
  if (exists) return exists;
  return tx.statutoryFiling.create({ data: { caseId, formCode, period, eventOn: day(eventOn), dueOn: day(dueOn(f, eventOn)), preparedById: actorId, notes } });
}

/**
 * The appointment of the insolvency professional and its life: IRP → confirmed as RP, continuing as
 * deemed RP, or replaced (hand-over, Form III, IRP fees for ratification). Individual IP or IPE.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class LifecycleController {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------- Appointment ----------------

  @Get('appointments')
  async appointments(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const { rows, meetings } = await this.prisma.withCase(actor.caseId, async (tx) => {
      const rows = await tx.appointment.findMany({ where: { caseId: actor.caseId }, orderBy: { createdAt: 'asc' } });
      const ids = rows.map((r) => r.decisionId).filter((x): x is string => Boolean(x));
      const res = ids.length ? await tx.cocResolution.findMany({ where: { id: { in: ids } }, select: { id: true, meetingId: true, meeting: { select: { seq: true } } } }) : [];
      return { rows, meetings: new Map(res.map((r) => [r.id, { meetingId: r.meetingId, seq: r.meeting.seq }])) };
    });
    const team = actor.isAppointed || actor.capacity === 'COORDINATOR';
    return rows.map((a) => ({
      // The CoC meeting whose resolution confirmed or replaced (its approved minutes are the record).
      decisionMeeting: a.decisionId ? meetings.get(a.decisionId) ?? null : null,
      id: a.id, role: a.role, appointeeType: a.appointeeType, ipName: a.ipName, ipRegNo: a.ipRegNo, afaRef: a.afaRef, ipeName: a.ipeName, ipeRegNo: a.ipeRegNo,
      orderRef: a.orderRef, orderDate: iso(a.orderDate), status: a.status, statusLabel: STATUS_LABEL[a.status as AppointmentStatus],
      decisionId: a.decisionId, endOrderRef: a.endOrderRef, endedOn: iso(a.endedOn), previousId: a.previousId,
      // Form III only when the professional actually leaves office (an IRP confirmed as RP continues).
      formThreeDueOn: a.endedOn && (a.status === 'REPLACED' || a.status === 'ENDED') ? formThreeDueOn(iso(a.endedOn)!) : null, formThreeFiledOn: iso(a.formThreeFiledOn),
      handover: team ? a.handover : null, feeRatification: team ? a.feeRatification : null, notes: team ? a.notes : null,
      deemedRpReminders: a.status === 'DEEMED_RP' ? DEEMED_RP_ITEMS : [],
    }));
  }

  /** Confirmed CoC decisions, to link to an appointment outcome, fee ratification or an extension. */
  @Get('decisions')
  async decisions(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const rows = await this.prisma.withCase(actor.caseId, (tx) => tx.cocResolution.findMany({ where: { caseId: actor.caseId, status: 'CONFIRMED' }, orderBy: { confirmedAt: 'desc' }, include: { meeting: { select: { seq: true } } } }));
    return rows.map((r) => ({ id: r.id, wording: r.wording, resolutionClass: r.resolutionClass, meetingSeq: r.meeting.seq, confirmedAt: r.confirmedAt, outcome: (r.outcome as { outcome?: string } | null)?.outcome ?? null }));
  }

  @Post('appointments')
  async addAppointment(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(NewAppointment, body);
    refuseIf(appointmentProblems({ role: b.role, appointeeType: b.appointeeType, ipRegNo: b.ipRegNo, ipeName: b.ipeName ?? null, ipeRegNo: b.ipeRegNo ?? null, orderRef: b.orderRef, orderDate: b.orderDate }));
    const userId = b.userId ?? (actor.isAppointed ? actor.userId : null);
    if (!userId) refuseIf(["Choose the professional's login (userId)."]);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const open = await tx.appointment.findFirst({ where: { caseId: actor.caseId, status: { in: ['IN_OFFICE', 'DEEMED_RP'] } } });
      if (open && !b.previousId) throw new ConflictException({ code: 'APPOINTMENT_OPEN', message: `${open.ipName} is still recorded as ${open.role} in office. Record how that appointment ended first.` });
      const a = await tx.appointment.create({ data: {
        caseId: actor.caseId, role: b.role, appointeeType: b.appointeeType, userId: userId!, ipName: b.ipName, ipRegNo: b.ipRegNo, afaRef: b.afaRef ?? null,
        ipeName: b.appointeeType === 'IPE' ? b.ipeName ?? null : null, ipeRegNo: b.appointeeType === 'IPE' ? b.ipeRegNo ?? null : null, ipeOrgId: b.appointeeType === 'IPE' ? b.ipeOrgId ?? null : null,
        orderRef: b.orderRef, orderDate: day(b.orderDate), previousId: b.previousId ?? null, createdById: actor.userId,
      } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'APPOINTMENT_RECORDED', entityType: 'Appointment', entityId: a.id, details: { role: a.role, appointeeType: a.appointeeType, ipName: a.ipName, ipRegNo: a.ipRegNo, ipeName: a.ipeName, orderRef: a.orderRef }, correlationId: actor.requestId });
      return { id: a.id };
    });
  }

  /**
   * Records what happened to an appointment:
   * - CONFIRMED: the CoC appointed the IRP as RP (s.22(2)); an RP record opens for the same person and
   *   their access moves from IRP to RP.
   * - DEEMED_PENDING: the CoC has not confirmed or replaced the IRP; they continue with the RP's
   *   functions (s.16(5)); reminders are raised.
   * - REPLACED: the AA's order replaces the professional; hand-over list, Form III due in 7 days,
   *   IRP fees and costs to be placed before the CoC for ratification.
   * - ENDED: any other end; Form III due in 7 days.
   */
  @Post('appointments/:id/outcome')
  async outcome(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(Outcome, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { id, caseId: actor.caseId } });
      if (!a) throw new NotFoundException('No such appointment on this case.');
      let resolutionConfirmed = false;
      if (b.decisionId) {
        const r = await tx.cocResolution.findFirst({ where: { id: b.decisionId, caseId: actor.caseId } });
        resolutionConfirmed = r?.status === 'CONFIRMED' && (r.outcome as { outcome?: string } | null)?.outcome === 'PASSED';
      }
      refuseIf(outcomeProblems({ role: a.role, status: a.status as AppointmentStatus }, { outcome: b.outcome, resolutionConfirmed, orderRef: b.endOrderRef ?? null, endedOn: b.endedOn ?? null }));
      const today = indiaDate(new Date());
      let created: string | null = null;
      if (b.outcome === 'CONFIRMED') {
        await tx.appointment.update({ where: { id }, data: { status: 'CONFIRMED_AS_RP', decisionId: b.decisionId!, endedOn: day(today), notes: b.notes ?? a.notes } });
        const rp = await tx.appointment.create({ data: {
          caseId: actor.caseId, role: 'RP', appointeeType: a.appointeeType, userId: a.userId, ipName: a.ipName, ipRegNo: a.ipRegNo, afaRef: a.afaRef, ipeName: a.ipeName, ipeRegNo: a.ipeRegNo, ipeOrgId: a.ipeOrgId,
          orderRef: `CoC decision confirming the IRP as RP (s.22(2))`, orderDate: day(today), decisionId: b.decisionId!, previousId: a.id, createdById: actor.userId,
        } });
        created = rp.id;
        // The same person's access on the case moves from IRP to RP.
        const irp = await tx.caseAssignment.findFirst({ where: { caseId: actor.caseId, userId: a.userId, capacity: 'IRP', state: 'ACTIVE' } });
        if (irp) {
          await tx.caseAssignment.update({ where: { id: irp.id }, data: { state: 'ENDED', effectiveTo: new Date(), endedReason: 'Confirmed as RP by the CoC' } });
          await tx.caseAssignment.create({ data: { caseId: actor.caseId, userId: a.userId, capacity: 'RP', authorityNote: 'CoC decision confirming the IRP as RP (s.22(2))', state: 'ACTIVE', proposedById: actor.userId, approvedById: actor.userId, approvedAt: new Date() } });
        }
        // The RP then reports the appointment (Venkat, 7 Dec 2026): actions with the minutes as evidence.
        for (const title of CONFIRMED_RP_ITEMS) {
          await tx.caseAction.create({ data: { caseId: actor.caseId, sourceType: 'OTHER', sourceId: rp.id, sourceLabel: 'IRP confirmed as RP by the CoC (s.22(2))', title, ownerName: a.ipName, ownerUserId: a.userId, dueOn: day(addDays(today, 7)), evidenceRequired: true, createdById: actor.userId } });
        }
      } else if (b.outcome === 'DEEMED_PENDING') {
        await tx.appointment.update({ where: { id }, data: { status: 'DEEMED_RP', notes: b.notes ?? a.notes } });
        for (const title of DEEMED_RP_ITEMS) {
          await tx.caseAction.create({ data: { caseId: actor.caseId, sourceType: 'OTHER', sourceId: a.id, sourceLabel: 'IRP continuing as deemed RP (s.16(5))', title, ownerName: a.ipName, ownerUserId: a.userId, dueOn: day(today), evidenceRequired: true, createdById: actor.userId } });
        }
      } else {
        const endedOn = b.endedOn!;
        await tx.appointment.update({ where: { id }, data: {
          status: b.outcome === 'REPLACED' ? 'REPLACED' : 'ENDED', endOrderRef: b.endOrderRef ?? null, decisionId: b.decisionId ?? a.decisionId, endedOn: day(endedOn), notes: b.notes ?? a.notes,
          ...(b.outcome === 'REPLACED' ? { handover: HANDOVER_ITEMS.map((item) => ({ item, done: false, doneOn: null, note: null })) as unknown as Prisma.InputJsonValue } : {}),
          ...(b.outcome === 'REPLACED' && a.role === 'IRP' ? { feeRatification: { amount: null, placedOn: null, decisionId: null, ratified: false } } : {}),
        } });
        await addDueFiling(tx, actor.caseId, 'FORM-III', `Demitted office as ${a.role} on ${endedOn} (${a.ipName})`, endedOn, actor.userId, null);
      }
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: `APPOINTMENT_${b.outcome}`, entityType: 'Appointment', entityId: id, details: JSON.parse(JSON.stringify({ from: a.status, decisionId: b.decisionId ?? null, endOrderRef: b.endOrderRef ?? null, endedOn: b.endedOn ?? null, newRecord: created })), correlationId: actor.requestId });
      return { ok: true, newAppointmentId: created };
    });
  }

  @Post('appointments/:id/handover')
  async handover(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(HandoverTick, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { id, caseId: actor.caseId } });
      const list = (a?.handover as { item: string; done: boolean; doneOn: string | null; note: string | null }[] | null) ?? null;
      if (!a || !list) throw new NotFoundException('This appointment has no hand-over list.');
      if (!list[b.index]) throw new NotFoundException('No such hand-over item.');
      list[b.index] = { ...list[b.index], done: b.done, doneOn: b.done ? indiaDate(new Date()) : null, note: b.note ?? list[b.index].note };
      await tx.appointment.update({ where: { id }, data: { handover: list as unknown as Prisma.InputJsonValue } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'HANDOVER_ITEM', entityType: 'Appointment', entityId: id, details: { item: list[b.index].item, done: b.done }, correlationId: actor.requestId });
      return { handover: list };
    });
  }

  /** IRP fees and costs: placed before the CoC and ratified (they are CIRP costs only once ratified). */
  @Post('appointments/:id/fees')
  async fees(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(Fees, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const a = await tx.appointment.findFirst({ where: { id, caseId: actor.caseId } });
      if (!a) throw new NotFoundException('No such appointment on this case.');
      if (b.ratified) {
        const r = b.decisionId ? await tx.cocResolution.findFirst({ where: { id: b.decisionId, caseId: actor.caseId } }) : null;
        if (r?.status !== 'CONFIRMED') refuseIf(['Link the confirmed CoC decision that ratified the fees and costs.']);
      }
      const v = { amount: b.amount, placedOn: b.placedOn ?? null, decisionId: b.decisionId ?? null, ratified: b.ratified };
      await tx.appointment.update({ where: { id }, data: { feeRatification: v } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'IRP_FEES_RECORDED', entityType: 'Appointment', entityId: id, details: v, correlationId: actor.requestId });
      return v;
    });
  }

  // ---------------- CIRP clock ----------------

  /** The CIRP clock for the top-right corner: current period, days left, earlier periods and warnings. Everyone on the case sees it. */
  @Get('timeline')
  async clock(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true, route: true, status: true } });
      const entries = await tx.cirpTimelineEntry.findMany({ where: { caseId: actor.caseId }, orderBy: { createdAt: 'asc' } });
      if (!c.commencementDate) return { available: false, reason: 'Record the insolvency commencement date to start the clock.', entries: [] };
      if (c.route !== 'CIRP') return { available: false, reason: 'The CIRP clock applies to corporate insolvency resolution cases.', entries: [] };
      const today = indiaDate(new Date());
      const t = timeline(iso(c.commencementDate)!, entries.map((e) => ({ kind: e.kind, days: e.days, orderRef: e.orderRef, orderDate: iso(e.orderDate) })), today);
      const cur = currentClock(t, today);
      return {
        available: true, today, ...t, current: { ...cur.clock, index: cur.index, daysLeft: Math.round((Date.parse(cur.clock.endsOn) - Date.parse(today)) / 86_400_000) },
        entries: entries.map((e) => ({ id: e.id, kind: e.kind, days: e.days, orderRef: e.orderRef, orderDate: iso(e.orderDate), createdAt: e.createdAt })),
      };
    });
  }

  /** Records an extension (a new clock opens) or an excluded period ordered by the Adjudicating Authority. */
  @Post('timeline')
  async addTimeline(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'CASE_EDIT');
    const b = parse(NewTimeline, body);
    refuseIf(entryProblems(b));
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const e = await tx.cirpTimelineEntry.create({ data: { caseId: actor.caseId, kind: b.kind, days: b.days, orderRef: b.orderRef, orderDate: day(b.orderDate), decisionId: b.decisionId ?? null, documentId: b.documentId ?? null, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: b.kind === 'EXTENSION' ? 'CIRP_EXTENDED' : 'CIRP_PERIOD_EXCLUDED', entityType: 'CirpTimelineEntry', entityId: e.id, details: { days: b.days, orderRef: b.orderRef, orderDate: b.orderDate }, correlationId: actor.requestId });
      return { id: e.id };
    });
  }

  // ---------------- Statutory forms ----------------

  /** Forms filed and due: recorded filings, plus monthly CP-5 periods not yet started. */
  @Get('filings')
  async filings(@CurrentActor() actor: CaseActor) {
    if (!actor.isAppointed && actor.capacity !== 'COORDINATOR') throw new ForbiddenException({ code: 'TEAM_ONLY', message: "Statutory filings are seen by the professional's team." });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { commencementDate: true, route: true, status: true } });
      const rows = await tx.statutoryFiling.findMany({ where: { caseId: actor.caseId }, orderBy: { dueOn: 'asc' } });
      const today = indiaDate(new Date());
      const have = new Set(rows.map((r) => `${r.formCode}|${r.period}`));
      const monthly = c.commencementDate && c.route === 'CIRP' && c.status === 'ACTIVE'
        ? monthlyPeriods(iso(c.commencementDate)!, today).filter((p) => !have.has(`CP-5|${p.period}`)) : [];
      const view = (r: (typeof rows)[number]) => {
        const due = iso(r.dueOn)!;
        const d = delay(due, iso(r.filedOn) ?? today);
        return { id: r.id, formCode: r.formCode, title: formByCode(r.formCode)?.title ?? r.formCode, period: r.period, eventOn: iso(r.eventOn), dueOn: due, status: r.status, preparedById: r.preparedById, checkedById: r.checkedById, approvedById: r.approvedById, filedOn: iso(r.filedOn), ackRef: r.ackRef, notes: r.notes, overdueDays: r.status === 'FILED' ? 0 : d.days, lateFee: d.fee, filedLate: r.status === 'FILED' && d.days > 0 };
      };
      return {
        forms: FORMS,
        filings: rows.map(view),
        notStarted: monthly.map((p) => ({ formCode: 'CP-5', title: formByCode('CP-5')!.title, period: p.period, eventOn: `${p.period}-01`, dueOn: p.dueOn, overdueDays: delay(p.dueOn, today).days, lateFee: delay(p.dueOn, today).fee })),
        note: 'Due dates follow regulation 40B of the CIRP Regulations (from 1 June 2025) and IBBI circulars. To be confirmed by the legal reviewer.',
      };
    });
  }

  /** The maker prepares a form for an event (or a CP-5 month). It then goes to a checker and the appointed professional. */
  @Post('filings')
  async prepare(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'FILINGS');
    const b = parse(NewFiling, body);
    const f = formByCode(b.formCode)!;
    const period = b.formCode === 'CP-5' ? b.eventOn.slice(0, 7) : (b.period?.trim() || `Event on ${b.eventOn}`);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      assertAreaHasChecker(await caseTeam(tx, actor.caseId), actor.userId, 'FILINGS');
      const exists = await tx.statutoryFiling.findUnique({ where: { caseId_formCode_period: { caseId: actor.caseId, formCode: b.formCode, period } } });
      if (exists) throw new ConflictException({ code: 'FILING_EXISTS', message: `${b.formCode} for ${period} is already recorded.` });
      const row = await tx.statutoryFiling.create({ data: { caseId: actor.caseId, formCode: b.formCode, period, eventOn: day(b.eventOn), dueOn: day(dueOn(f, b.eventOn)), preparedById: actor.userId, notes: b.notes ?? null } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'FILING_PREPARED', entityType: 'StatutoryFiling', entityId: row.id, details: { formCode: b.formCode, period, dueOn: iso(row.dueOn) }, correlationId: actor.requestId });
      return { id: row.id, dueOn: iso(row.dueOn) };
    });
  }

  @Post('filings/:id/check')
  async checkFiling(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.statutoryFiling.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such filing.');
      if (r.status !== 'PREPARED') throw new ConflictException({ code: 'FILING_STATE', message: 'This form is not waiting to be checked.' });
      requireCheck(actor, 'FILINGS', r.preparedById);
      await tx.statutoryFiling.update({ where: { id }, data: { status: 'CHECKED', checkedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'FILING_CHECKED', entityType: 'StatutoryFiling', entityId: id, details: { formCode: r.formCode, period: r.period }, correlationId: actor.requestId });
      return { status: 'CHECKED' };
    });
  }

  @Post('filings/:id/approve')
  async approveFiling(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.statutoryFiling.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such filing.');
      if (r.status !== 'CHECKED') throw new ConflictException({ code: 'FILING_STATE', message: 'This form must be checked before you approve it.' });
      requireApproval(actor, { makerId: r.preparedById, checkedById: r.checkedById });
      await tx.statutoryFiling.update({ where: { id }, data: { status: 'APPROVED', approvedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'FILING_APPROVED', entityType: 'StatutoryFiling', entityId: id, details: { formCode: r.formCode, period: r.period }, correlationId: actor.requestId });
      return { status: 'APPROVED' };
    });
  }

  /** Records that the approved form was filed on the IBBI portal (by the professional, with their own IBBI login), with its acknowledgement. */
  @Post('filings/:id/filed')
  async filed(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(Filed, body);
    if (!actor.isAppointed && !actor.rights.maker.includes('FILINGS')) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'You do not handle statutory forms on this case.' });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.statutoryFiling.findFirst({ where: { id, caseId: actor.caseId } });
      if (!r) throw new NotFoundException('No such filing.');
      if (r.status !== 'APPROVED') throw new ConflictException({ code: 'FILING_STATE', message: 'The appointed professional must approve this form before it is recorded as filed.' });
      await tx.statutoryFiling.update({ where: { id }, data: { status: 'FILED', filedOn: day(b.filedOn), ackRef: b.ackRef, ackDocumentId: b.ackDocumentId ?? null } });
      // Form III closes the appointment's reminder.
      if (r.formCode === 'FORM-III') await tx.appointment.updateMany({ where: { caseId: actor.caseId, status: { in: ['REPLACED', 'ENDED'] }, formThreeFiledOn: null, endedOn: r.eventOn }, data: { formThreeFiledOn: day(b.filedOn) } });
      const d = delay(iso(r.dueOn)!, b.filedOn);
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'FILING_FILED', entityType: 'StatutoryFiling', entityId: id, details: { formCode: r.formCode, period: r.period, filedOn: b.filedOn, ackRef: b.ackRef, delayDays: d.days, lateFee: d.fee }, correlationId: actor.requestId });
      return { status: 'FILED', delayDays: d.days, lateFee: d.fee };
    });
  }
}

@Module({ controllers: [LifecycleController] })
export class LifecycleModule {}
