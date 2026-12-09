'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, Field, onDate, useToast } from '../ui';

interface Handover { item: string; done: boolean; doneOn: string | null; note: string | null }
interface Appointment {
  id: string; role: string; appointeeType: string; ipName: string; ipRegNo: string; afaRef: string | null; ipeName: string | null; ipeRegNo: string | null;
  orderRef: string; orderDate: string; status: string; statusLabel: string; decisionId: string | null; decisionMeeting?: { meetingId: string; seq: number } | null; endOrderRef: string | null; endedOn: string | null; previousId: string | null;
  formThreeDueOn: string | null; formThreeFiledOn: string | null; handover: Handover[] | null; feeRatification: { amount: string | null; placedOn: string | null; decisionId: string | null; ratified: boolean } | null; notes: string | null;
  deemedRpReminders: string[];
}
interface Decision { id: string; wording: string; meetingSeq: number; outcome: string | null }

/**
 * Who holds the appointment and what became of it: IRP → confirmed as RP, continuing as deemed RP, or
 * replaced (hand-over, Form III in 7 days, IRP fees for CoC ratification). Individual IP or IPE.
 */
export function AppointmentPanel({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const caps = data.actingAs.capabilities;
  const edit = caps.includes('CASE_EDIT') && data.case.status === 'ACTIVE';
  const team = ['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR'].includes(data.actingAs.capacity);
  const [rows, setRows] = useState<Appointment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState<Appointment | null>(null);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [f, setF] = useState({ role: 'IRP', appointeeType: 'INDIVIDUAL', ipName: '', ipRegNo: '', afaRef: '', ipeName: '', ipeRegNo: '', orderRef: '', orderDate: '' });
  const [o, setO] = useState({ outcome: 'CONFIRMED', decisionId: '', endOrderRef: '', endedOn: '', notes: '' });
  const [fee, setFee] = useState({ amount: '', placedOn: '', decisionId: '', ratified: false });

  const load = useCallback(() => { api.get<Appointment[]>('/appointments').then(setRows).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };

  const openDecide = async (a: Appointment) => {
    setDeciding(a); setO({ outcome: a.role === 'IRP' ? 'CONFIRMED' : 'REPLACED', decisionId: '', endOrderRef: '', endedOn: '', notes: '' });
    try { setDecisions((await api.get<Decision[]>('/decisions')).filter((d) => d.outcome === 'PASSED')); } catch { setDecisions([]); }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault(); setFe({});
    const ok = await run(() => api.post('/appointments', {
      role: f.role, appointeeType: f.appointeeType,
      ipName: f.ipName, ipRegNo: f.ipRegNo, afaRef: f.afaRef || null, ipeName: f.appointeeType === 'IPE' ? f.ipeName : null, ipeRegNo: f.appointeeType === 'IPE' ? f.ipeRegNo : null, orderRef: f.orderRef, orderDate: f.orderDate,
    }), 'Appointment recorded.');
    if (ok) setAdding(false);
  };

  const decide = async (e: FormEvent) => {
    e.preventDefault(); setFe({});
    if (!deciding) return;
    const ok = await run(() => api.post(`/appointments/${deciding.id}/outcome`, { outcome: o.outcome, decisionId: o.decisionId || null, endOrderRef: o.endOrderRef || null, endedOn: o.endedOn || null, notes: o.notes || null }),
      o.outcome === 'CONFIRMED' ? 'Confirmed as RP. Access on the case now runs as RP.' : o.outcome === 'DEEMED_PENDING' ? 'Recorded: continuing as deemed RP. Reminders added under Actions.' : 'Recorded. Hand-over list opened; Form III is due within 7 days.');
    if (ok) setDeciding(null);
  };

  if (!rows) return <div className="card"><ErrorBanner message={error} /><p className="note">Loading…</p></div>;
  const current = rows.find((r) => r.status === 'IN_OFFICE' || r.status === 'DEEMED_RP');
  return (
    <div className="card">
      <ErrorBanner message={error} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h4>Appointment</h4>
        {edit && !current && !adding && <button className="btn primary" onClick={() => setAdding(true)}>Record appointment</button>}
      </div>
      {rows.length === 0 && !adding && <div className="note">No appointment recorded yet. Record the admission order appointing the IRP (an individual insolvency professional, or an IPE acting through a partner or director).</div>}
      {rows.map((a) => (
        <div key={a.id} className="list-row" style={{ display: 'block' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>{a.role}</b> <span>{a.ipName}</span> <span className="mono note">{a.ipRegNo}</span> <Chip state={a.status}>{a.statusLabel}</Chip>
            {a.appointeeType === 'IPE' && <span className="chip info">IPE: {a.ipeName} ({a.ipeRegNo})</span>}
          </div>
          <div className="note">{a.orderRef} · {onDate(a.orderDate)}{a.afaRef ? ` · AFA ${a.afaRef}` : ''}{a.endedOn ? ` · demitted office ${onDate(a.endedOn)}` : ''}{a.endOrderRef ? ` · ${a.endOrderRef}` : ''}</div>
          {a.decisionMeeting && <div className="note">CoC decision at <Link href={`/cases/${data.case.id}/meetings/${a.decisionMeeting.meetingId}?as=${data.actingAs.assignmentId}`}>meeting {a.decisionMeeting.seq}</Link> — its approved minutes are the record of the appointment.</div>}
          {a.status === 'DEEMED_RP' && <div className="banner warn">The CoC has not yet confirmed or replaced this IRP. They continue with all the RP&apos;s functions (s.16(5)) until confirmed or replaced by order. {a.deemedRpReminders.join(' · ')}</div>}
          {a.formThreeDueOn && !a.formThreeFiledOn && <div className="banner warn">Form III (demitting office) due by {onDate(a.formThreeDueOn)}. Prepare it under Filings.</div>}
          {a.formThreeFiledOn && <div className="note">Form III filed {onDate(a.formThreeFiledOn)}.</div>}
          {team && a.handover && (
            <details style={{ marginTop: 6 }}><summary>Hand-over to the new RP ({a.handover.filter((h) => h.done).length}/{a.handover.length} done)</summary>
              <div className="list">{a.handover.map((h, i) => (
                <label key={i} className="list-row" style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={h.done} disabled={!edit} onChange={(e) => void run(() => api.post(`/appointments/${a.id}/handover`, { index: i, done: e.target.checked }), 'Hand-over list updated.')} /><span>{h.item}{h.doneOn ? <span className="note"> · {onDate(h.doneOn)}</span> : null}</span></label>
              ))}</div>
            </details>
          )}
          {team && a.feeRatification && (
            <details style={{ marginTop: 6 }}><summary>IRP fees and costs for CoC ratification {a.feeRatification.ratified ? '— ratified' : a.feeRatification.amount ? `— Rs ${a.feeRatification.amount} placed, awaiting ratification` : '— not yet placed'}</summary>
              <div className="note">The IRP&apos;s fees and costs count as CIRP costs only once the CoC ratifies them.</div>
              {edit && (
                <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => api.post(`/appointments/${a.id}/fees`, { amount: fee.amount, placedOn: fee.placedOn || null, decisionId: fee.decisionId || null, ratified: fee.ratified }), 'Recorded.'); }}>
                  <Field id="amt" label="Amount (Rs)" error={fe.amount}><input id="amt" value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} placeholder="125000.00" /></Field>
                  <Field id="placed" label="Placed before the CoC on"><input id="placed" type="date" value={fee.placedOn} onChange={(e) => setFee({ ...fee, placedOn: e.target.value })} /></Field>
                  <Field id="feedec" label="Confirmed CoC decision (when ratified)"><input id="feedec" value={fee.decisionId} onChange={(e) => setFee({ ...fee, decisionId: e.target.value })} placeholder="Decision id from the meeting's Voting section" /></Field>
                  <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={fee.ratified} onChange={(e) => setFee({ ...fee, ratified: e.target.checked })} /> Ratified by the CoC</label>
                  <div><button className="btn" type="submit">Save</button></div>
                </form>
              )}
            </details>
          )}
          {edit && (a.status === 'IN_OFFICE' || a.status === 'DEEMED_RP') && <div style={{ marginTop: 6 }}><button className="btn" onClick={() => void openDecide(a)}>{a.role === 'IRP' ? 'Record the CoC decision or an order' : 'Record an order ending this appointment'}</button></div>}
        </div>
      ))}

      {adding && (
        <form onSubmit={add} className="form">
          <Field id="role" label="Role"><select id="role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="IRP">Interim Resolution Professional</option><option value="RP">Resolution Professional</option><option value="LIQUIDATOR">Liquidator</option></select></Field>
          <Field id="type" label="Appointee"><select id="type" value={f.appointeeType} onChange={(e) => setF({ ...f, appointeeType: e.target.value })}><option value="INDIVIDUAL">Individual insolvency professional</option><option value="IPE">Insolvency professional entity (through a partner or director)</option></select></Field>
          <Field id="ipName" label={f.appointeeType === 'IPE' ? 'Authorised partner or director' : 'Name of the professional'} error={fe.ipName}><input id="ipName" value={f.ipName} onChange={(e) => setF({ ...f, ipName: e.target.value })} /></Field>
          <Field id="ipRegNo" label="IBBI registration number (individual)" error={fe.ipRegNo}><input id="ipRegNo" value={f.ipRegNo} onChange={(e) => setF({ ...f, ipRegNo: e.target.value })} placeholder="IBBI/IPA-001/IP-P00000/2017-18/10000" /></Field>
          <Field id="afa" label="AFA reference (optional)"><input id="afa" value={f.afaRef} onChange={(e) => setF({ ...f, afaRef: e.target.value })} /></Field>
          {f.appointeeType === 'IPE' && <>
            <Field id="ipeName" label="Name of the IPE" error={fe.ipeName}><input id="ipeName" value={f.ipeName} onChange={(e) => setF({ ...f, ipeName: e.target.value })} /></Field>
            <Field id="ipeRegNo" label="IPE registration number" error={fe.ipeRegNo}><input id="ipeRegNo" value={f.ipeRegNo} onChange={(e) => setF({ ...f, ipeRegNo: e.target.value })} placeholder="IBBI/IPE/0000" /></Field>
          </>}
          <Field id="orderRef" label="Appointing order" error={fe.orderRef} wide><input id="orderRef" value={f.orderRef} onChange={(e) => setF({ ...f, orderRef: e.target.value })} placeholder="CP (IB) No. …, admission order dated …" /></Field>
          <Field id="orderDate" label="Date of the order" error={fe.orderDate}><input id="orderDate" type="date" value={f.orderDate} onChange={(e) => setF({ ...f, orderDate: e.target.value })} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      )}

      {deciding && (
        <form onSubmit={decide} className="form" style={{ borderTop: '1px solid var(--rule)', paddingTop: 10 }}>
          <h4>What happened to {deciding.ipName}&apos;s appointment as {deciding.role}?</h4>
          <Field id="outcome" label="Outcome">
            <select id="outcome" value={o.outcome} onChange={(e) => setO({ ...o, outcome: e.target.value })}>
              {deciding.role === 'IRP' && deciding.status === 'IN_OFFICE' && <option value="DEEMED_PENDING">CoC has not yet decided: continues as deemed RP (s.16(5))</option>}
              {deciding.role === 'IRP' && <option value="CONFIRMED">CoC confirmed the IRP as RP (s.22(2))</option>}
              <option value="REPLACED">Replaced by order of the Adjudicating Authority</option>
              <option value="ENDED">Ended for another reason</option>
            </select>
          </Field>
          {(o.outcome === 'CONFIRMED' || o.outcome === 'REPLACED') && (
            <Field id="decision" label={o.outcome === 'CONFIRMED' ? 'Confirmed CoC decision' : 'CoC decision proposing the replacement (if any)'} error={fe.decisionId}>
              {decisions.length ? <select id="decision" value={o.decisionId} onChange={(e) => setO({ ...o, decisionId: e.target.value })}><option value="">Choose…</option>{decisions.map((d) => <option key={d.id} value={d.id}>Meeting {d.meetingSeq}: {d.wording.slice(0, 90)}</option>)}</select>
                : <input id="decision" value={o.decisionId} onChange={(e) => setO({ ...o, decisionId: e.target.value })} placeholder="Decision id (from the meeting's Voting section, once confirmed)" />}
            </Field>
          )}
          {(o.outcome === 'REPLACED' || o.outcome === 'ENDED') && <>
            <Field id="endOrder" label="Order of the Adjudicating Authority" error={fe.endOrderRef} wide><input id="endOrder" value={o.endOrderRef} onChange={(e) => setO({ ...o, endOrderRef: e.target.value })} placeholder="IA No. … order dated …" /></Field>
            <Field id="endedOn" label="Date of demitting office" error={fe.endedOn}><input id="endedOn" type="date" value={o.endedOn} onChange={(e) => setO({ ...o, endedOn: e.target.value })} /></Field>
          </>}
          <Field id="notes" label="Notes" wide><input id="notes" value={o.notes} onChange={(e) => setO({ ...o, notes: e.target.value })} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setDeciding(null)}>Cancel</button></div>
        </form>
      )}
    </div>
  );
}
