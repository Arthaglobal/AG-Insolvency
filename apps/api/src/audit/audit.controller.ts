import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { verifyChain } from './chain';

/** The case's audit trail and a check that its hash chain is intact (restricted: AUDIT_VIEW). */
@Controller('cases/:caseId/audit')
@UseGuards(AuthGuard)
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'AUDIT_VIEW');
    const events = await this.prisma.withCase(actor.caseId, (tx) => tx.auditEvent.findMany({ where: { caseId: actor.caseId }, orderBy: { seq: 'asc' } }));
    const users = await this.prisma.appUser.findMany({ where: { id: { in: [...new Set(events.map((e) => e.actorId).filter((x): x is string => !!x))] } }, select: { id: true, fullName: true } });
    const name = new Map(users.map((u) => [u.id, u.fullName]));
    return {
      chain: verifyChain(events),
      events: events.slice(-300).reverse().map((e) => ({ seq: e.seq, at: e.at, actor: e.actorId ? name.get(e.actorId) ?? e.actorId : null, capacity: e.capacity, action: e.action, entityType: e.entityType, entityId: e.entityId, details: e.details, hash: e.hash })),
    };
  }
}

@Module({ controllers: [AuditController] })
export class AuditModule {}
