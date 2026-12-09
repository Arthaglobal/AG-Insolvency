'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, Field, onDate, useToast } from '../ui';

interface FormDef { code: string; title: string; filedBy: string; trigger: string; due: string; ref: string }
interface Filing { id: string; formCode: string; title: string; period: string; eventOn: string; dueOn: string; status: string; preparedById: string; checkedById: string | null; approvedById: string | null; filedOn: string | null; ackRef: string | null; notes: string | null; overdueDays: number; lateFee: number; filedLate: boolean }
interface NotStarted { formCode: string; title: string; period: string; eventOn: string; dueOn: string; overdueDays: number; lateFee: number }
interface Data { forms: FormDef[]; filings: Filing[]; notStarted: NotStarted[]; note: string }

const DUE_TEXT: Record<string, string> = { TENTH_NEXT_MONTH: 'by the 10th of the next month', SEVEN_DAYS: 'within 7 days', TENTH_EVERY_MONTH: 'by the 10th of every month' };
const STEP: Record<string, string> = { PREPARED: 'Prepared — waiting for a checker', CHECKED: 'Checked — waiting for the RP to approve', APPROVED: 'Approved — file it on the IBBI portal, then record the acknowledgement', FILED: 'Filed' };

/**
 * Statutory forms the IRP/RP files with IBBI (CP-1 … CP-5, Form III): each is prepared by a maker,
 * checked, approved by the appointed professional, then filed on the IBBI portal and recorded with its
 * acknowledgement. Due dates and late fees are shown; nothing is sent to IBBI from here.
 */
export function FilingsTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const appointed = ['IRP', 'RP', 'LIQUIDATOR'].includes(data.actingAs.capacity);
  const active = data.case.status === 'ACTIVE';
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<{ formCode: string; eventOn: string; period: string; notes: string } | null>(null);
  const [filing, setFiling] = useState<{ id: string; filedOn: string; ackRef: string } | null>(null);

  const load = useCallback(() => { api.get<Data>('/filings').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setFe({}); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };

  const prepare = async (e: FormEvent) => {
    e.preventDefault();
    if (!adding) return;
    if (await run(() => api.post('/filings', { formCode: adding.formCode, eventOn: adding.eventOn, period: adding.period || undefined, notes: adding.notes || null }), 'Form prepared. It now goes to a checker.')) setAdding(null);
  };
  const recordFiled = async (e: FormEvent) => {
    e.preventDefault();
    if (!filing) return;
    if (await run(() => api.post(`/filings/${filing.id}/filed`, { filedOn: filing.filedOn, ackRef: filing.ackRef }), 'Recorded as filed.')) setFiling(null);
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Statutory forms (IBBI)</h2>{active && !appointed && <button className="btn primary" onClick={() => setAdding({ formCode: 'CP-5', eventOn: today, period: '', notes: '' })}>Prepare a form</button>}</div>
      <div className="note">{d.note} The form itself is filed on IBBI&apos;s portal with the professional&apos;s own login; here the team prepares the data, a checker checks it, the RP approves, and the filing is recorded with its acknowledgement.</div>

      {d.notStarted.length > 0 && (
        <>
          <h4 style={{ margin: '14px 0 6px' }}>Due and not yet prepared</h4>
          <div className="list">{d.notStarted.map((n) => (
            <div key={n.period} className="list-row" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <b>{n.formCode}</b> <span>{n.title} — {n.period}</span> <span className="note">due {onDate(n.dueOn)}</span>
              {n.overdueDays > 0 && <span className="chip late">{n.overdueDays} days overdue · late fee Rs {n.lateFee}</span>}
              {active && !appointed && <button className="btn" onClick={() => setAdding({ formCode: 'CP-5', eventOn: n.eventOn, period: n.period, notes: '' })}>Prepare</button>}
            </div>
          ))}</div>
        </>
      )}

      <h4 style={{ margin: '14px 0 6px' }}>Forms</h4>
      {d.filings.length === 0 ? <div className="empty">No forms recorded yet.</div> : (
        <div className="list">{d.filings.map((f) => (
          <div key={f.id} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <b>{f.formCode}</b> <span>{f.title}</span> <span className="note">{f.period}</span> <Chip state={f.status}>{f.status}</Chip>
              <span className="note">due {onDate(f.dueOn)}</span>
              {f.status !== 'FILED' && f.overdueDays > 0 && <span className="chip late">{f.overdueDays} days overdue · late fee Rs {f.lateFee}</span>}
              {f.filedLate && <span className="chip late">filed late · fee Rs {f.lateFee}</span>}
            </div>
            <div className="note">{STEP[f.status]}{f.filedOn ? ` on ${onDate(f.filedOn)} · ack ${f.ackRef}` : ''}</div>
            {active && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                {f.status === 'PREPARED' && !appointed && <button className="btn" onClick={() => void run(() => api.post(`/filings/${f.id}/check`), 'Checked. It now goes to the RP.')}>Check</button>}
                {f.status === 'CHECKED' && appointed && <button className="btn good" onClick={() => void run(() => api.post(`/filings/${f.id}/approve`), 'Approved. File it on the IBBI portal and record the acknowledgement.')}>Approve</button>}
                {f.status === 'APPROVED' && <button className="btn primary" onClick={() => setFiling({ id: f.id, filedOn: today, ackRef: '' })}>Record as filed</button>}
              </div>
            )}
            {filing?.id === f.id && (
              <form onSubmit={recordFiled} className="form">
                <Field id="filedOn" label="Filed on" error={fe.filedOn}><input id="filedOn" type="date" value={filing.filedOn} onChange={(e) => setFiling({ ...filing, filedOn: e.target.value })} /></Field>
                <Field id="ack" label="Acknowledgement / reference from the IBBI portal" error={fe.ackRef}><input id="ack" value={filing.ackRef} onChange={(e) => setFiling({ ...filing, ackRef: e.target.value })} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setFiling(null)}>Cancel</button></div>
              </form>
            )}
          </div>
        ))}</div>
      )}

      {adding && (
        <form onSubmit={prepare} className="form card" style={{ marginTop: 14 }}>
          <h4>Prepare a form</h4>
          <Field id="form" label="Form"><select id="form" value={adding.formCode} onChange={(e) => setAdding({ ...adding, formCode: e.target.value })}>{d.forms.map((f) => <option key={f.code} value={f.code}>{f.code} — {f.title} ({f.filedBy}, {DUE_TEXT[f.due]})</option>)}</select></Field>
          <Field id="eventOn" label={adding.formCode === 'CP-5' ? 'Any date in the month reported' : 'Date of the event (the due date counts from it)'} error={fe.eventOn}><input id="eventOn" type="date" value={adding.eventOn} onChange={(e) => setAdding({ ...adding, eventOn: e.target.value })} /></Field>
          {adding.formCode !== 'CP-5' && <Field id="period" label="Event (short description)" error={fe.period} wide><input id="period" value={adding.period} onChange={(e) => setAdding({ ...adding, period: e.target.value })} placeholder="e.g. CoC constitution report filed with NCLT" /></Field>}
          <Field id="notes" label="Notes" wide><input id="notes" value={adding.notes} onChange={(e) => setAdding({ ...adding, notes: e.target.value })} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Prepare</button><button className="btn" type="button" onClick={() => setAdding(null)}>Cancel</button></div>
        </form>
      )}

      <details style={{ marginTop: 14 }}><summary>The forms and when they are due</summary>
        <div className="list">{d.forms.map((f) => <div key={f.code} className="list-row"><b>{f.code}</b> {f.title} · filed by {f.filedBy} · {DUE_TEXT[f.due]} · <span className="note">{f.ref}</span></div>)}</div>
      </details>
    </section>
  );
}
