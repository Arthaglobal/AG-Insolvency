'use client';

import { FormEvent, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { Party, Proceeding } from '../../lib/types';
import { Drawer, ErrorBanner, Field, onDate, useToast } from '../ui';

export const IA_STATUS: [string, string][] = [['PENDING', 'Pending'], ['RESERVED', 'Orders reserved'], ['ALLOWED', 'Allowed'], ['PARTLY_ALLOWED', 'Partly allowed'], ['DISMISSED', 'Dismissed'], ['WITHDRAWN', 'Withdrawn'], ['DISPOSED', 'Disposed of']];
const RELIEF: [string, string][] = [['43', 's.43 preferential'], ['45', 's.45 undervalued'], ['49', 's.49 defrauding creditors'], ['50', 's.50 extortionate credit'], ['66', 's.66 fraudulent / wrongful trading']];

/**
 * The team's entry for one proceeding in the IA register: who filed it, against whom, the prayer,
 * relief sought, status, next date and reply date, and the orders passed. Entered by hand from the
 * application, cause list and orders; directors named as respondents get an alert.
 */
export function IaRegisterDrawer({ api, p, parties, onClose, onSaved }: { api: CaseApi; p: Proceeding; parties: Party[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({
    filedOn: p.filedOn?.slice(0, 10) ?? '', filedByPartyId: p.filedByPartyId ?? '', filedByName: p.filedByName ?? '', respondentPartyIds: p.respondentPartyIds ?? [], prayer: p.prayer ?? '',
    reliefSections: p.reliefSections ?? [], status: p.status ?? 'PENDING', nextHearingOn: p.nextHearingOn?.slice(0, 10) ?? '', nextItemNo: p.nextItemNo ?? '', replyDueOn: p.replyDueOn?.slice(0, 10) ?? '',
  });
  const [o, setO] = useState({ on: '', summary: '', status: '' });
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());

  const save = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    try {
      await api.patch(`/proceedings/${p.id}`, { filedOn: nul(f.filedOn), filedByPartyId: nul(f.filedByPartyId), filedByName: nul(f.filedByName), respondentPartyIds: f.respondentPartyIds, prayer: nul(f.prayer), reliefSections: f.reliefSections, status: f.status, nextHearingOn: nul(f.nextHearingOn), nextItemNo: nul(f.nextItemNo), replyDueOn: nul(f.replyDueOn) });
      toast('Register entry saved.'); onSaved();
    } catch (err) { setError(errorMessage(err)); }
  };
  const addOrder = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    try { await api.post(`/proceedings/${p.id}/orders`, { on: o.on, summary: o.summary, ...(o.status ? { status: o.status } : {}) }); toast('Order recorded. Directors named in it are alerted with the appeal date.'); setO({ on: '', summary: '', status: '' }); onSaved(); } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <Drawer title={`${p.kind} · ${p.docketRaw}`} kicker="IA register" onClose={onClose}>
      <ErrorBanner message={error} />
      <form className="form" onSubmit={save}>
        <Field id="ia-f" label="Filed on"><input id="ia-f" type="date" value={f.filedOn} onChange={(e) => setF({ ...f, filedOn: e.target.value })} /></Field>
        <Field id="ia-by" label="Filed by (a party)"><select id="ia-by" value={f.filedByPartyId} onChange={(e) => setF({ ...f, filedByPartyId: e.target.value })}><option value="">— not a party on the case —</option>{parties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        {!f.filedByPartyId && <Field id="ia-byn" label="Filed by (name)"><input id="ia-byn" value={f.filedByName} onChange={(e) => setF({ ...f, filedByName: e.target.value })} placeholder="The RP / a creditor not on the case" /></Field>}
        <fieldset className="card" style={{ padding: 8 }}><legend className="small">Against (respondents)</legend>
          {parties.map((x) => <label key={x.id} style={{ display: 'block' }}><input type="checkbox" checked={f.respondentPartyIds.includes(x.id)} onChange={() => setF({ ...f, respondentPartyIds: toggle(f.respondentPartyIds, x.id) })} /> {x.name}{x.kind === 'SUSPENDED_DIRECTOR' ? ' (director: will be alerted)' : ''}</label>)}
        </fieldset>
        <Field id="ia-p" label="Prayer" wide><textarea id="ia-p" rows={3} value={f.prayer} onChange={(e) => setF({ ...f, prayer: e.target.value })} style={{ width: '100%' }} /></Field>
        <fieldset className="card" style={{ padding: 8 }}><legend className="small">Relief sought under (avoidance and s.66)</legend>
          {RELIEF.map(([k, v]) => <label key={k} style={{ marginRight: 10 }}><input type="checkbox" checked={f.reliefSections.includes(k)} onChange={() => setF({ ...f, reliefSections: toggle(f.reliefSections, k) })} /> {v}</label>)}
        </fieldset>
        <Field id="ia-s" label="Status"><select id="ia-s" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{IA_STATUS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field id="ia-n" label="Next hearing"><input id="ia-n" type="date" value={f.nextHearingOn} onChange={(e) => setF({ ...f, nextHearingOn: e.target.value })} /></Field>
        <Field id="ia-i" label="Cause-list item"><input id="ia-i" value={f.nextItemNo} onChange={(e) => setF({ ...f, nextItemNo: e.target.value })} /></Field>
        <Field id="ia-r" label="Reply due (as fixed by the Bench)"><input id="ia-r" type="date" value={f.replyDueOn} onChange={(e) => setF({ ...f, replyDueOn: e.target.value })} /></Field>
        <div className="form-actions"><button className="btn primary">Save</button></div>
      </form>

      <h4>Orders</h4>
      {(p.orders ?? []).length === 0 ? <p className="note">No orders recorded.</p> : <div className="list">{(p.orders ?? []).map((x, i) => <div key={i} className="list-row"><span>{onDate(x.on)}</span><span className="small">{x.summary}</span></div>)}</div>}
      <form className="form" onSubmit={addOrder} style={{ marginTop: 8 }}>
        <Field id="io-d" label="Order date"><input id="io-d" type="date" value={o.on} onChange={(e) => setO({ ...o, on: e.target.value })} /></Field>
        <Field id="io-s" label="What the order says" wide><textarea id="io-s" rows={2} value={o.summary} onChange={(e) => setO({ ...o, summary: e.target.value })} style={{ width: '100%' }} /></Field>
        <Field id="io-t" label="New status (optional)"><select id="io-t" value={o.status} onChange={(e) => setO({ ...o, status: e.target.value })}><option value="">— unchanged —</option>{IA_STATUS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <div className="form-actions"><button className="btn">Record order</button></div>
      </form>
    </Drawer>
  );
}
