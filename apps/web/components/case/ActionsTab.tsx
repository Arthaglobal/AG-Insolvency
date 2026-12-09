'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, Drawer, ErrorBanner, Field, onDate, useToast } from '../ui';

interface Action { id: string; sourceType: string; sourceLabel: string; title: string; detail: string | null; ownerName: string; ownerUserId: string | null; dueOn: string; status: string; evidenceRequired: boolean; evidence: string | null; completedOn: string | null; droppedReason: string | null }

/** Actions from decisions and orders, and the Action Taken Report (saved as a document for the next notice). */
export function ActionsTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const caps = data.actingAs.capabilities;
  const prepare = caps.includes('COC_PREPARE') && data.case.status === 'ACTIVE';
  const approve = caps.includes('COC_APPROVE') && data.case.status === 'ACTIVE';
  const [rows, setRows] = useState<Action[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ title: '', detail: '', ownerName: '', dueOn: '', sourceLabel: '', evidenceRequired: true });
  const [asOf, setAsOf] = useState(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));

  const load = useCallback(() => { api.get<Action[]>('/actions').then(setRows).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); return false; } };

  const add = async (e: FormEvent) => {
    e.preventDefault(); setFe({});
    try {
      await api.post('/actions', { sourceType: 'OTHER', sourceLabel: f.sourceLabel, title: f.title, detail: f.detail || null, ownerName: f.ownerName, dueOn: f.dueOn, evidenceRequired: f.evidenceRequired });
      toast('Action assigned.'); setAdding(false); load();
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 className="title">Actions</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {prepare && <><input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="Report as on" /><button className="btn" onClick={() => void run(() => api.post('/actions/atr', { asOf }), 'Action Taken Report saved under Documents. Choose it as a paper for the next notice.')}>Save Action Taken Report</button></>}
          {prepare && <button className="btn primary" onClick={() => setAdding(true)}>New action</button>}
        </div>
      </div>
      <div className="note">Actions that follow a CoC decision are best added from the confirmed decision; you can also add any action here.</div>
      {rows === null ? <p className="note">Loading…</p> : rows.length === 0 ? <div className="empty">No actions.</div> : (
        <div className="list">{rows.map((a) => {
          const due = a.dueOn.slice(0, 10);
          const late = a.status === 'OPEN' && due < today;
          return (
            <div key={a.id} className="list-row">
              <div>
                <b>{a.title}</b> <span className="small">· {a.ownerName} · due {onDate(a.dueOn)} · from {a.sourceLabel}</span>
                {a.detail && <div className="small">{a.detail}</div>}
                {a.evidence && <div className="small">Evidence: {a.evidence} ({onDate(a.completedOn)})</div>}
                {a.droppedReason && <div className="small">Dropped: {a.droppedReason}</div>}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Chip state={a.status === 'DONE' ? 'VERIFIED' : a.status === 'DROPPED' ? 'CANCELLED' : late ? 'FAILED' : 'PROPOSED'}>{a.status === 'OPEN' && late ? 'overdue' : a.status.toLowerCase()}</Chip>
                {a.status === 'OPEN' && <button className="linkbtn" onClick={() => { const evidence = window.prompt(a.evidenceRequired ? 'Evidence that it is done:' : 'Note (optional):'); if (evidence !== null) void run(() => api.post(`/actions/${a.id}/complete`, { evidence: evidence || null }), 'Marked done.'); }}>Mark done</button>}
                {a.status === 'OPEN' && approve && <button className="linkbtn" onClick={() => { const reason = window.prompt('Why is this action dropped?'); if (reason) void run(() => api.post(`/actions/${a.id}/drop`, { reason }), 'Dropped.'); }}>Drop</button>}
              </div>
            </div>
          );
        })}</div>
      )}
      {adding && (
        <Drawer title="New action" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="form-grid">
            <Field id="at" label="What is to be done" error={fe.title}><input id="at" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="ad" label="Details (optional)"><textarea id="ad" rows={3} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} /></Field>
            <Field id="as" label="Where it comes from (order, meeting …)" error={fe.sourceLabel}><input id="as" value={f.sourceLabel} onChange={(e) => setF({ ...f, sourceLabel: e.target.value })} /></Field>
            <Field id="ao" label="Owner" error={fe.ownerName}><input id="ao" value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
            <Field id="au" label="Due on" error={fe.dueOn}><input id="au" type="date" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} /></Field>
            <label className="small"><input type="checkbox" checked={f.evidenceRequired} onChange={(e) => setF({ ...f, evidenceRequired: e.target.checked })} /> Evidence needed to mark it done</label>
            <div className="form-actions"><button className="btn primary">Assign</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
