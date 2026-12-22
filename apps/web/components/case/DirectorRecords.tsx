'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, Field, onDate, useToast } from '../ui';
import { DirectorRecordData, HANDOVER_STATE, LookbackTable } from './RecordTab';

/** The team's view of each director's record: tenure, look-back, hand-over (to acknowledge) and queries (to raise). */
export function DirectorRecords({ api, canEdit }: { api: CaseApi; canEdit: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<DirectorRecordData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ack, setAck] = useState<{ id: string; on: string; note: string } | null>(null);
  const [q, setQ] = useState<{ partyId: string; askedOn: string; askedBy: string; question: string; answerBy: string } | null>(null);
  const [t, setT] = useState<{ partyId: string; tenureFrom: string; tenureTo: string; source: string } | null>(null);
  const load = useCallback(() => { api.get<DirectorRecordData[]>('/director-records').then(setRows).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const today = new Date().toISOString().slice(0, 10);
  const nul = (s: string) => (s.trim() ? s.trim() : null);
  const run = async (fn: () => Promise<unknown>, msg: string, done: () => void) => { setError(null); try { await fn(); toast(msg); done(); load(); } catch (e) { setError(errorMessage(e)); } };
  return (
    <div className="card">
      <h3 className="title">Directors' records</h3>
      <ErrorBanner message={error} />
      {!rows ? <p className="note">Loading…</p> : rows.length === 0 ? <div className="empty">No suspended director is a party on this case.</div> : rows.map((d) => (
        <details key={d.partyId} style={{ marginBottom: 10 }}>
          <summary><b>{d.director}</b> · {d.tenure ? `director ${onDate(d.tenure.from)} – ${d.tenure.to ? onDate(d.tenure.to) : 'suspended'}` : 'tenure not recorded'} · {d.handover.filter((h) => h.state === 'AWAITING_ACK').length} hand-over items to acknowledge · {d.queries.filter((x) => !x.answer).length} queries unanswered</summary>
          {canEdit && (t?.partyId === d.partyId ? (
            <form className="grid2" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post(`/director-records/${d.partyId}/tenure`, { tenureFrom: t.tenureFrom, tenureTo: nul(t.tenureTo), source: nul(t.source) }), 'Tenure recorded.', () => setT(null)); }}>
              <Field id={`tf-${d.partyId}`} label="Director from"><input id={`tf-${d.partyId}`} type="date" value={t.tenureFrom} onChange={(e) => setT({ ...t, tenureFrom: e.target.value })} /></Field>
              <Field id={`tt-${d.partyId}`} label="Director to"><input id={`tt-${d.partyId}`} type="date" value={t.tenureTo} onChange={(e) => setT({ ...t, tenureTo: e.target.value })} /></Field>
              <Field id={`ts-${d.partyId}`} label="Source"><input id={`ts-${d.partyId}`} value={t.source} onChange={(e) => setT({ ...t, source: e.target.value })} placeholder="MCA master data" /></Field>
              <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setT(null)}>Cancel</button></div>
            </form>
          ) : <button className="linkbtn" onClick={() => setT({ partyId: d.partyId, tenureFrom: d.tenure?.from ?? '', tenureTo: d.tenure?.to ?? '', source: d.tenure?.source ?? '' })}>{d.tenure ? 'Correct tenure' : 'Record tenure'}</button>)}
          <LookbackTable d={d} />
          <h4>Hand-over</h4>
          {d.handover.length === 0 ? <p className="note">The director has recorded nothing.</p> : <div className="list">{d.handover.map((h) => (
            <div key={h.id} className="list-row" style={{ display: 'block' }}>
              <b>{h.item}</b> <span className="small">{h.handedOverOn ? `handed over ${onDate(h.handedOverOn)}` : `not handed over: ${h.notHandedReason}`}</span> <span className={`chip ${HANDOVER_STATE[h.state][1]}`}>{HANDOVER_STATE[h.state][0]}</span>
              {canEdit && h.state === 'AWAITING_ACK' && (ack?.id === h.id ? (
                <span style={{ display: 'inline-flex', gap: 6, marginLeft: 8 }}><input type="date" value={ack.on} onChange={(e) => setAck({ ...ack, on: e.target.value })} /><input placeholder="Note (optional)" value={ack.note} onChange={(e) => setAck({ ...ack, note: e.target.value })} /><button className="btn primary" onClick={() => run(() => api.post(`/director-records/handover/${h.id}/acknowledge`, { acknowledgedOn: ack.on, note: nul(ack.note) }), 'Acknowledged.', () => setAck(null))}>Acknowledge</button></span>
              ) : <button className="linkbtn" onClick={() => setAck({ id: h.id, on: today, note: '' })}>Acknowledge receipt</button>)}
            </div>
          ))}</div>}
          <div className="view-head"><h4>Queries</h4>{canEdit && q?.partyId !== d.partyId && <button className="linkbtn" onClick={() => setQ({ partyId: d.partyId, askedOn: today, askedBy: 'The RP', question: '', answerBy: '' })}>Raise a query</button>}</div>
          {q?.partyId === d.partyId && (
            <form className="grid2" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post('/director-records/queries', { partyId: d.partyId, askedOn: q.askedOn, askedBy: q.askedBy, question: q.question, answerBy: nul(q.answerBy) }), 'Query raised. The director sees it on their record.', () => setQ(null)); }}>
              <Field id={`qo-${d.partyId}`} label="Dated"><input id={`qo-${d.partyId}`} type="date" value={q.askedOn} onChange={(e) => setQ({ ...q, askedOn: e.target.value })} /></Field>
              <Field id={`qa-${d.partyId}`} label="Answer by"><input id={`qa-${d.partyId}`} type="date" value={q.answerBy} onChange={(e) => setQ({ ...q, answerBy: e.target.value })} /></Field>
              <Field id={`qq-${d.partyId}`} label="Query" wide><textarea id={`qq-${d.partyId}`} rows={3} value={q.question} onChange={(e) => setQ({ ...q, question: e.target.value })} style={{ width: '100%' }} /></Field>
              <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Raise</button><button type="button" className="btn" onClick={() => setQ(null)}>Cancel</button></div>
            </form>
          )}
          {d.queries.length === 0 ? <p className="note">None.</p> : <div className="list">{d.queries.map((x) => <div key={x.id} className="list-row" style={{ display: 'block' }}><b>{onDate(x.askedOn)}</b> · {x.askedBy} <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.question}</div>{x.answer ? <div className="small" style={{ whiteSpace: 'pre-wrap' }}><b>Answer ({onDate(x.answeredOn)}):</b> {x.answer}</div> : <div className="small">{x.overdue ? 'Answer overdue.' : 'Not answered yet.'}</div>}</div>)}</div>}
        </details>
      ))}
    </div>
  );
}
