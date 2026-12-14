import {
  BadRequestException, CanActivate, ConflictException, ExecutionContext, ForbiddenException, Global, Inject, Injectable, Module, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { AppUser } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { APPOINTED, CAPACITY_LABEL, Capacity, chooseAssignment, inForce } from '../access/capacities';
import { appointedRights, Duty, Rights, teamRights } from '../access/rights';
import { switchActive } from '../config/machine';
import { PrismaService } from '../prisma/prisma.service';
import { CaseActor } from './actor';
import { cognitoVerifierFromEnv, TOKEN_VERIFIER, TokenVerifier } from './token-verifier';

const CaseId = z.string().uuid();
export const ACCESS_COOKIE = 'agi_access';
/** Header naming the capacity (or assignment id) a request acts under, for people with several on a case. */
export const ACTING_AS_HEADER = 'x-acting-as';

/** Header sign-in (x-user-email) works only on a machine marked AGI_MACHINE=development, never in a production build. */
export function devHeaderAllowed() {
  return switchActive('DEV_AUTH');
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function bearerToken(req: { header(name: string): string | undefined }): string | undefined {
  const auth = req.header('authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  // The web app keeps the access token in an httpOnly, SameSite=Strict cookie on the same site.
  return readCookie(req.header('cookie'), ACCESS_COOKIE);
}

const NOT_FOUND = 'This case was not found, or you do not have access to it.';

/**
 * Identifies the signed-in user from a Cognito access token (as AGCSCM) and, on routes with a
 * :caseId, resolves the assignment they act under. Access is decided on the server from the
 * person's assignments in force today; the capacity is never taken on trust from the browser. A
 * case the person cannot open answers "not found", so its existence is not revealed.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(TOKEN_VERIFIER) private readonly verifier: TokenVerifier | null,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const user = await this.identify(req);
    if (user.disabledAt) throw new ForbiddenException('Your account has been disabled. Contact your administrator.');
    req.user = user;
    req.requestId = req.header('x-request-id') ?? randomUUID();

    if (req.params?.caseId !== undefined) {
      const caseId = CaseId.safeParse(req.params.caseId);
      if (!caseId.success) throw new BadRequestException('The case id in the address is not valid.');
      const now = new Date();
      const rows = await this.prisma.caseAssignment.findMany({
        where: { caseId: caseId.data, userId: user.id, state: 'ACTIVE' },
        select: { id: true, capacity: true, representedPartyId: true, state: true, effectiveFrom: true, effectiveTo: true, rights: true },
      });
      const inForceRows = rows.filter((a) => inForce(a, now));
      const active = inForceRows.map((a) => ({ id: a.id, capacity: a.capacity as Capacity, representedPartyId: a.representedPartyId }));
      const requested = req.header(ACTING_AS_HEADER) ?? (typeof req.query?.as === 'string' ? req.query.as : undefined);
      const choice = chooseAssignment(active, requested);
      if (!choice.ok) {
        if (choice.code === 'NO_ACCESS') throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: NOT_FOUND });
        throw new ConflictException({
          code: choice.code,
          message: choice.code === 'CAPACITY_REQUIRED'
            ? 'You act on this case in more than one capacity. Choose the capacity for this work.'
            : 'You do not hold that capacity on this case.',
          options: choice.options.map((o) => ({ assignmentId: o.id, capacity: o.capacity, label: CAPACITY_LABEL[o.capacity] })),
        });
      }
      const status = await this.prisma.withCase(caseId.data, (tx) => tx.insolvencyCase.findUnique({ where: { id: caseId.data }, select: { status: true, rpMayCheck: true, ownerOrgId: true } }));
      if (!status) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: NOT_FOUND });
      // A closed or archived case is read-only.
      if (status.status !== 'ACTIVE' && !['GET', 'HEAD'].includes(req.method)) {
        throw new ConflictException({ code: 'CASE_CLOSED', message: `This case is ${status.status.toLowerCase()}, so nothing can be changed.` });
      }
      // Maker/checker rights (AGCSCM pattern): the appointed professional approves; team members make
      // and check within their practice seat and what the professional set for this case.
      const cap = choice.assignment.capacity;
      const isAppointed = APPOINTED.includes(cap);
      let rights: Rights = { maker: [], checker: [], download: true };
      let duty: Duty | null = null;
      if (isAppointed) rights = appointedRights(status.rpMayCheck);
      else if (cap === 'COORDINATOR') {
        const seat = await this.prisma.orgMember.findUnique({ where: { orgId_userId: { orgId: status.ownerOrgId, userId: user.id } }, select: { duty: true } });
        duty = (seat?.duty ?? null) as Duty | null;
        const stored = inForceRows.find((a) => a.id === choice.assignment.id)?.rights ?? null;
        rights = teamRights(stored, duty);
      }
      const actor: CaseActor = {
        userId: user.id, name: user.fullName, email: user.email, caseId: caseId.data,
        assignmentId: choice.assignment.id, capacity: cap, representedPartyId: choice.assignment.representedPartyId,
        requestId: req.requestId, isAppointed, rpMayCheck: status.rpMayCheck, rights, duty,
      };
      req.actor = actor;
    }
    return true;
  }

  private async identify(req: { header(name: string): string | undefined }): Promise<AppUser> {
    const token = bearerToken(req);
    if (token) {
      if (!this.verifier) throw new UnauthorizedException('Sign-in is not configured on this server.');
      let sub: string;
      try {
        ({ sub } = await this.verifier.verify(token));
      } catch {
        throw new UnauthorizedException('Your session has expired or is not valid. Sign in again.');
      }
      const user = await this.prisma.appUser.findUnique({ where: { cognitoSub: sub } });
      if (!user) throw new ForbiddenException('You are signed in, but your account has not been set up in AG Insolvency yet.');
      return user;
    }

    const email = req.header('x-user-email');
    if (email && devHeaderAllowed()) {
      const user = await this.prisma.appUser.findUnique({ where: { email: email.toLowerCase() } });
      if (!user) throw new UnauthorizedException(`No user is registered with the email ${email}.`);
      return user;
    }
    throw new UnauthorizedException('Sign in to continue.');
  }
}

@Global()
@Module({
  providers: [AuthGuard, { provide: TOKEN_VERIFIER, useFactory: cognitoVerifierFromEnv }],
  exports: [AuthGuard, TOKEN_VERIFIER],
})
export class AuthModule {}
