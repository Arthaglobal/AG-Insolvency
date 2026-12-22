import { Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { formByCode, monthlyPeriods } from '../cases/filing-rules';
import { indiaDate, timeline } from '../cases/timeline-rules';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { DRAFT_CIRP_MILESTONES, modelDueOn, WORKSTREAM_LABEL, Workstream } from '../process/process-rules';
import { playbookFor } from '../process/playbooks';
import { clockSteps, ComplianceStep, complianceSummary, filingStep, LEGAL_REVIEW, milestoneStep, viewProblems, viewState, ViewStatus } from './compliance-rules';
import { directorParty, isTeam } from './director-access';

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const PUBLIC_MEETINGS = ['ISSUED', 'IN_SESSION', 'HELD', 'ADJOURNED'];
/** The statutory steps a director sees: claims and the CoC, the resolution track, court and compliance. Not the avoidance review or operations (team only, as on the process plan). */
const DIRECTOR_STREAMS: Workstream[] = ['CLAIMS', 'RESOLUTION', 'COURT'];

const NewView = z.object({ meetingId: Uuid, agendaSeq: z.number().int().min(1).max(200).nullable().optional(), body: z.string().trim().min(1).max(20_000) }).strict();
const Decide = z.object({ status: z.enum(['MINUTED', 'NOT_MINUTED']), minutesVersionId: Uuid.nullable().optional(), note: z.string().trim().max(2000).nullable().optional() }).strict();

/** Each statutory step with due date, date done and evidence, from the process plan, the clock and the IBBI forms. */
export async function complianceSteps(tx: Tx, caseId: string): Promise<{ today: string; available: boolean; reason: string | null; steps: ComplianceStep[] }> {
  const today = indiaDate(new Date());
  const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: caseId }, select: { commencementDate: true, route: true, sector: true, status: true } });
  const commencement = iso(c.commencementDate);
  if (!commencement) return { today, available: false, reason: 'The insolvency commencement date is not recorded yet.', steps: [] };
  const entries = await tx.cirpTimelineEntry.findMany({ where: { caseId }, orderBy: { orderDate: 'asc' } });
  const ents = entries.map((e) => ({ kind: e.kind, days: e.days, orderRef: e.orderRef, orderDate: iso(e.orderDate)! }));
  const t = timeline(commencement, ents, today);
  const defs = [...DRAFT_CIRP_MILESTONES.milestones, ...(playbookFor(c.sector)?.steps ?? [])].filter((d) => DIRECTOR_STREAMS.includes(d.workstream));
  const stored = new Map((await tx.caseMilestone.findMany({ where: { caseId } })).map((m) => [m.key, m]));
  const steps: ComplianceStep[] = defs.map((d) => {
    const m = stored.get(d.key);
    return milestoneStep({ key: d.key, workstream: d.workstream, title: d.title, ref: d.ref, norm: d.norm, modelDueOn: modelDueOn(commencement, d, t.excludedDays), caseDueOn: iso(m?.dueOn), status: m?.status ?? 'PENDING', doneOn: iso(m?.doneOn), evidence: m?.evidence ?? null, note: m?.note ?? null }, WORKSTREAM_LABEL[d.workstream], today);
  });
  if (c.route === 'CIRP') steps.push(...clockSteps({ commencement, endsOn: t.endsOn, outerLimitOn: t.outerLimitOn, dayNo: t.dayNo, warnings: t.warnings, entries: ents }, today));
  const filings = await tx.statutoryFiling.findMany({ where: { caseId }, orderBy: { dueOn: 'asc' } });
  for (const f of filings) steps.push(filingStep({ formCode: f.formCode, title: formByCode(f.formCode)?.title ?? f.formCode, period: f.period, dueOn: iso(f.dueOn)!, filedOn: iso(f.filedOn), status: f.status, hasAck: Boolean(f.ackRef || f.ackDocumentId) }, today));
  if (c.route === 'CIRP' && c.status === 'ACTIVE') {
    const have = new Set(filings.map((f) => `${f.formCode}|${f.period}`));
    for (const p of monthlyPeriods(commencement, today).filter((x) => !have.has(`CP-5|${x.period}`))) {
      steps.push(filingStep({ formCode: 'CP-5', title: formByCode('CP-5')!.title, period: p.period, dueOn: p.dueOn, filedOn: null, status: 'NOT_STARTED', hasAck: false }, today));
    }
  }
  return { today, available: true, reason: null, steps };
}

/**
 * The director's compliance view (need 3 in case study section 6.1) and their written views or
 * objections for the CoC minutes, with whether the RP recorded them. The team sees every lodged view
 * and records whether it is in the minutes.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class DirectorComplianceController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('director/compliance')
  async view(@CurrentActor() actor: CaseActor) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      const s = await complianceSteps(tx, actor.caseId);
      const views = await this.viewsFor(tx, actor.caseId, me.id);
      const meetings = await tx.cocMeeting.findMany({ where: { caseId: actor.caseId, status: { in: PUBLIC_MEETINGS as never } }, orderBy: { seq: 'desc' }, select: { id: true, seq: true, title: true, scheduledAt: true, status: true } });
      return {
        ...s, summary: complianceSummary(s.steps), views, meetings,
        note: `Built from the RP's process plan, the CIRP clock and the IBBI forms as recorded by the RP's office. A step later than the model timeline of reg. 40A is shown as a deviation to ask the RP about, not as a breach. The avoidance review (reg. 35A) and the running of the company are not shown here. ${LEGAL_REVIEW}`,
        viewsNote: `You may attend CoC meetings and ask for your views to be recorded in the minutes (s.24(3)(b) and reg. 24 of the CIRP Regulations, to be confirmed by the legal reviewer). What you lodge here is seen by the RP's office and recorded in the case audit trail; keep your own copy.`,
      };
    });
  }

  private async viewsFor(tx: Tx, caseId: string, partyId: string | null) {
    const rows = await tx.directorMinutesView.findMany({ where: { caseId, ...(partyId ? { partyId } : {}) }, orderBy: { createdAt: 'desc' } });
    const meetingIds = [...new Set(rows.map((r) => r.meetingId))];
    const [meetings, minutes, parties] = await Promise.all([
      tx.cocMeeting.findMany({ where: { id: { in: meetingIds } }, select: { id: true, seq: true, title: true } }),
      tx.minutesVersion.findMany({ where: { meetingId: { in: meetingIds }, status: { in: ['CIRCULATED', 'AUTHENTICATED', 'LOCKED', 'SUPERSEDED'] } }, orderBy: { versionNo: 'asc' }, select: { id: true, meetingId: true, versionNo: true, status: true, circulatedAt: true, authenticatedAt: true } }),
      tx.party.findMany({ where: { id: { in: rows.map((r) => r.partyId) } }, select: { id: true, name: true } }),
    ]);
    return rows.map((r) => {
      const m = meetings.find((x) => x.id === r.meetingId);
      const mins = minutes.filter((x) => x.meetingId === r.meetingId).map((x) => ({ id: x.id, versionNo: x.versionNo, status: x.status, circulatedAt: x.circulatedAt?.toISOString() ?? null, authenticatedAt: x.authenticatedAt?.toISOString() ?? null }));
      return {
        id: r.id, director: parties.find((p) => p.id === r.partyId)?.name ?? null, meetingId: r.meetingId, meeting: m ? `CoC meeting ${m.seq}: ${m.title}` : 'a meeting', agendaSeq: r.agendaSeq, body: r.body, lodgedAt: r.createdAt.toISOString(),
        status: r.status, rpNote: r.rpNote, decidedAt: r.decidedAt?.toISOString() ?? null, minutesVersion: mins.find((x) => x.id === r.minutesVersionId)?.versionNo ?? null, minutes: mins,
        stateText: viewState({ status: r.status as ViewStatus, lodgedAt: r.createdAt.toISOString(), rpNote: r.rpNote }, mins),
      };
    });
  }

  /** The director lodges a written view or objection for the minutes of a CoC meeting they received notice of. */
  @Post('director/views')
  async lodge(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(NewView, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const me = await directorParty(tx, actor);
      const m = await tx.cocMeeting.findFirst({ where: { id: b.meetingId, caseId: actor.caseId }, select: { id: true, seq: true, status: true } });
      refuseIf(viewProblems({ body: b.body, meetingVisible: !!m && PUBLIC_MEETINGS.includes(m.status), meetingStatus: m?.status ?? null }));
      const v = await tx.directorMinutesView.create({ data: { caseId: actor.caseId, partyId: me.id, meetingId: b.meetingId, agendaSeq: b.agendaSeq ?? null, body: b.body, lodgedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_VIEW_LODGED', entityType: 'DirectorMinutesView', entityId: v.id, details: { partyId: me.id, meetingId: b.meetingId, meetingSeq: m!.seq, agendaSeq: b.agendaSeq ?? null, length: b.body.length }, correlationId: actor.requestId });
      return { id: v.id };
    });
  }

  /** The team: every view lodged by a director on the case. */
  @Get('director-views')
  async teamList(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    if (!isTeam(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "This list is for the professional's team." });
    return this.prisma.withCase(actor.caseId, (tx) => this.viewsFor(tx, actor.caseId, null));
  }

  /** The team records whether a lodged view is in the minutes (and which version). */
  @Post('director-views/:id/decide')
  async decide(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'CASE_VIEW');
    if (!(actor.isAppointed || (actor.capacity === 'COORDINATOR' && actor.rights.maker.includes('MINUTES')))) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'The appointed professional, or a team member who prepares the minutes, records this.' });
    const b = parse(Decide, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.directorMinutesView.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such view.');
      if (v.status !== 'LODGED') throw new ConflictException({ code: 'ALREADY_DECIDED', message: 'Already recorded. A change is a new note to the director, not an edit.' });
      if (b.minutesVersionId) await tx.minutesVersion.findFirstOrThrow({ where: { id: b.minutesVersionId, meetingId: v.meetingId } });
      if (b.status === 'MINUTED') refuseIf(b.minutesVersionId ? [] : ['Choose the minutes version that records the view.']);
      if (b.status === 'NOT_MINUTED') refuseIf(b.note && b.note.length >= 5 ? [] : ['Say why the view is not in the minutes.']);
      await tx.directorMinutesView.update({ where: { id }, data: { status: b.status, minutesVersionId: b.minutesVersionId ?? null, rpNote: b.note ?? null, decidedById: actor.userId, decidedAt: new Date() } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'DIRECTOR_VIEW_MINUTED', entityType: 'DirectorMinutesView', entityId: id, details: { status: b.status, minutesVersionId: b.minutesVersionId ?? null, note: b.note ?? null }, correlationId: actor.requestId });
      return { ok: true };
    });
  }
}
