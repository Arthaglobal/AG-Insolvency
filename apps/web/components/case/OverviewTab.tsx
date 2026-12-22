'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview, ROUTE_LABEL } from '../../lib/types';
import { ErrorBanner, Field, onDate, useToast } from '../ui';
import { AppointmentPanel } from './AppointmentPanel';
import { IA_STATUS, IaRegisterDrawer } from './IaRegisterDrawer';

interface PlanSummary { summary: { total: number; done: number; overdue: number; dueSoon: number }; milestones: { key: string; title: string; dueOn: string | null; overdueDays: number; dueSoon: boolean; status: string }[] }

/** Where the process stands: overdue and upcoming steps from the model timeline. */
function ProcessStrip({ api, caseId }: { api: CaseApi; caseId: string }) {
  const [p, setP] = useState<PlanSummary | null>(null);
  useEffect(() => { api.get<PlanSummary>('/process').then(setP).catch(() => setP(null)); }, [api]);
  if (!p) return null;
  const overdue = p.milestones.filter((m) => m.overdueDays > 0).sort((a, b) => b.overdueDays - a.overdueDays).slice(0, 4);
  const soon = p.milestones.filter((m) => m.dueSoon).slice(0, 4);
  return (
    <div className="card">
      <div className="view-head"><h4>Where the process stands</h4><a className="btn" href={`/cases/${caseId}?tab=process`}>Open the process plan</a></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><span className="chip APPROVED">{p.summary.done} of {p.summary.total} steps done</span>{p.summary.overdue > 0 ? <span className="chip late">{p.summary.overdue} overdue</span> : <span className="chip APPROVED">nothing overdue</span>}{p.summary.dueSoon > 0 && <span className="chip info">{p.summary.dueSoon} due in 14 days</span>}</div>
      {overdue.length > 0 && <div className="note"><b>Overdue:</b> {overdue.map((m) => `${m.title} (${m.overdueDays} days)`).join(' · ')}</div>}
      {soon.length > 0 && <div className="note"><b>Coming up:</b> {soon.map((m) => `${m.title}${m.dueOn ? ` by ${onDate(m.dueOn)}` : ''}`).join(' · ')}</div>}
    </div>
  );
}

const FORUMS = ['NCLT', 'NCLAT', 'SUPREME_COURT', 'HIGH_COURT', 'DRT', 'OTHER'];
const PARTY_KINDS: [string, string][] = [['FINANCIAL_CREDITOR', 'Financial creditor'], ['OPERATIONAL_CREDITOR', 'Operational creditor'], ['SUSPENDED_DIRECTOR', 'Suspended director'], ['RESOLUTION_APPLICANT', 'Resolution applicant'], ['OTHER', 'Other']];
const PARTY_LABEL: Record<string, string> = { CORPORATE_DEBTOR: 'Corporate debtor', ...Object.fromEntries(PARTY_KINDS) };

export function OverviewTab({ api, data, onChanged }: { api: CaseApi; data: CaseOverview; onChanged: () => void }) {
  const toast = useToast();
  const canEdit = data.actingAs.capabilities.includes('CASE_EDIT') && data.case.status === 'ACTIVE';
  const c = data.case;
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ debtorName: c.debtorName, debtorCin: c.debtorCin ?? '', route: c.route, commencementDate: c.commencementDate?.slice(0, 10) ?? '', provenance: c.provenance ?? '' });
  const [p, setP] = useState({ forum: 'NCLT', bench: '', docketRaw: '', kind: '', decidedOn: '' });
  const [party, setParty] = useState({ kind: 'FINANCIAL_CREDITOR', name: '', identifier: '' });
  const [iaOpen, setIaOpen] = useState<string | null>(null);
  const iaFor = data.proceedings.find((x) => x.id === iaOpen) ?? null;
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null);
    setFe({});
    try {
      await fn();
      toast(done);
      onChanged();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError) setFe(e.fieldErrors());
      return false;
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.patch('', { ...f, debtorCin: f.debtorCin || null, commencementDate: f.commencementDate || null, provenance: f.provenance || null }, c.version), 'Case details saved.')) setEditing(false);
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="card">
        <div className="view-head"><h2 className="title">Case details</h2>{canEdit && !editing && <button className="btn" onClick={() => setEditing(true)}>Edit</button>}</div>
        {!editing ? (
          <dl className="kv">
            <dt>Corporate debtor</dt><dd>{c.debtorName}</dd>
            <dt>CIN / LLPIN</dt><dd className="mono">{c.debtorCin ?? '—'}</dd>
            <dt>Process</dt><dd>{ROUTE_LABEL[c.route] ?? c.route}</dd>
            <dt>Commencement date</dt><dd>{onDate(c.commencementDate)}</dd>
            <dt>Source of these details</dt><dd>{c.provenance ?? '—'}</dd>
            <dt>Status</dt><dd>{c.status}</dd>
          </dl>
        ) : (
          <form onSubmit={save} className="grid2">
            <Field id="dn" label="Corporate debtor" error={fe.debtorName} wide><input id="dn" value={f.debtorName} onChange={(e) => setF({ ...f, debtorName: e.target.value })} /></Field>
            <Field id="dc" label="CIN / LLPIN" error={fe.debtorCin}><input id="dc" className="mono" value={f.debtorCin} onChange={(e) => setF({ ...f, debtorCin: e.target.value.toUpperCase() })} /></Field>
            <Field id="rt" label="Process"><select id="rt" value={f.route} onChange={(e) => setF({ ...f, route: e.target.value })}>{Object.entries(ROUTE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field id="cd" label="Commencement date" error={fe.commencementDate}><input id="cd" type="date" value={f.commencementDate} onChange={(e) => setF({ ...f, commencementDate: e.target.value })} /></Field>
            <Field id="pv" label="Source of these details" wide><input id="pv" value={f.provenance} onChange={(e) => setF({ ...f, provenance: e.target.value })} /></Field>
            <div className="form-actions" style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
              <button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        <h2 className="title">Proceedings</h2>
        {data.proceedings.length === 0 ? <div className="empty">No proceedings recorded.</div> : (
          <div className="list">{data.proceedings.map((x) => (
            <div key={x.id} className="list-row"><span><b>{x.forum.replace('_', ' ')}</b>{x.bench ? `, ${x.bench}` : ''} · <span className="mono">{x.docketRaw}</span></span><span className="small">{x.kind}{x.status && x.status !== 'PENDING' ? ` · ${IA_STATUS.find(([k]) => k === x.status)?.[1] ?? x.status}` : ''}{x.nextHearingOn ? ` · next ${onDate(x.nextHearingOn)}` : ''}{x.decidedOn ? ` · decided ${onDate(x.decidedOn)}` : ''}{x.respondentPartyIds?.length ? ` · against ${x.respondentPartyIds.length}` : ''}{canEdit && <> · <button className="linkbtn" onClick={() => setIaOpen(x.id)}>IA register</button></>}</span></div>
          ))}</div>
        )}
        {canEdit && (
          <form className="grid2" style={{ marginTop: 10 }} onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post('/proceedings', { ...p, bench: p.bench || null, decidedOn: p.decidedOn || null }), 'Proceeding added.')) setP({ forum: 'NCLT', bench: '', docketRaw: '', kind: '', decidedOn: '' }); }}>
            <Field id="pf" label="Forum"><select id="pf" value={p.forum} onChange={(e) => setP({ ...p, forum: e.target.value })}>{FORUMS.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field id="pb" label="Bench"><input id="pb" value={p.bench} onChange={(e) => setP({ ...p, bench: e.target.value })} placeholder="Hyderabad" /></Field>
            <Field id="pd" label="Docket number" error={fe.docketRaw}><input id="pd" value={p.docketRaw} onChange={(e) => setP({ ...p, docketRaw: e.target.value })} placeholder="CP (IB) No. 123/7/HDB/2026" /></Field>
            <Field id="pk" label="What it is" error={fe.kind}><input id="pk" value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value })} placeholder="Section 7 application" /></Field>
            <Field id="po" label="Decided on"><input id="po" type="date" value={p.decidedOn} onChange={(e) => setP({ ...p, decidedOn: e.target.value })} /></Field>
            <div className="form-actions"><button className="btn">Add proceeding</button></div>
          </form>
        )}
      </div>

      <div className="card">
        <h2 className="title">Parties</h2>
        <div className="list">{data.parties.map((x) => (
          <div key={x.id} className="list-row"><span>{x.name}</span><span className="small">{PARTY_LABEL[x.kind] ?? x.kind}{x.identifier ? ` · ${x.identifier}` : ''}</span></div>
        ))}</div>
        {canEdit && (
          <form className="grid2" style={{ marginTop: 10 }} onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post('/parties', { ...party, identifier: party.identifier || null }), 'Party added.')) setParty({ kind: 'FINANCIAL_CREDITOR', name: '', identifier: '' }); }}>
            <Field id="yk" label="Kind"><select id="yk" value={party.kind} onChange={(e) => setParty({ ...party, kind: e.target.value })}>{PARTY_KINDS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field id="yn" label="Name" error={fe.name}><input id="yn" value={party.name} onChange={(e) => setParty({ ...party, name: e.target.value })} /></Field>
            <Field id="yi" label="CIN / PAN (optional)"><input id="yi" value={party.identifier} onChange={(e) => setParty({ ...party, identifier: e.target.value })} /></Field>
            <div className="form-actions"><button className="btn">Add party</button></div>
          </form>
        )}
      </div>
      {iaFor && <IaRegisterDrawer api={api} p={iaFor} parties={data.parties} onClose={() => setIaOpen(null)} onSaved={onChanged} />}
      <ProcessStrip api={api} caseId={c.id} />
      <AppointmentPanel api={api} data={data} />
    </section>
  );
}
