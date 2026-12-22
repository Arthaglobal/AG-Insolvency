'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { datesIn } from '../../lib/format';
import { ErrorBanner, Field, onDate, useToast } from '../ui';

interface Span { from: string; to: string }
interface Window { section: string; title: string; ref: string; others: Span | null; related: Span | null; noFixedWindow: boolean; tenureInside: Span | null; text: string }
interface Handover { id: string; item: string; handedOverOn: string | null; notHandedReason: string | null; rpAcknowledgedOn: string | null; rpNote: string | null; state: string }
interface Query { id: string; askedOn: string; askedBy: string; question: string; answerBy: string | null; answer: string | null; answeredOn: string | null; overdue: boolean }
interface Alert { kind: string; title: string; text: string; dueOn: string | null; daysLeft: number | null; urgent: boolean }
export interface DirectorRecordData {
  partyId: string; director: string; icd: string | null;
  tenure: { from: string; to: string | null; designation: string | null; din: string | null; source: string | null } | null;
  lookback: Window[];
  transactions: { id: string; kindLabel: string; counterparty: string; transactionOn: string | null; relatedParty: boolean; status: string; inside: boolean | null; text: string }[];
  handover: Handover[]; queries: Query[]; replyAlerts: Alert[]; unregistered: { transactionId: string; text: string }[]; note?: string;
}

export const HANDOVER_STATE: Record<string, [string, string]> = { ACKNOWLEDGED: ['Acknowledged by the RP', 'APPROVED'], AWAITING_ACK: ['Awaiting the RP\'s acknowledgement', 'PENDING'], NOT_HANDED_OVER: ['Not handed over', 'REJECTED'] };
const span = (s: Span | null) => (s ? `${onDate(s.from)} – ${onDate(s.to)}` : '—');

/** Look-back windows against the ICD and tenure. Shared with the team's screen. */
export function LookbackTable({ d }: { d: DirectorRecordData }) {
  if (!d.icd) return <p className="note">The commencement date is not recorded, so the windows cannot be computed.</p>;
  return (
    <div className="table-wrap"><table className="reg plain">
      <thead><tr><th>Provision</th><th>With others</th><th>With related parties (including you)</th><th>Your tenure inside</th></tr></thead>
      <tbody>{d.lookback.map((w) => (
        <tr key={w.section}><td><b>{w.title}</b> <span className="small">{w.ref}</span><div className="small">{datesIn(w.text)}</div></td><td>{w.noFixedWindow ? 'No fixed window' : span(w.others)}</td><td>{w.noFixedWindow ? 'No fixed window' : span(w.related)}</td><td>{d.tenure ? span(w.tenureInside) : 'Record your tenure'}</td></tr>
      ))}</tbody>
    </table></div>
  );
}

/**
 * The director's own record: tenure and the look-back windows, the hand-over register with the RP's
 * acknowledgements, queries from the RP and written answers, and reply dates on applications naming them.
 */
export function RecordTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<DirectorRecordData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tenure, setTenure] = useState<{ tenureFrom: string; tenureTo: string; designation: string; din: string; source: string } | null>(null);
  const [ho, setHo] = useState<{ item: string; handedOverOn: string; notHandedReason: string; handed: boolean } | null>(null);
  const [q, setQ] = useState<{ askedOn: string; askedBy: string; question: string; answerBy: string } | null>(null);
  const [ans, setAns] = useState<{ id: string; answer: string; answeredOn: string } | null>(null);
  const load = useCallback(() => { api.get<DirectorRecordData>('/director/record').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const nul = (s: string) => (s.trim() ? s.trim() : null);
  const run = async (fn: () => Promise<unknown>, msg: string, done: () => void) => { setError(null); try { await fn(); toast(msg); done(); load(); } catch (e) { setError(errorMessage(e)); } };
  const today = new Date().toISOString().slice(0, 10);

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <h2 style={{ marginTop: 0 }}>My record in the case</h2>
      <p className="note">{d.note}</p>

      {(d.replyAlerts.length > 0 || d.unregistered.length > 0) && (
        <div className="card" style={{ borderLeft: '3px solid var(--bad)' }}>
          <h3 style={{ marginTop: 0 }}>Applications that name you</h3>
          {d.replyAlerts.map((a, i) => <div key={i} className="small"><b>{datesIn(a.title)}</b>: {datesIn(a.text)}{a.daysLeft !== null ? ` (${a.daysLeft >= 0 ? `${a.daysLeft} days left` : `${-a.daysLeft} days ago`})` : ''}</div>)}
          {d.unregistered.map((u) => <div key={u.transactionId} className="small">{datesIn(u.text)}</div>)}
        </div>
      )}

      <div className="view-head"><h3>Tenure</h3>{!tenure && <button className="linkbtn" onClick={() => setTenure({ tenureFrom: d.tenure?.from ?? '', tenureTo: d.tenure?.to ?? '', designation: d.tenure?.designation ?? '', din: d.tenure?.din ?? '', source: d.tenure?.source ?? '' })}>{d.tenure ? 'Correct' : 'Record my tenure'}</button>}</div>
      {tenure ? (
        <form className="grid2 card" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post('/director/record/tenure', { tenureFrom: tenure.tenureFrom, tenureTo: nul(tenure.tenureTo), designation: nul(tenure.designation), din: nul(tenure.din), source: nul(tenure.source) }), 'Tenure recorded.', () => setTenure(null)); }}>
          <Field id="tf" label="Director from"><input id="tf" type="date" value={tenure.tenureFrom} onChange={(e) => setTenure({ ...tenure, tenureFrom: e.target.value })} /></Field>
          <Field id="tt" label="Director to (blank if still in office)"><input id="tt" type="date" value={tenure.tenureTo} onChange={(e) => setTenure({ ...tenure, tenureTo: e.target.value })} /></Field>
          <Field id="td" label="Designation"><input id="td" value={tenure.designation} onChange={(e) => setTenure({ ...tenure, designation: e.target.value })} placeholder="Professional (non-executive) director" /></Field>
          <Field id="tn" label="DIN"><input id="tn" inputMode="numeric" value={tenure.din} onChange={(e) => setTenure({ ...tenure, din: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>
          <Field id="ts" label="Source of the dates"><input id="ts" value={tenure.source} onChange={(e) => setTenure({ ...tenure, source: e.target.value })} placeholder="DIR-12 filed on …" /></Field>
          <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setTenure(null)}>Cancel</button></div>
        </form>
      ) : <p>{d.tenure ? <>From <b>{onDate(d.tenure.from)}</b> to <b>{d.tenure.to ? onDate(d.tenure.to) : 'the commencement date (suspended)'}</b>{d.tenure.designation ? ` · ${d.tenure.designation}` : ''}{d.tenure.din ? ` · DIN ${d.tenure.din}` : ''}{d.tenure.source ? <span className="small"> · source: {d.tenure.source}</span> : null}</> : <span className="note">Not recorded.</span>}</p>}

      <h3>Look-back windows{d.icd ? ` (commencement ${onDate(d.icd)})` : ''}</h3>
      <LookbackTable d={d} />
      {d.transactions.length > 0 && (
        <>
          <h4>Transactions that concern you</h4>
          <div className="list">{d.transactions.map((t) => <div key={t.id} className="list-row" style={{ display: 'block' }}><b>{t.kindLabel}</b> · {t.counterparty}{t.transactionOn ? ` · ${onDate(t.transactionOn)}` : ''} <span className={`chip ${t.inside ? 'late' : 'DRAFT'}`}>{t.inside === null ? 'date unknown' : t.inside ? 'inside the window' : 'outside the window'}</span><div className="small">{datesIn(t.text)}</div></div>)}</div>
        </>
      )}

      <div className="view-head"><h3>Hand-over to the IRP/RP</h3>{!ho && <button className="btn" onClick={() => setHo({ item: '', handedOverOn: '', notHandedReason: '', handed: true })}>Add an item</button>}</div>
      {ho && (
        <form className="grid2 card" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post('/director/record/handover', { item: ho.item, handedOverOn: ho.handed ? nul(ho.handedOverOn) : null, notHandedReason: ho.handed ? null : nul(ho.notHandedReason) }), 'Recorded. The RP\'s office is asked to acknowledge it.', () => setHo(null)); }}>
          <Field id="hi" label="Item"><input id="hi" value={ho.item} onChange={(e) => setHo({ ...ho, item: e.target.value })} placeholder="Books of account FY 2022-23 to 2024-25" /></Field>
          <Field id="hh" label="Handed over?"><select id="hh" value={ho.handed ? 'y' : 'n'} onChange={(e) => setHo({ ...ho, handed: e.target.value === 'y' })}><option value="y">Yes</option><option value="n">No</option></select></Field>
          {ho.handed ? <Field id="hd" label="On"><input id="hd" type="date" value={ho.handedOverOn} onChange={(e) => setHo({ ...ho, handedOverOn: e.target.value })} /></Field>
            : <Field id="hr" label="Why not" wide><input id="hr" value={ho.notHandedReason} onChange={(e) => setHo({ ...ho, notHandedReason: e.target.value })} placeholder="Not in my possession; held by … under O.S. …" /></Field>}
          <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setHo(null)}>Cancel</button></div>
        </form>
      )}
      {d.handover.length === 0 ? <div className="empty">Nothing recorded. List each item you handed over, or could not, with the date or the reason.</div> : (
        <div className="list">{d.handover.map((h) => <div key={h.id} className="list-row"><span><b>{h.item}</b> <span className="small">{h.handedOverOn ? `handed over ${onDate(h.handedOverOn)}` : `not handed over: ${h.notHandedReason}`}</span></span><span><span className={`chip ${HANDOVER_STATE[h.state][1]}`}>{HANDOVER_STATE[h.state][0]}{h.rpAcknowledgedOn ? ` on ${onDate(h.rpAcknowledgedOn)}` : ''}</span>{h.rpNote ? <span className="small"> {h.rpNote}</span> : null}</span></div>)}</div>
      )}

      <div className="view-head"><h3>Queries from the RP and my written answers</h3>{!q && <button className="btn" onClick={() => setQ({ askedOn: today, askedBy: '', question: '', answerBy: '' })}>Record a query I received</button>}</div>
      {q && (
        <form className="grid2 card" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post('/director/record/queries', { askedOn: q.askedOn, askedBy: q.askedBy, question: q.question, answerBy: nul(q.answerBy) }), 'Query recorded.', () => setQ(null)); }}>
          <Field id="qo" label="Received on"><input id="qo" type="date" value={q.askedOn} onChange={(e) => setQ({ ...q, askedOn: e.target.value })} /></Field>
          <Field id="qb" label="From, and how"><input id="qb" value={q.askedBy} onChange={(e) => setQ({ ...q, askedBy: e.target.value })} placeholder="The RP, by email" /></Field>
          <Field id="qa" label="Answer asked for by"><input id="qa" type="date" value={q.answerBy} onChange={(e) => setQ({ ...q, answerBy: e.target.value })} /></Field>
          <Field id="qq" label="The query" wide><textarea id="qq" rows={3} value={q.question} onChange={(e) => setQ({ ...q, question: e.target.value })} style={{ width: '100%' }} /></Field>
          <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setQ(null)}>Cancel</button></div>
        </form>
      )}
      {d.queries.length === 0 ? <div className="empty">No queries recorded.</div> : (
        <div className="list">{d.queries.map((x) => (
          <div key={x.id} className="list-row" style={{ display: 'block' }}>
            <div><b>{onDate(x.askedOn)}</b> · {x.askedBy}{x.answerBy ? ` · answer by ${onDate(x.answerBy)}` : ''} {x.answer ? <span className="chip APPROVED">Answered {onDate(x.answeredOn)}</span> : x.overdue ? <span className="chip REJECTED">Answer overdue</span> : <span className="chip PENDING">To answer</span>}</div>
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.question}</div>
            {x.answer ? <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}><b>My answer:</b> {x.answer}</div> : ans?.id === x.id ? (
              <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api.post(`/director/record/queries/${x.id}/answer`, { answer: ans.answer, answeredOn: ans.answeredOn }), 'Answer recorded. Send the same answer to the RP in writing.', () => setAns(null)); }}>
                <Field id={`an-${x.id}`} label="My written answer" wide><textarea id={`an-${x.id}`} rows={5} value={ans.answer} onChange={(e) => setAns({ ...ans, answer: e.target.value })} style={{ width: '100%' }} /></Field>
                <Field id={`ad-${x.id}`} label="Answered on"><input id={`ad-${x.id}`} type="date" value={ans.answeredOn} onChange={(e) => setAns({ ...ans, answeredOn: e.target.value })} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save answer</button><button type="button" className="btn" onClick={() => setAns(null)}>Cancel</button></div>
              </form>
            ) : <button className="linkbtn" onClick={() => setAns({ id: x.id, answer: '', answeredOn: today })}>Record my answer</button>}
          </div>
        ))}</div>
      )}
    </section>
  );
}
