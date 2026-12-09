import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { TEAM } from '../access/capacities';
import { writeAudit } from '../audit/audit';
import { assertAreaHasChecker, CaseActor, CurrentActor, requireApproval, requireCap, requireCheck } from '../auth/actor';
import { caseTeam } from '../access/team';
import { AuthGuard } from '../auth/auth.guard';
import { fromScaled } from '../common/decimal';
import { DateOnly, parse } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { packFor } from './packs';
import { checkRegister } from './register-rules';

const MAX_CSV = 2 * 1024 * 1024;
const Import = z.object({
  fileName: z.string().trim().min(1).max(200),
  csv: z.string().min(1).max(MAX_CSV, 'The file is larger than 2 MB.'),
  effectiveAt: DateOnly,
}).strict();
const Preview = Import.pick({ csv: true }).strict();

/**
 * The creditor register (SC-03, COC-01): import a CSV, see every finding before saving, and have the
 * appointed professional approve a version. Approving a new version never changes a register
 * already pinned to a notice or a vote.
 */
@Controller('cases/:caseId/creditor-registers')
@UseGuards(AuthGuard)
export class RegisterController {
  constructor(private readonly prisma: PrismaService) {}

  private async pack(caseId: string) {
    const c = await this.prisma.withCase(caseId, (tx) => tx.insolvencyCase.findUniqueOrThrow({ where: { id: caseId }, select: { route: true } }));
    const choice = packFor(c.route, new Date());
    if (!choice.ok) throw new ConflictException({ code: `RULE_PACK_${choice.reason}`, message: choice.message });
    return choice;
  }

  @Post('preview')
  async preview(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'REGISTER');
    const { csv } = parse(Preview, body);
    const { pack, note } = await this.pack(actor.caseId);
    const r = checkRegister(csv, pack);
    return { ...r, lines: r.lines.map(view), rulePack: { id: pack.id, version: pack.version, status: pack.status, note } };
  }

  /** Saves a checked version as a draft, with its findings. Errors are kept and block approval. */
  @Post('import')
  async import(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireCap(actor, 'COC_PREPARE', 'REGISTER');
    const b = parse(Import, body);
    const { pack } = await this.pack(actor.caseId);
    const r = checkRegister(b.csv, pack);
    if (!r.lines.length) throw new BadRequestException({ code: 'REGISTER_EMPTY', message: r.issues.map((i) => i.message).join(' ') || 'No lines could be read.' });
    const sourceHash = createHash('sha256').update(b.csv, 'utf8').digest('hex');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      assertAreaHasChecker(await caseTeam(tx, actor.caseId), actor.userId, 'REGISTER');
      const last = await tx.creditorRegisterVersion.findFirst({ where: { caseId: actor.caseId }, orderBy: { versionNo: 'desc' }, select: { versionNo: true } });
      const v = await tx.creditorRegisterVersion.create({
        data: {
          caseId: actor.caseId, versionNo: (last?.versionNo ?? 0) + 1, sourceFileName: b.fileName, sourceHash, effectiveAt: new Date(`${b.effectiveAt}T00:00:00Z`),
          totals: r.totals, issues: JSON.parse(JSON.stringify(r.issues)), uploadedById: actor.userId,
        },
      });
      await tx.creditorEntitlement.createMany({
        data: r.lines.map((l) => ({
          registerVersionId: v.id, caseId: actor.caseId, line: l.line, partyRef: l.partyRef, partyName: l.partyName, category: l.category, relatedParty: l.relatedParty,
          email: l.email, admittedAmount: l.admittedAmount === null ? null : fromScaled(l.admittedAmount), votingShare: fromScaled(l.votingShare), votes: l.votes, evidenceRef: l.evidenceRef,
        })),
      });
      await writeAudit(tx, {
        caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'REGISTER_IMPORTED', entityType: 'CreditorRegisterVersion', entityId: v.id,
        details: { versionNo: v.versionNo, sourceHash, fileName: b.fileName, lines: r.lines.length, errors: r.issues.filter((i) => i.severity === 'ERROR').length, totals: r.totals, rulePack: `${pack.id} v${pack.version}` },
        correlationId: actor.requestId,
      });
      return { id: v.id, versionNo: v.versionNo, approvable: r.approvable, issues: r.issues, totals: r.totals };
    });
  }

  /** A checker (not the person who imported it) checks a draft version before it goes to the appointed professional. */
  @Post(':id/check')
  async check(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.creditorRegisterVersion.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such register version on this case.');
      requireCheck(actor, 'REGISTER', v.uploadedById);
      if (v.status !== 'DRAFT' || v.checkedById) throw new ConflictException({ code: 'REGISTER_NOT_AWAITING_CHECK', message: 'This version is not waiting to be checked.' });
      const errors = (v.issues as { severity: string }[]).filter((i) => i.severity === 'ERROR');
      if (errors.length) throw new ConflictException({ code: 'REGISTER_HAS_ERRORS', message: `This version has ${errors.length} error(s). The maker must correct the file and import it again.` });
      await tx.creditorRegisterVersion.update({ where: { id }, data: { checkedById: actor.userId, checkedAt: new Date() } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'REGISTER_CHECKED', entityType: 'CreditorRegisterVersion', entityId: id, details: { versionNo: v.versionNo, sourceHash: v.sourceHash }, correlationId: actor.requestId });
      return { checked: true };
    });
  }

  /** The appointed professional approves a checked version. Earlier approved versions become superseded (kept). */
  @Post(':id/approve')
  async approve(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'COC_APPROVE');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.creditorRegisterVersion.findFirst({ where: { id, caseId: actor.caseId } });
      if (!v) throw new NotFoundException('No such register version on this case.');
      if (v.status !== 'DRAFT') throw new ConflictException({ code: 'REGISTER_NOT_DRAFT', message: `This version is already ${v.status.toLowerCase()}.` });
      requireApproval(actor, { makerId: v.uploadedById, checkedById: v.checkedById });
      const errors = (v.issues as { severity: string }[]).filter((i) => i.severity === 'ERROR');
      if (errors.length) throw new ConflictException({ code: 'REGISTER_HAS_ERRORS', message: `This version has ${errors.length} error(s). Correct the file and import it again.` });
      await tx.creditorRegisterVersion.updateMany({ where: { caseId: actor.caseId, status: 'APPROVED' }, data: { status: 'SUPERSEDED' } });
      const r = await tx.creditorRegisterVersion.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'APPROVED', approvedById: actor.userId, approvedAt: new Date() } });
      if (r.count !== 1) throw new ConflictException('This version was already decided.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'REGISTER_APPROVED', entityType: 'CreditorRegisterVersion', entityId: id, details: { versionNo: v.versionNo, sourceHash: v.sourceHash }, correlationId: actor.requestId });
      return { status: 'APPROVED' };
    });
  }

  @Get()
  async list(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'COC_PREPARE');
    return this.prisma.withCase(actor.caseId, (tx) => tx.creditorRegisterVersion.findMany({
      where: { caseId: actor.caseId }, orderBy: { versionNo: 'desc' },
      select: { id: true, versionNo: true, sourceFileName: true, sourceHash: true, status: true, effectiveAt: true, totals: true, issues: true, uploadedById: true, checkedById: true, checkedAt: true, approvedById: true, approvedAt: true, createdAt: true },
    }));
  }

  /** Lines of a version. The team sees all lines; a creditor sees only its own lines and the totals. */
  @Get(':id')
  async lines(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string) {
    requireCap(actor, 'CASE_VIEW');
    const team = TEAM.includes(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const v = await tx.creditorRegisterVersion.findFirst({ where: { id, caseId: actor.caseId, ...(team ? {} : { status: { not: 'DRAFT' } }) } });
      if (!v) throw new NotFoundException('No such register version on this case.');
      const rows = await tx.creditorEntitlement.findMany({ where: { registerVersionId: id, ...(team ? {} : { email: actor.email }) }, orderBy: { line: 'asc' } });
      return {
        id: v.id, versionNo: v.versionNo, status: v.status, effectiveAt: v.effectiveAt, totals: v.totals, issues: team ? v.issues : [],
        lines: rows.map((r) => ({ id: r.id, line: r.line, partyRef: r.partyRef, partyName: r.partyName, category: r.category, relatedParty: r.relatedParty, email: r.email, admittedAmount: r.admittedAmount?.toString() ?? null, votingShare: r.votingShare.toString(), votes: r.votes, evidenceRef: team ? r.evidenceRef : null })),
      };
    });
  }
}

function view(l: ReturnType<typeof checkRegister>['lines'][number]) {
  return { ...l, admittedAmount: l.admittedAmount === null ? null : fromScaled(l.admittedAmount), votingShare: fromScaled(l.votingShare) };
}
