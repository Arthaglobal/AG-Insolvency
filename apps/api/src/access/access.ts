import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { letter } from '../mail/mail.module';
import { MAILER, Mailer } from '../mail/mailer';
import { AppUser } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, CurrentUser, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { APPOINTED, CAPACITIES, CAPACITY_LABEL, Capacity, grantProblems, inForce, mayApprove, needsApproval, TEAM } from './capacities';
import { inviteCognitoUser } from '../auth/cognito-admin';
import { acceptCheck, expiryFrom, hashToken, newInvitationToken, normaliseEmail, preApprovalStands, REFUSAL_MESSAGE } from './invitation-rules';
import { independenceProblem } from '../cases/appointment-rules';

const Invite = z.object({
  email: z.string().trim().email('Enter a valid email.').max(200),
  /** Needed when the person has no AG Insolvency login yet. */
  fullName: z.string().trim().min(2).max(200).optional(),
  capacity: z.enum(CAPACITIES),
  representedPartyId: Uuid.optional().nullable(),
  authorityNote: z.string().trim().max(500),
}).strict();

const Reason = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(500) }).strict();
const Accept = z.object({ token: z.string().min(20).max(200) }).strict();

const appUrl = () => (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');

/**
 * Who is on the case and how they got there (SC-02, PLT §2): invitations bound to one email,
 * approval by the appointed professional, and revocation that takes effect on the next request.
 */
@Controller()
@UseGuards(AuthGuard)
export class AccessController {
  constructor(private readonly prisma: PrismaService, @Inject(MAILER) private readonly mailer: Mailer) {}

  @Get('cases/:caseId/people')
  async people(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    const now = new Date();
    const rows = await this.prisma.caseAssignment.findMany({
      where: { caseId: actor.caseId, ...(team ? {} : { state: 'ACTIVE' }) },
      include: { user: { select: { fullName: true, email: true, ibbiRegNo: true } } },
      orderBy: [{ state: 'asc' }, { createdAt: 'asc' }],
    });
    const parties = await this.prisma.withCase(actor.caseId, (tx) => tx.party.findMany({ where: { caseId: actor.caseId }, select: { id: true, name: true } }));
    const partyName = new Map(parties.map((p) => [p.id, p.name]));
    // Outsiders see the professional's team and themselves, not the other parties' people.
    const visible = team ? rows : rows.filter((r) => TEAM.includes(r.capacity as Capacity) || r.userId === actor.userId);
    const invitations = team
      ? await this.prisma.invitation.findMany({ where: { caseId: actor.caseId, state: 'PENDING', expiresAt: { gt: now } }, orderBy: { createdAt: 'desc' } })
      : [];
    return {
      assignments: visible.map((r) => ({
        id: r.id, name: r.user.fullName, email: team ? r.user.email : null, ibbiRegNo: r.user.ibbiRegNo,
        capacity: r.capacity, label: CAPACITY_LABEL[r.capacity as Capacity], party: r.representedPartyId ? partyName.get(r.representedPartyId) ?? null : null,
        state: r.state, inForce: inForce(r, now), authorityNote: team ? r.authorityNote : null,
        effectiveFrom: r.effectiveFrom, effectiveTo: r.effectiveTo, endedReason: team ? r.endedReason : null, isMe: r.userId === actor.userId,
      })),
      invitations: invitations.map((i) => ({
        id: i.id, email: i.email, capacity: i.capacity, label: CAPACITY_LABEL[i.capacity as Capacity],
        party: i.representedPartyId ? partyName.get(i.representedPartyId) ?? null : null, expiresAt: i.expiresAt, preApproved: Boolean(i.preApprovedById),
      })),
    };
  }

  /** Proposes a scoped assignment by invitation. The link is shown once; only its hash is kept. */
  @Post('cases/:caseId/invitations')
  async invite(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'ACCESS_PROPOSE');
    const b = parse(Invite, body);
    refuseIf(grantProblems({ capacity: b.capacity, representedPartyId: b.representedPartyId ?? null, authorityNote: b.authorityNote }));
    if (APPOINTED.includes(b.capacity) && !APPOINTED.includes(actor.capacity)) {
      throw new ForbiddenException({ code: 'CAPACITY_CANNOT', message: 'Only the appointed professional can bring in another appointed professional (for example on handover).' });
    }
    const { token, tokenHash } = newInvitationToken();
    const email = normaliseEmail(b.email);
    // Someone new gets a login (as AGCSCM: Cognito emails a temporary password). Holding a login
    // gives no access by itself; only accepting this invitation does.
    let newLogin = false;
    const existingUser = await this.prisma.appUser.findUnique({ where: { email } });
    if (!existingUser) {
      refuseIf(b.fullName ? [] : ['This person has no login yet: enter their full name so one can be created.']);
      const cognito = await inviteCognitoUser(email, b.fullName!);
      await this.prisma.appUser.create({ data: { email, fullName: b.fullName!, cognitoSub: cognito?.sub ?? null } });
      newLogin = true;
    } else if (!existingUser.cognitoSub) {
      const cognito = await inviteCognitoUser(email, existingUser.fullName);
      if (cognito) await this.prisma.appUser.update({ where: { id: existingUser.id }, data: { cognitoSub: cognito.sub } });
    }
    const inv = await this.prisma.withCase(actor.caseId, async (tx) => {
      if (b.representedPartyId) await tx.party.findFirstOrThrow({ where: { id: b.representedPartyId, caseId: actor.caseId } });
      // Independence: nobody from the appointed professional's IPE (or practice) acts for a stakeholder.
      const invitee = existingUser ?? (await tx.appUser.findUnique({ where: { email } }));
      const c = await tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { ownerOrgId: true, ownerOrg: { select: { name: true } } } });
      const open = await tx.appointment.findFirst({ where: { caseId: actor.caseId, status: { in: ['IN_OFFICE', 'DEEMED_RP'] } }, select: { ipeOrgId: true, ipeName: true } });
      const entityOrgId = open?.ipeOrgId ?? c.ownerOrgId;
      if (invitee) {
        const members = await tx.orgMember.findMany({ where: { orgId: entityOrgId }, select: { userId: true } });
        const problem = independenceProblem({ userId: invitee.id, capacity: b.capacity }, new Set(members.map((m) => m.userId)), open?.ipeName ?? c.ownerOrg.name);
        if (problem) throw new ForbiddenException({ code: 'INDEPENDENCE', message: problem });
      }
      const created = await tx.invitation.create({
        data: {
          caseId: actor.caseId, email, capacity: b.capacity, representedPartyId: b.representedPartyId ?? null, authorityNote: b.authorityNote,
          tokenHash, expiresAt: expiryFrom(new Date()), invitedById: actor.userId,
          preApprovedById: needsApproval(actor.capacity) ? null : actor.userId,
        },
      });
      await writeAudit(tx, {
        caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'INVITATION_SENT', entityType: 'Invitation', entityId: created.id,
        details: { email, capacity: b.capacity, representedPartyId: b.representedPartyId ?? null, authorityNote: b.authorityNote, preApproved: !needsApproval(actor.capacity), newLogin },
        correlationId: actor.requestId,
      });
      return created;
    });
    const link = `${appUrl()}/invitations/${token}`;
    // The invitation goes by email (SES, or an .eml file on a developer's PC). The link is also shown once, in case the email does not arrive.
    let emailed: string | null = null; let emailError: string | null = null;
    try {
      const c = await this.prisma.withCase(actor.caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: actor.caseId }, select: { debtorName: true, ownerOrg: { select: { name: true } } } }));
      const body = letter([
        `You are invited to the case of ${c.debtorName} in AG Insolvency, as ${CAPACITY_LABEL[b.capacity].toLowerCase()}.`,
        `Open this link to accept: ${link}`,
        `It works once, for this email address only, and expires on ${inv.expiresAt.toLocaleDateString('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' })}.${newLogin ? ' A separate email gives you a temporary password for your new login.' : ''}`,
        `Invited by ${actor.name} for ${c.ownerOrg.name}.`,
      ]);
      emailed = await this.mailer.send({ to: [email], subject: `Invitation: ${c.debtorName} (AG Insolvency)`, ...body, fromName: c.ownerOrg.name });
    } catch (e) { emailError = e instanceof Error ? e.message.slice(0, 300) : 'send failed'; }
    return {
      id: inv.id,
      expiresAt: inv.expiresAt,
      link,
      needsApproval: !inv.preApprovedById,
      newLogin,
      emailed, emailError, mailer: this.mailer.name,
    };
  }

  @Post('cases/:caseId/invitations/:id/cancel')
  async cancel(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'ACCESS_PROPOSE');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.invitation.updateMany({ where: { id, caseId: actor.caseId, state: 'PENDING' }, data: { state: 'CANCELLED' } });
      if (r.count !== 1) throw new NotFoundException('There is no open invitation with that id on this case.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'INVITATION_CANCELLED', entityType: 'Invitation', entityId: id, correlationId: actor.requestId });
      return { cancelled: true };
    });
  }

  /** What an invitation offers, for the person it was sent to (signed in with that email). */
  @Post('invitations/preview')
  async preview(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const { token } = parse(Accept, body);
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) } });
    const check = acceptCheck(inv, user.email, new Date());
    if (!check.ok) throw new BadRequestException({ code: `INVITATION_${check.reason}`, message: REFUSAL_MESSAGE[check.reason] });
    const [c, inviter] = await Promise.all([
      this.prisma.withCase(inv!.caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: inv!.caseId }, select: { debtorName: true, internalRef: true, ownerOrg: { select: { name: true } } } })),
      this.prisma.appUser.findUnique({ where: { id: inv!.invitedById }, select: { fullName: true } }),
    ]);
    const pre = Boolean(inv!.preApprovedById) && (await this.preApprovalStands(inv!.caseId, inv!.preApprovedById!));
    return { debtorName: c.debtorName, ownerOrg: c.ownerOrg.name, capacity: inv!.capacity, label: CAPACITY_LABEL[inv!.capacity as Capacity], invitedBy: inviter?.fullName ?? null, expiresAt: inv!.expiresAt, needsApproval: !pre };
  }

  /** Whether the professional who pre-approved an invitation still holds an appointment on the case. */
  private async preApprovalStands(caseId: string, approverId: string) {
    const rows = await this.prisma.caseAssignment.findMany({ where: { caseId, userId: approverId }, select: { capacity: true, state: true, effectiveFrom: true, effectiveTo: true } });
    return preApprovalStands(rows, APPOINTED, new Date());
  }

  /** Accepting is atomic: the invitation is used up and the assignment created together. */
  @Post('invitations/accept')
  async accept(@CurrentUser() user: AppUser, @Body() body: unknown) {
    const { token } = parse(Accept, body);
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) } });
    const check = acceptCheck(inv, user.email, new Date());
    if (!check.ok) throw new BadRequestException({ code: `INVITATION_${check.reason}`, message: REFUSAL_MESSAGE[check.reason] });
    return this.prisma.withCase(inv!.caseId, async (tx) => {
      // Only one acceptance can flip PENDING → ACCEPTED, even if the link is clicked twice at once.
      const used = await tx.invitation.updateMany({ where: { id: inv!.id, state: 'PENDING' }, data: { state: 'ACCEPTED', acceptedById: user.id, acceptedAt: new Date() } });
      if (used.count !== 1) throw new ConflictException({ code: 'INVITATION_ALREADY_USED', message: REFUSAL_MESSAGE.ALREADY_USED });
      // A pre-approval lapses if the professional who gave it no longer holds the appointment (handover).
      const lapsed = Boolean(inv!.preApprovedById) && !(await this.preApprovalStands(inv!.caseId, inv!.preApprovedById!));
      const pre = Boolean(inv!.preApprovedById) && !lapsed;
      const a = await tx.caseAssignment.create({
        data: {
          caseId: inv!.caseId, userId: user.id, capacity: inv!.capacity, representedPartyId: inv!.representedPartyId, authorityNote: inv!.authorityNote,
          state: pre ? 'ACTIVE' : 'PROPOSED', proposedById: inv!.invitedById, approvedById: pre ? inv!.preApprovedById : null, approvedAt: pre ? new Date() : null,
        },
      });
      await tx.invitation.update({ where: { id: inv!.id }, data: { assignmentId: a.id } });
      await writeAudit(tx, {
        caseId: inv!.caseId, actorId: user.id, capacity: inv!.capacity, action: 'INVITATION_ACCEPTED', entityType: 'CaseAssignment', entityId: a.id,
        details: { invitationId: inv!.id, state: a.state, ...(lapsed ? { preApprovalLapsed: true } : {}) },
      });
      return { caseId: inv!.caseId, assignmentId: a.id, state: a.state };
    });
  }

  @Post('cases/:caseId/assignments/:id/approve')
  async approve(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'ACCESS_APPROVE');
    const a = await this.prisma.caseAssignment.findFirst({ where: { id, caseId: actor.caseId } });
    if (!a || a.state !== 'PROPOSED') throw new NotFoundException('There is no access waiting for approval with that id on this case.');
    const ok = mayApprove({ userId: actor.userId, capacity: actor.capacity }, a);
    if (!ok.ok) throw new ForbiddenException({ code: 'CANNOT_APPROVE', message: ok.reason });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.caseAssignment.updateMany({ where: { id, state: 'PROPOSED' }, data: { state: 'ACTIVE', approvedById: actor.userId, approvedAt: new Date() } });
      if (r.count !== 1) throw new ConflictException('This access was already decided.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ACCESS_APPROVED', entityType: 'CaseAssignment', entityId: id, details: { capacity: a.capacity, userId: a.userId }, correlationId: actor.requestId });
      return { state: 'ACTIVE' };
    });
  }

  /**
   * Ends someone's access at once: every later request, list, search and download is refused
   * because access is checked against assignments on each request. The record is kept.
   */
  @Post('cases/:caseId/assignments/:id/revoke')
  async revoke(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireCap(actor, 'ACCESS_APPROVE');
    const { reason } = parse(Reason, body);
    const a = await this.prisma.caseAssignment.findFirst({ where: { id, caseId: actor.caseId } });
    if (!a || (a.state !== 'ACTIVE' && a.state !== 'PROPOSED')) throw new NotFoundException('There is no current access with that id on this case.');
    if (APPOINTED.includes(a.capacity as Capacity) && a.state === 'ACTIVE') {
      const now = new Date();
      const others = (await this.prisma.caseAssignment.findMany({ where: { caseId: actor.caseId, state: 'ACTIVE', capacity: { in: [...APPOINTED] }, id: { not: id } } })).filter((x) => inForce(x, now));
      if (!others.length) throw new ConflictException({ code: 'LAST_APPOINTED', message: 'This is the only appointed professional on the case. Bring in the successor first, then end this access (handover).' });
    }
    return this.prisma.withCase(actor.caseId, async (tx) => {
      await tx.caseAssignment.update({ where: { id }, data: { state: 'REVOKED', effectiveTo: new Date(), endedReason: reason } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'ACCESS_REVOKED', entityType: 'CaseAssignment', entityId: id, details: { capacity: a.capacity, userId: a.userId, reason }, correlationId: actor.requestId });
      return { state: 'REVOKED' };
    });
  }
}

@Module({ controllers: [AccessController] })
export class AccessModule {}
