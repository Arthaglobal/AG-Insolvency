'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { datesIn } from '../../lib/format';
import { ErrorBanner, useToast, when } from '../ui';

interface Item {
  key: string; kind: string; kindLabel: string; itemId: string; version: number; title: string; detail: string; arrivedAt: string;
  meetingId: string | null; documentId: string | null; documentVersion: number | null; read: boolean; readAt: string | null; acknowledgedAt: string | null; superseded: boolean;
}
interface Data { items: Item[]; unread: number; unacknowledged: number; note: string }

/**
 * "My notices and papers" for a suspended director (or their counsel): every CoC notice, agenda, paper
 * and set of minutes, and each document shared with them, with when it arrived, whether it has been
 * opened, and an acknowledgement recorded in the case audit trail.
 */
export function NoticesTab({ api, caseId, as }: { api: CaseApi; caseId: string; as: string | null }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<'all' | 'unread' | 'unack'>('all');
  const load = useCallback(() => { api.get<Data>('/director/notices').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const ref = (i: Item) => ({ kind: i.kind, itemId: i.itemId, version: i.version });
  const open = async (i: Item) => {
    const url = i.documentId && i.documentVersion ? api.downloadUrl(i.documentId, i.documentVersion) : `/cases/${caseId}/meetings/${i.meetingId}${as ? `?as=${as}` : ''}`;
    window.open(url, '_blank', 'noopener');
    if (!i.read) { try { await api.post('/director/notices/read', ref(i)); load(); } catch (e) { setError(errorMessage(e)); } }
  };
  const ack = async (i: Item) => {
    try { await api.post('/director/notices/acknowledge', ref(i)); toast('Acknowledged. Recorded in the case audit trail.'); load(); } catch (e) { setError(errorMessage(e)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const shown = d.items.filter((i) => only === 'all' || (only === 'unread' ? !i.read : !i.acknowledgedAt));
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 style={{ marginTop: 0 }}>My notices and papers</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="chipbtn" aria-pressed={only === 'all'} onClick={() => setOnly('all')}>All ({d.items.length})</button>
          <button className="chipbtn" aria-pressed={only === 'unread'} onClick={() => setOnly('unread')}>Not opened ({d.unread})</button>
          <button className="chipbtn" aria-pressed={only === 'unack'} onClick={() => setOnly('unack')}>Not acknowledged ({d.unacknowledged})</button>
        </div>
      </div>
      <p className="note">{d.note}</p>
      {shown.length === 0 ? <div className="empty">{d.items.length === 0 ? 'Nothing has been sent to you yet.' : 'Nothing here.'}</div> : (
        <div className="list">{shown.map((i) => (
          <div key={i.key} className="list-row" style={{ display: 'block', opacity: i.superseded ? 0.7 : 1 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {!i.read && !i.superseded && <span className="chip PENDING">New</span>}
              <span className="chip info">{i.kindLabel}</span>
              <b>{i.title}</b>
              {i.superseded && <span className="chip DRAFT">Replaced</span>}
            </div>
            <div className="small">{datesIn(i.detail.replace(/(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/, (m) => when(m)))}</div>
            <div className="small">Arrived {when(i.arrivedAt)}{i.readAt ? ` · opened ${when(i.readAt)}` : ''}{i.acknowledgedAt ? ` · acknowledged ${when(i.acknowledgedAt)}` : ''}</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button className="linkbtn" onClick={() => open(i)}>Open</button>
              {!i.acknowledgedAt && <button className="linkbtn" onClick={() => ack(i)}>Acknowledge receipt</button>}
            </div>
          </div>
        ))}</div>
      )}
    </section>
  );
}
