import { Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { writeAudit } from '../audit/audit';
import { CaseActor, CurrentActor, requireCap } from '../auth/actor';
import { AuthGuard } from '../auth/auth.guard';
import { parse, refuseIf, Uuid } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';

/** The built-in sections of the corporate debtor's profile, in order; the RP may add more. */
export const BUILT_IN_SECTIONS: { key: string; title: string; seq: number; audience: 'TEAM' | 'PARTICIPANTS' | 'RESOLUTION_APPLICANTS'; columns?: string[]; hint: string }[] = [
  { key: 'BACKGROUND', title: 'Background', seq: 10, audience: 'PARTICIPANTS', hint: 'The company, its business, locations, group, how it came into insolvency.' },
  { key: 'IM', title: 'Information Memorandum', seq: 20, audience: 'RESOLUTION_APPLICANTS', hint: 'Prepared by the RP (reg. 36); shared with prospective resolution applicants after the confidentiality undertaking. Attach the IM document; keep a short summary here.' },
  { key: 'DIRECTORS', title: 'Directors and key managerial personnel', seq: 30, audience: 'TEAM', columns: ['Name', 'DIN', 'Designation', 'Appointed on', 'Status'], hint: 'From the MCA master data; suspended from commencement.' },
  { key: 'SHP', title: 'Shareholding pattern', seq: 40, audience: 'TEAM', columns: ['Shareholder', 'Class', 'Shares', '%', 'Related party'], hint: 'As on the commencement date, from the register of members / MGT-7.' },
];

const AUDIENCES = ['TEAM', 'PARTICIPANTS', 'RESOLUTION_APPLICANTS'] as const;
const Table = z.object({ columns: z.array(z.string().trim().max(60)).min(1).max(12), rows: z.array(z.array(z.string().trim().max(300)).max(12)).max(500) }).strict();
const SaveSection = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  body: z.string().max(50_000).optional(),
  audience: z.enum(AUDIENCES).optional(),
  table: Table.nullable().optional(),
  documentIds: z.array(Uuid).max(100).optional(),
}).strict();
const NewSection = z.object({ title: z.string().trim().min(2).max(120), audience: z.enum(AUDIENCES).default('TEAM'), withTable: z.array(z.string().trim().max(60)).max(12).optional() }).strict();

const FOLDERS = ['RP_OFFICE', 'DIRECTORS', 'OPERATIONAL_CREDITORS', 'FINANCIAL_CREDITORS', 'ADVOCATES', 'RESOLUTION_APPLICANTS', 'OTHERS'] as const;
export const FOLDER_LABEL: Record<(typeof FOLDERS)[number], string> = {
  RP_OFFICE: 'RP and office', DIRECTORS: 'Directors (suspended)', OPERATIONAL_CREDITORS: 'Operational creditors', FINANCIAL_CREDITORS: 'Financial creditors', ADVOCATES: 'Advocates', RESOLUTION_APPLICANTS: 'Resolution applicants', OTHERS: 'Others',
};
const Contact = z.object({
  folder: z.enum(FOLDERS), name: z.string().trim().min(2).max(200), organisation: z.string().trim().max(200).nullable().optional(), designation: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email().max(200).nullable().optional().or(z.literal('').transform(() => null)), phone: z.string().trim().max(40).nullable().optional(), address: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(), partyId: Uuid.nullable().optional(), shared: z.boolean().optional(),
}).strict();
const MyCard = z.object({
  name: z.string().trim().min(2).max(200), organisation: z.string().trim().max(200).nullable().optional(), designation: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().min(6, 'Enter a mobile number.').max(40), email: z.string().trim().email().max(200), address: z.string().trim().min(5, 'Enter an address.').max(500),
}).strict();

type Folder = (typeof FOLDERS)[number];
/** The directory folder a person's own card goes in, from the capacity they act in. */
export function folderFor(capacity: string): Folder {
  switch (capacity) {
    case 'IRP': case 'RP': case 'LIQUIDATOR': case 'COORDINATOR': return 'RP_OFFICE';
    case 'SUSPENDED_DIRECTOR': return 'DIRECTORS';
    case 'FINANCIAL_CREDITOR': return 'FINANCIAL_CREDITORS';
    case 'OPERATIONAL_CREDITOR': return 'OPERATIONAL_CREDITORS';
    case 'COUNSEL': return 'ADVOCATES';
    case 'RESOLUTION_APPLICANT': return 'RESOLUTION_APPLICANTS';
    default: return 'OTHERS';
  }
}
/** Folders of the directory a capacity may see. Directors and advocates do not see resolution applicants;
 *  a resolution applicant sees only the RP and office (bidders do not get creditors' or rivals' details). */
export function directoryFolders(capacity: string): Folder[] {
  if (capacity === 'RESOLUTION_APPLICANT') return ['RP_OFFICE'];
  if (capacity === 'SUSPENDED_DIRECTOR' || capacity === 'COUNSEL') return FOLDERS.filter((f) => f !== 'RESOLUTION_APPLICANTS');
  return [...FOLDERS];
}

const team = (a: CaseActor) => a.isAppointed || a.capacity === 'COORDINATOR';
function requireEditor(actor: CaseActor) {
  if (!(actor.isAppointed || actor.rights.maker.includes('CASE'))) throw new ForbiddenException({ code: 'NO_MAKER_RIGHT', message: 'You do not keep the corporate profile or contacts on this case. The appointed professional sets this on the Team tab.' });
}
const slug = (t: string) => `CUSTOM-${t.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'SECTION'}`;

/**
 * Corporate: the corporate debtor's profile in sections (background, Information Memorandum,
 * directors, shareholding pattern, and any the RP adds), each with text, a table and documents, and
 * its own audience. The IM is shared with prospective resolution applicants. Contacts: the people
 * the team deals with, in folders, for the team only.
 */
@Controller('cases/:caseId')
@UseGuards(AuthGuard)
export class CorporateController {
  constructor(private readonly prisma: PrismaService) {}

  private visible(actor: CaseActor, audience: string) {
    if (team(actor)) return true;
    if (audience === 'PARTICIPANTS') return true;
    if (audience === 'RESOLUTION_APPLICANTS') return actor.capacity === 'RESOLUTION_APPLICANT';
    return false;
  }

  @Get('corporate')
  async sections(@CurrentActor() actor: CaseActor) {
    requireCap(actor, 'CASE_VIEW');
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const stored = await tx.corporateSection.findMany({ where: { caseId: actor.caseId }, orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }] });
      const byKey = new Map(stored.map((s) => [s.key, s]));
      const all = [
        ...BUILT_IN_SECTIONS.map((b) => { const s = byKey.get(b.key); return { key: b.key, title: s?.title ?? b.title, seq: b.seq, audience: s?.audience ?? b.audience, body: s?.body ?? '', table: s?.table ?? (b.columns ? { columns: b.columns, rows: [] } : null), documentIds: s?.documentIds ?? [], hint: b.hint, builtIn: true, updatedAt: s?.updatedAt ?? null }; }),
        ...stored.filter((s) => !BUILT_IN_SECTIONS.some((b) => b.key === s.key)).map((s) => ({ key: s.key, title: s.title, seq: s.seq, audience: s.audience, body: s.body, table: s.table, documentIds: s.documentIds ?? [], hint: null as string | null, builtIn: false, updatedAt: s.updatedAt })),
      ].filter((s) => this.visible(actor, s.audience));
      const docIds = all.flatMap((s) => (s.documentIds as string[]) ?? []);
      const docs = docIds.length ? await tx.document.findMany({ where: { id: { in: docIds }, caseId: actor.caseId }, select: { id: true, title: true, category: true, audience: true, partyId: true } }) : [];
      return { sections: all.map((s) => ({ ...s, documents: docs.filter((d) => ((s.documentIds as string[]) ?? []).includes(d.id)).map((d) => ({ id: d.id, title: d.title, category: d.category })) })), canEdit: actor.isAppointed || actor.rights.maker.includes('CASE'), audiences: AUDIENCES };
    });
  }

  @Post('corporate')
  async addSection(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireEditor(actor);
    const b = parse(NewSection, body);
    const key = slug(b.title);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      if (BUILT_IN_SECTIONS.some((x) => x.key === key) || (await tx.corporateSection.findUnique({ where: { caseId_key: { caseId: actor.caseId, key } } }))) throw new ConflictException({ code: 'SECTION_EXISTS', message: 'A section with this name already exists.' });
      const last = await tx.corporateSection.aggregate({ where: { caseId: actor.caseId }, _max: { seq: true } });
      const s = await tx.corporateSection.create({ data: { caseId: actor.caseId, key, title: b.title, seq: Math.max(100, (last._max.seq ?? 0) + 10), audience: b.audience, table: b.withTable?.length ? { columns: b.withTable, rows: [] } : Prisma.JsonNull, updatedById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CORPORATE_SECTION_ADDED', entityType: 'CorporateSection', entityId: s.id, details: { key, title: b.title, audience: b.audience }, correlationId: actor.requestId });
      return { key };
    });
  }

  @Post('corporate/:key')
  async saveSection(@CurrentActor() actor: CaseActor, @Param('key') key: string, @Body() body: unknown) {
    requireEditor(actor);
    const b = parse(SaveSection, body);
    const builtIn = BUILT_IN_SECTIONS.find((x) => x.key === key);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const existing = await tx.corporateSection.findUnique({ where: { caseId_key: { caseId: actor.caseId, key } } });
      if (!existing && !builtIn) throw new NotFoundException('No such section.');
      if (b.documentIds?.length) {
        const n = await tx.document.count({ where: { id: { in: b.documentIds }, caseId: actor.caseId } });
        if (n !== b.documentIds.length) refuseIf(['One of the documents is not on this case.']);
      }
      const audience = b.audience ?? existing?.audience ?? builtIn!.audience;
      const data = { title: b.title ?? existing?.title ?? builtIn!.title, body: b.body ?? existing?.body ?? '', audience, table: b.table === undefined ? undefined : b.table === null ? Prisma.JsonNull : (b.table as unknown as Prisma.InputJsonValue), documentIds: b.documentIds === undefined ? undefined : (b.documentIds as unknown as Prisma.InputJsonValue), updatedById: actor.userId };
      const s = existing
        ? await tx.corporateSection.update({ where: { id: existing.id }, data })
        : await tx.corporateSection.create({ data: { caseId: actor.caseId, key, seq: builtIn!.seq, ...data, table: data.table === undefined ? (builtIn!.columns ? { columns: builtIn!.columns, rows: [] } : Prisma.JsonNull) : data.table, documentIds: data.documentIds ?? [] } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CORPORATE_SECTION_SAVED', entityType: 'CorporateSection', entityId: s.id, details: JSON.parse(JSON.stringify({ key, audience, bodyLength: s.body.length, rows: (s.table as { rows?: unknown[] } | null)?.rows?.length ?? 0, documents: (s.documentIds as string[] | null)?.length ?? 0 })), correlationId: actor.requestId });
      return { key, updatedAt: s.updatedAt };
    });
  }

  // ---- Contacts ----

  @Get('contacts')
  async contacts(@CurrentActor() actor: CaseActor) {
    if (!team(actor)) throw new ForbiddenException({ code: 'TEAM_ONLY', message: "Contacts are kept by the professional's team." });
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const rows = await tx.caseContact.findMany({ where: { caseId: actor.caseId }, orderBy: [{ folder: 'asc' }, { name: 'asc' }] });
      const parties = await tx.party.findMany({ where: { caseId: actor.caseId }, select: { id: true, name: true, kind: true } });
      return { folders: FOLDERS.map((f) => ({ key: f, label: FOLDER_LABEL[f], count: rows.filter((r) => r.folder === f).length })), contacts: rows, parties, canEdit: actor.isAppointed || actor.rights.maker.includes('CASE') };
    });
  }

  @Post('contacts')
  async addContact(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    requireEditor(actor);
    const b = parse(Contact, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const c = await tx.caseContact.create({ data: { caseId: actor.caseId, folder: b.folder, name: b.name, organisation: b.organisation ?? null, designation: b.designation ?? null, email: b.email ?? null, phone: b.phone ?? null, address: b.address ?? null, notes: b.notes ?? null, partyId: b.partyId ?? null, shared: b.shared ?? b.folder === 'RP_OFFICE', createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CONTACT_ADDED', entityType: 'CaseContact', entityId: c.id, details: { folder: b.folder, name: b.name }, correlationId: actor.requestId });
      return { id: c.id };
    });
  }

  @Post('contacts/:id')
  async editContact(@CurrentActor() actor: CaseActor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    requireEditor(actor);
    const b = parse(Contact, body);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const r = await tx.caseContact.updateMany({ where: { id, caseId: actor.caseId }, data: { folder: b.folder, name: b.name, organisation: b.organisation ?? null, designation: b.designation ?? null, email: b.email ?? null, phone: b.phone ?? null, address: b.address ?? null, notes: b.notes ?? null, partyId: b.partyId ?? null, ...(b.shared === undefined ? {} : { shared: b.shared }) } });
      if (r.count !== 1) throw new NotFoundException('No such contact.');
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: 'CONTACT_EDITED', entityType: 'CaseContact', entityId: id, details: { folder: b.folder, name: b.name }, correlationId: actor.requestId });
      return { ok: true };
    });
  }

  // ---- Directory: the contacts every login on the case sees ----

  @Get('directory')
  async directory(@CurrentActor() actor: CaseActor) {
    const folders = directoryFolders(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const rows = await tx.caseContact.findMany({
        where: { caseId: actor.caseId, folder: { in: folders }, OR: [{ shared: true }, { userId: { not: null } }] },
        orderBy: [{ folder: 'asc' }, { name: 'asc' }],
        select: { id: true, folder: true, name: true, organisation: true, designation: true, email: true, phone: true, address: true, userId: true },
      });
      const mine = await tx.caseContact.findFirst({ where: { caseId: actor.caseId, userId: actor.userId }, select: { name: true, organisation: true, designation: true, email: true, phone: true, address: true } });
      return {
        folders: folders.map((f) => ({ key: f, label: FOLDER_LABEL[f], count: rows.filter((r) => r.folder === f).length })),
        contacts: rows.map(({ userId, ...r }) => ({ ...r, self: userId !== null, isMe: userId === actor.userId })),
        myFolder: folderFor(actor.capacity), myFolderLabel: FOLDER_LABEL[folderFor(actor.capacity)],
        mine: mine ?? { name: actor.name, organisation: null, designation: null, email: actor.email, phone: null, address: null },
        hasCard: mine !== null,
        note: actor.capacity === 'RESOLUTION_APPLICANT' ? 'You see the RP and the RP\'s office.' : (actor.capacity === 'SUSPENDED_DIRECTOR' || actor.capacity === 'COUNSEL') ? 'Resolution applicants\' details are not shown to directors and advocates.' : null,
      };
    });
  }

  @Post('directory/me')
  async saveMyCard(@CurrentActor() actor: CaseActor, @Body() body: unknown) {
    const b = parse(MyCard, body);
    const folder = folderFor(actor.capacity);
    return this.prisma.withCase(actor.caseId, async (tx) => {
      const data = { name: b.name, organisation: b.organisation || null, designation: b.designation || null, email: b.email, phone: b.phone, address: b.address, folder, partyId: actor.representedPartyId, shared: true };
      const existing = await tx.caseContact.findFirst({ where: { caseId: actor.caseId, userId: actor.userId }, select: { id: true } });
      const c = existing
        ? await tx.caseContact.update({ where: { id: existing.id }, data })
        : await tx.caseContact.create({ data: { ...data, caseId: actor.caseId, userId: actor.userId, createdById: actor.userId } });
      await writeAudit(tx, { caseId: actor.caseId, actorId: actor.userId, capacity: actor.capacity, action: existing ? 'MY_CONTACT_EDITED' : 'MY_CONTACT_ADDED', entityType: 'CaseContact', entityId: c.id, details: { folder }, correlationId: actor.requestId });
      return { id: c.id };
    });
  }
}

@Module({ controllers: [CorporateController] })
export class CorporateModule {}
