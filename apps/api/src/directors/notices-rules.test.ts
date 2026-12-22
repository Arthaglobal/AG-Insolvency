import { describe, expect, it } from 'vitest';
import { findItem, MeetingSource, noticeList } from './notices-rules';

const d = (s: string) => new Date(s);
const meeting = (over: Partial<MeetingSource> = {}): MeetingSource => ({
  id: 'm1', seq: 3, title: 'Third meeting', scheduledAt: d('2026-01-20T05:30:00Z'),
  notices: [
    { id: 'n1', versionNo: 1, status: 'SUPERSEDED', issuedAt: d('2026-01-10T06:00:00Z'), items: [{ seq: 1, title: 'Form G' }], papers: [{ documentId: 'p1', versionNo: 1, title: 'Draft Form G' }] },
    { id: 'n2', versionNo: 2, status: 'ISSUED', issuedAt: d('2026-01-12T06:00:00Z'), items: [{ seq: 1, title: 'Form G' }, { seq: 2, title: 'Valuers' }], papers: [{ documentId: 'p1', versionNo: 1, title: 'Draft Form G' }, { documentId: 'p2', versionNo: 1, title: 'Valuers note' }] },
    { id: 'n3', versionNo: 3, status: 'DRAFT', issuedAt: null, items: [], papers: [] },
  ],
  minutes: [
    { id: 'v1', versionNo: 1, status: 'AUTHENTICATED', circulatedAt: d('2026-01-25T06:00:00Z'), authenticatedAt: d('2026-01-28T06:00:00Z') },
    { id: 'v0', versionNo: 0, status: 'DRAFT', circulatedAt: null, authenticatedAt: null },
  ],
  ...over,
});

describe('my notices and papers', () => {
  it('lists issued notices, their papers once each, and circulated minutes, newest first', () => {
    const l = noticeList({ meetings: [meeting()], documents: [], receipts: [], me: 'u1' });
    expect(l.items.map((i) => `${i.kind}:${i.itemId}`)).toEqual(['MINUTES:v1', 'COC_NOTICE:n2', 'COC_PAPER:p2', 'COC_NOTICE:n1', 'COC_PAPER:p1']);
    expect(l.items.find((i) => i.itemId === 'n1')!.superseded).toBe(true);
    // The draft notice and draft minutes never reach the director.
    expect(l.items.some((i) => i.itemId === 'n3' || i.itemId === 'v0')).toBe(false);
    // Superseded notices are not counted as waiting.
    expect(l.unread).toBe(4);
  });

  it('shows read and acknowledged per version', () => {
    const l = noticeList({
      meetings: [meeting()], documents: [], me: 'u1',
      receipts: [{ itemKind: 'COC_NOTICE', itemId: 'n2', itemVersion: 2, readAt: d('2026-01-13T00:00:00Z'), acknowledgedAt: d('2026-01-13T00:00:00Z') }, { itemKind: 'COC_PAPER', itemId: 'p2', itemVersion: 1, readAt: d('2026-01-13T00:00:00Z'), acknowledgedAt: null }],
    });
    const n2 = l.items.find((i) => i.itemId === 'n2')!;
    expect(n2.read && n2.acknowledgedAt).toBeTruthy();
    expect(l.items.find((i) => i.itemId === 'p2')!.read).toBe(true);
    expect(l.unread).toBe(2);
    expect(l.unacknowledged).toBe(3);
  });

  it('adds shared documents, not the director\'s own, not the meeting papers again; a new version is unread', () => {
    const l = noticeList({
      meetings: [meeting()], me: 'u1',
      documents: [
        { id: 'p1', title: 'Draft Form G', category: 'EOI', audience: 'PARTICIPANTS', createdById: 'rp', latest: { versionNo: 1, createdAt: d('2026-01-09T00:00:00Z') } },
        { id: 'doc', title: 'Order on IA 12', category: 'ORDER', audience: 'PARTICIPANTS', createdById: 'rp', latest: { versionNo: 2, createdAt: d('2026-02-01T00:00:00Z') } },
        { id: 'mine', title: 'My letter', category: 'CORRESPONDENCE', audience: 'DIRECTORS', createdById: 'u1', latest: { versionNo: 1, createdAt: d('2026-02-02T00:00:00Z') } },
        { id: 'room', title: 'Note from Director E', category: 'OTHER', audience: 'DIRECTORS', createdById: 'u2', latest: { versionNo: 1, createdAt: d('2026-02-03T00:00:00Z') }, share: { createdAt: d('2026-02-03T00:00:00Z'), reviewedAt: d('2026-02-04T00:00:00Z'), message: 'Please read' } },
      ],
      receipts: [{ itemKind: 'DOCUMENT', itemId: 'doc', itemVersion: 1, readAt: d('2026-01-01T00:00:00Z'), acknowledgedAt: d('2026-01-01T00:00:00Z') }],
    });
    const ids = l.items.filter((i) => i.kind === 'DOCUMENT').map((i) => i.itemId);
    expect(ids).toEqual(['room', 'doc']);
    expect(l.items.find((i) => i.itemId === 'doc')!.read).toBe(false);
    expect(l.items.find((i) => i.itemId === 'room')!.read).toBe(true);
    expect(findItem(l.items, 'DOCUMENT', 'doc', 2)).toBeDefined();
    expect(findItem(l.items, 'DOCUMENT', 'doc', 1)).toBeUndefined();
  });
});
