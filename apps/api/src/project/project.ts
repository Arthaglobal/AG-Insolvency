import { Body, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnApplicationBootstrap, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AppUser } from '@prisma/client';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { CurrentUser } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';

export const STATUSES = ['NEW', 'BACKLOG', 'IN_PROGRESS', 'WAITING_VENKAT', 'DONE', 'DROPPED'] as const;
export const STATUS_LABEL: Record<string, string> = { NEW: 'New request', BACKLOG: 'To do', IN_PROGRESS: 'In progress', WAITING_VENKAT: 'Waiting for Venkat', DONE: 'Done', DROPPED: 'Dropped' };
const KINDS = ['FEATURE', 'FIX', 'REVIEW', 'DECISION', 'CHORE'] as const;

interface PlanItem { key: string; title: string; milestone?: string | null; status: string; area?: string | null; kind?: string; priority?: string; owner?: string; detail?: string | null; doneOn?: string | null; rev: number }
interface Plan { updated: string; milestones: { key: string; title: string; goal: string; target: string }[]; items: PlanItem[]; risks: { key: string; title: string; impact: string; mitigation: string }[]; log: { date: string; text: string }[] }

const NewItem = z.object({ title: z.string().trim().min(3).max(300), detail: z.string().trim().max(4000).optional(), kind: z.enum(KINDS).default('FEATURE'), priority: z.enum(['P1', 'P2', 'P3']).default('P2') }).strict();
const EditItem = z.object({ status: z.enum(STATUSES).optional(), priority: z.enum(['P1', 'P2', 'P3']).optional() }).strict();
const NewNote = z.object({ body: z.string().trim().min(1).max(4000) }).strict();

/** docs/project/plan.json, from the API's folder (apps/api) or the repository root. */
async function readPlan(): Promise<Plan | null> {
  for (const p of [join(process.cwd(), '..', '..', 'docs', 'project', 'plan.json'), join(process.cwd(), 'docs', 'project', 'plan.json')]) {
    try { return JSON.parse(await fs.readFile(p, 'utf8')) as Plan; } catch { /* try the next */ }
  }
  return null;
}

/**
 * Project Manager for building AG Insolvency: milestones, the backlog by status, what waits for
 * Venkat, risks and the change log. Claude keeps the plan file; Venkat adds requests, moves items
 * and writes notes here. For the practice's administrators and the platform administrator.
 */
@Injectable()
export class ProjectSync implements OnApplicationBootstrap {
  private readonly log = new Logger('ProjectManager');
  constructor(private readonly prisma: PrismaService) {}
  async onApplicationBootstrap() { await this.sync().catch((e) => this.log.warn(`Project plan not loaded: ${e instanceof Error ? e.message : e}`)); }

  async sync() {
    const plan = await readPlan();
    if (!plan) return 0;
    let n = 0;
    for (const it of plan.items) {
      const data = { title: it.title, milestone: it.milestone ?? null, status: it.status, area: it.area ?? null, kind: it.kind ?? 'FEATURE', priority: it.priority ?? 'P2', owner: it.owner ?? 'CLAUDE', detail: it.detail ?? null, doneOn: it.doneOn ? new Date(`${it.doneOn}T00:00:00Z`) : null, fileRev: it.rev };
      const cur = await this.prisma.projectItem.findUnique({ where: { key: it.key }, select: { fileRev: true } });
      if (!cur) { await this.prisma.projectItem.create({ data: { key: it.key, ...data } }); n++; }
      else if (it.rev > cur.fileRev) { await this.prisma.projectItem.update({ where: { key: it.key }, data }); n++; }
    }
    if (n) this.log.log(`Project plan: ${n} item(s) added or updated from plan.json.`);
    return n;
  }
}

@Controller('project')
@UseGuards(AuthGuard)
export class ProjectController {
  constructor(private readonly prisma: PrismaService, private readonly syncer: ProjectSync) {}

  private async allowed(user: AppUser) {
    if (user.platformRole === 'PLATFORM_ADMIN') return;
    const m = await this.prisma.orgMember.findFirst({ where: { userId: user.id, isAdmin: true, org: { kind: 'IP_PRACTICE' } } });
    if (!m) throw new ForbiddenException({ code: 'ADMIN_ONLY', message: "The Project Manager is for the practice's administrators." });
  }

  @Get()
  async overview(@CurrentUser() user: AppUser) {
    await this.allowed(user);
    await this.syncer.sync().catch(() => 0);
    const plan = await readPlan();
    const items = await this.prisma.projectItem.findMany({ orderBy: [{ priority: 'asc' }, { updatedAt: 'desc' }], include: { _count: { select: { notes: true } } } });
    const live = items.filter((i) => i.status !== 'DROPPED');
    const milestones = (plan?.milestones ?? []).map((m) => {
      const mine = live.filter((i) => i.milestone === m.key);
      const done = mine.filter((i) => i.status === 'DONE').length;
      return { ...m, total: mine.length, done, percent: mine.length ? Math.round((done / mine.length) * 100) : 0 };
    });
    return {
      updated: plan?.updated ?? null, statuses: STATUSES.map((s) => ({ key: s, label: STATUS_LABEL[s] })), milestones,
      items: items.map((i) => ({ id: i.id, key: i.key, title: i.title, milestone: i.milestone, status: i.status, area: i.area, kind: i.kind, priority: i.priority, owner: i.owner, detail: i.detail, doneOn: i.doneOn ? i.doneOn.toISOString().slice(0, 10) : null, updatedAt: i.updatedAt, notes: i._count.notes })),
      counts: Object.fromEntries(STATUSES.map((s) => [s, items.filter((i) => i.status === s).length])),
      risks: plan?.risks ?? [], log: plan?.log ?? [],
    };
  }

  /** Venkat asks for something: it lands as a new request for Claude to plan. */
  @Post('items')
  async add(@CurrentUser() user: AppUser, @Body() body: unknown) {
    await this.allowed(user);
    const b = parse(NewItem, body);
    const key = `req-${Date.now().toString(36)}`;
    const i = await this.prisma.projectItem.create({ data: { key, title: b.title, detail: b.detail ?? null, kind: b.kind, priority: b.priority, status: 'NEW', owner: 'CLAUDE', createdById: user.id } });
    return { id: i.id, key };
  }

  @Post('items/:id')
  async edit(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.allowed(user);
    const b = parse(EditItem, body);
    const r = await this.prisma.projectItem.updateMany({ where: { id }, data: { ...b, ...(b.status === 'DONE' ? { doneOn: new Date() } : {}) } });
    if (r.count !== 1) throw new NotFoundException('No such item.');
    return { ok: true };
  }

  @Get('items/:id/notes')
  async notes(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.allowed(user);
    return (await this.prisma.projectNote.findMany({ where: { itemId: id }, orderBy: { createdAt: 'asc' } })).map((n) => ({ id: n.id, authorName: n.authorName, body: n.body, createdAt: n.createdAt }));
  }

  @Post('items/:id/notes')
  async addNote(@CurrentUser() user: AppUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await this.allowed(user);
    const b = parse(NewNote, body);
    if (!(await this.prisma.projectItem.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('No such item.');
    const n = await this.prisma.projectNote.create({ data: { itemId: id, authorName: user.fullName, body: b.body } });
    return { id: n.id };
  }
}

@Module({ controllers: [ProjectController], providers: [ProjectSync] })
export class ProjectModule {}
