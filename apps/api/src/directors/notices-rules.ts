/**
 * "My notices and papers" for a suspended director (case study VRC, section 6.1, need 1): one list of
 * the CoC notices, agendas, papers and minutes they received, and the documents shared with them,
 * with when each arrived, whether they have opened it and whether they have acknowledged it.
 * Pure: the rows come from the existing meetings, minutes and documents; nothing is copied.
 *
 * A new version of a paper or document is a new item (it is unread again); an acknowledgement is
 * for one version only.
 */

export type NoticeKind = 'COC_NOTICE' | 'COC_PAPER' | 'MINUTES' | 'DOCUMENT';

export const NOTICE_KIND_LABEL: Record<NoticeKind, string> = {
  COC_NOTICE: 'CoC notice and agenda',
  COC_PAPER: 'Paper for a CoC meeting',
  MINUTES: 'Minutes of a CoC meeting',
  DOCUMENT: 'Document shared with you',
};

export interface MeetingSource {
  id: string;
  seq: number;
  title: string;
  scheduledAt: Date;
  notices: {
    id: string;
    versionNo: number;
    status: string;
    issuedAt: Date | null;
    items: { seq: number; title: string }[];
    papers: { documentId: string; versionNo: number; title: string }[];
  }[];
  minutes: { id: string; versionNo: number; status: string; circulatedAt: Date | null; authenticatedAt: Date | null }[];
}

export interface DocumentSource {
  id: string;
  title: string;
  category: string;
  audience: string;
  createdById: string;
  latest: { versionNo: number; createdAt: Date } | null;
  /** For the directors' room: when it was sent to this person, and whether they marked it reviewed. */
  share?: { createdAt: Date; reviewedAt: Date | null; message: string | null } | null;
}

export interface Receipt { itemKind: string; itemId: string; itemVersion: number; readAt: Date | null; acknowledgedAt: Date | null }

export interface NoticeItem {
  key: string;
  kind: NoticeKind;
  kindLabel: string;
  itemId: string;
  version: number;
  title: string;
  detail: string;
  arrivedAt: string;
  /** Where to open it: a meeting, or a document version. */
  meetingId: string | null;
  documentId: string | null;
  documentVersion: number | null;
  read: boolean;
  readAt: string | null;
  acknowledgedAt: string | null;
  /** A notice that has been replaced by a later version (kept, as received). */
  superseded: boolean;
}

export const receiptKey = (kind: string, itemId: string, version: number) => `${kind}|${itemId}|${version}`;

const MINUTES_SEEN = ['CIRCULATED', 'AUTHENTICATED', 'LOCKED', 'SUPERSEDED'];

export function noticeList(input: { meetings: MeetingSource[]; documents: DocumentSource[]; receipts: Receipt[]; me: string }): { items: NoticeItem[]; unread: number; unacknowledged: number } {
  const receipts = new Map(input.receipts.map((r) => [receiptKey(r.itemKind, r.itemId, r.itemVersion), r]));
  const out: NoticeItem[] = [];
  const papersSeen = new Set<string>();
  const push = (x: Omit<NoticeItem, 'key' | 'kindLabel' | 'read' | 'readAt' | 'acknowledgedAt'>, alsoRead?: Date | null) => {
    const key = receiptKey(x.kind, x.itemId, x.version);
    const r = receipts.get(key);
    const readAt = r?.readAt ?? r?.acknowledgedAt ?? alsoRead ?? null;
    out.push({ ...x, key, kindLabel: NOTICE_KIND_LABEL[x.kind], read: readAt !== null, readAt: readAt?.toISOString() ?? null, acknowledgedAt: r?.acknowledgedAt?.toISOString() ?? null });
  };

  for (const m of input.meetings) {
    const issued = m.notices.filter((n) => n.issuedAt && (n.status === 'ISSUED' || n.status === 'SUPERSEDED')).sort((a, b) => a.versionNo - b.versionNo);
    for (const n of issued) {
      push({
        kind: 'COC_NOTICE', itemId: n.id, version: n.versionNo, meetingId: m.id, documentId: null, documentVersion: null, superseded: n.status === 'SUPERSEDED',
        title: `Notice of CoC meeting ${m.seq}: ${m.title}${n.versionNo > 1 ? ` (version ${n.versionNo})` : ''}`,
        detail: `Meeting on ${m.scheduledAt.toISOString()}. Agenda: ${n.items.length} item${n.items.length === 1 ? '' : 's'}${n.items.length ? ` (${n.items.slice(0, 3).map((i) => i.title).join('; ')}${n.items.length > 3 ? '; …' : ''})` : ''}. Papers: ${n.papers.length}.`,
        arrivedAt: n.issuedAt!.toISOString(),
      });
      for (const p of n.papers) {
        const k = `${p.documentId}|${p.versionNo}`;
        if (papersSeen.has(k)) continue;
        papersSeen.add(k);
        push({ kind: 'COC_PAPER', itemId: p.documentId, version: p.versionNo, meetingId: m.id, documentId: p.documentId, documentVersion: p.versionNo, superseded: false, title: p.title, detail: `With the notice of CoC meeting ${m.seq} (${m.title}).`, arrivedAt: n.issuedAt!.toISOString() });
      }
    }
    for (const v of m.minutes) {
      if (!MINUTES_SEEN.includes(v.status) || !v.circulatedAt) continue;
      push({
        kind: 'MINUTES', itemId: v.id, version: v.versionNo, meetingId: m.id, documentId: null, documentVersion: null, superseded: v.status === 'SUPERSEDED',
        title: `Minutes of CoC meeting ${m.seq}: ${m.title}${v.versionNo > 1 ? ` (version ${v.versionNo})` : ''}`,
        detail: v.status === 'CIRCULATED' ? 'Draft circulated for comments.' : v.status === 'SUPERSEDED' ? 'Replaced by a corrected version.' : `Authenticated${v.authenticatedAt ? ` on ${v.authenticatedAt.toISOString().slice(0, 10)}` : ''}.`,
        arrivedAt: v.circulatedAt.toISOString(),
      });
    }
  }

  for (const d of input.documents) {
    if (!d.latest || d.createdById === input.me) continue;
    if (papersSeen.has(`${d.id}|${d.latest.versionNo}`)) continue;
    const room = d.audience === 'DIRECTORS';
    const arrived = room && d.share ? (d.share.createdAt > d.latest.createdAt ? d.share.createdAt : d.latest.createdAt) : d.latest.createdAt;
    push({
      kind: 'DOCUMENT', itemId: d.id, version: d.latest.versionNo, meetingId: null, documentId: d.id, documentVersion: d.latest.versionNo, superseded: false,
      title: d.title + (d.latest.versionNo > 1 ? ` (version ${d.latest.versionNo})` : ''),
      detail: room ? `Directors' room${d.share?.message ? `: "${d.share.message}"` : ''}.` : `${d.category.replace(/_/g, ' ').toLowerCase()} · ${AUDIENCE_LINE[d.audience] ?? 'shared on the case'}.`,
      arrivedAt: arrived.toISOString(),
    }, room ? d.share?.reviewedAt ?? null : null);
  }

  // Newest first; a notice stays ahead of its papers (the sort is stable).
  out.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt));
  return { items: out, unread: out.filter((i) => !i.read && !i.superseded).length, unacknowledged: out.filter((i) => !i.acknowledgedAt && !i.superseded).length };
}

const AUDIENCE_LINE: Record<string, string> = {
  PARTICIPANTS: 'shared with everyone on the case',
  PARTY: 'shared with you',
};

/** Whether an item key a director sends back names something in their list. */
export function findItem(items: NoticeItem[], kind: string, itemId: string, version: number): NoticeItem | undefined {
  return items.find((i) => i.kind === kind && i.itemId === itemId && i.version === version);
}
