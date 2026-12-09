'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, Field, onDate, useToast } from '../ui';
import { PrivatePapers } from './PrivatePapers';

interface Chapter { key: string; title: string; guidance: string; basis: string; mandatory: boolean }
interface PlanRow { id: string; title: string; version: number; status: string; planValue: string | null; submittedOn: string | null; updatedAt: string; missing: number }
interface DepositRow { id: string; kind: string; kindLabel: string; amount: string; dueOn: string | null; paidOn: string | null; validTill: string | null; reference: string | null; bank: string | null; status: string; statusLabel: string; notes: string | null }
interface Overview { plans: PlanRow[]; deposits: DepositRow[]; help: { id: string; kind: string; message: string; status: string; createdAt: string }[]; model: Chapter[]; reasons: Record<string, string>; depositKinds: Record<string, string>; depositStatus: Record<string, string>; modelPlanNote: string; privacy: string }
interface Plan { id: string; title: string; version: number; status: string; planValue: string | null; submittedOn: string | null; updatedAt: string; sections: Record<string, string>; missing: string[]; words: number; versions: { version: number; reasonLabel: string; reasonNote: string | null; planValue: string | null; createdAt: string }[] }

const rupees = (s: string | null) => (s ? `₹${Number(s).toLocaleString('en-IN')}` : '—');
const SUBS = [['model', 'Model plan'], ['draft', 'Draft and revise'], ['deposits', 'Deposits and guarantees'], ['help', 'Ask VRC to help']] as const;

/** The resolution applicant's plan workspace: model plan, drafting and revising, deposits and guarantees. */
export function ResolutionPlanTab({ api, initialSub }: { api: CaseApi; initialSub?: string | null }) {
  const toast = useToast();
  const [o, setO] = useState<Overview | null>(null);
  const [sub, setSub] = useState<(typeof SUBS)[number][0]>(SUBS.some(([k]) => k === initialSub) ? (initialSub as (typeof SUBS)[number][0]) : 'model');
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [revising, setRevising] = useState<{ reason: string; note: string } | null>(null);
  const [dep, setDep] = useState<Record<string, string> | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [help, setHelp] = useState({ kind: 'DRAFT_PLAN', message: '' });

  const load = useCallback(() => { api.get<Overview>('/applicant').then(setO).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const openPlan = async (id: string) => { try { setPlan(await api.get<Plan>(`/applicant/plans/${id}`)); setDirty(false); setSub('draft'); } catch (e) { setError(errorMessage(e)); } };

  const newPlan = async () => {
    try { const r = await api.post<{ id: string }>('/applicant/plans', { title: 'Resolution plan' }); toast('Plan started. Fill it chapter by chapter.'); load(); await openPlan(r.id); } catch (e) { setError(errorMessage(e)); }
  };
  const save = async () => {
    if (!plan) return;
    try { const r = await api.post<{ missing: string[] }>(`/applicant/plans/${plan.id}`, { title: plan.title, sections: plan.sections, planValue: plan.planValue ?? '' }); setPlan({ ...plan, missing: r.missing }); setDirty(false); toast('Saved.'); load(); }
    catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); }
  };
  const revise = async (e: FormEvent) => {
    e.preventDefault(); if (!plan || !revising) return;
    try { if (dirty) await save(); await api.post(`/applicant/plans/${plan.id}/revise`, { reason: revising.reason, note: revising.note || undefined }); setRevising(null); toast('Version kept. You are now editing the revised plan.'); await openPlan(plan.id); load(); } catch (err) { setError(errorMessage(err)); }
  };
  const markSubmitted = async () => {
    if (!plan) return;
    try { await api.post(`/applicant/plans/${plan.id}/submitted`, { submittedOn: new Date().toISOString().slice(0, 10) }); toast('Recorded as submitted to the RP today.'); await openPlan(plan.id); load(); } catch (e) { setError(errorMessage(e)); }
  };
  const saveDeposit = async (e: FormEvent) => {
    e.preventDefault(); if (!dep) return; setFe({});
    const { id, ...body } = dep;
    try { await api.post(id ? `/applicant/deposits/${id}` : '/applicant/deposits', { ...body, amount: body.amount?.replace(/,/g, '') ?? '' }); toast('Saved.'); setDep(null); load(); } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };
  const askHelp = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post('/applicant/help', help); toast('Sent to VRC. We will contact you.'); setHelp({ ...help, message: '' }); load(); } catch (err) { setError(errorMessage(err)); }
  };

  if (!o) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Resolution plan</h2></div>
      <div className="note">{o.privacy}</div>
      <div className="section-buttons sub" style={{ marginTop: 10 }}>{SUBS.map(([k, l]) => <button key={k} className="section-btn" aria-current={sub === k ? 'page' : undefined} onClick={() => setSub(k)}>{l}</button>)}</div>

      {sub === 'model' && (
        <div style={{ marginTop: 12 }}>
          <div className="banner info">{o.modelPlanNote} A complete plan usually runs to 100–200 pages with annexures. <b>Draft guidance for checking with your advisers.</b></div>
          <div className="list">{o.model.map((c, i) => (
            <div key={c.key} className="list-row">
              <b>{i + 1}. {c.title}</b>{c.mandatory && <span className="chip info" style={{ marginLeft: 6 }}>required</span>}
              <div className="note">{c.guidance}</div>
              <div className="small mono">{c.basis}</div>
            </div>
          ))}</div>
          <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => void newPlan()}>Start a plan from this model</button></div>
        </div>
      )}

      {sub === 'draft' && (
        <div style={{ marginTop: 12 }}>
          {!plan ? (
            <>
              {o.plans.length === 0 ? <div className="empty">No plan yet.</div> : (
                <div className="list">{o.plans.map((p) => (
                  <button key={p.id} className="list-row btn" style={{ textAlign: 'left' }} onClick={() => void openPlan(p.id)}>
                    <b>{p.title}</b> · version {p.version} · {p.status === 'SUBMITTED' ? `submitted ${onDate(p.submittedOn!)}` : 'draft'} · plan value {rupees(p.planValue)}{p.missing ? ` · ${p.missing} required chapter${p.missing === 1 ? '' : 's'} to write` : ' · all required chapters written'}
                  </button>
                ))}</div>
              )}
              <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => void newPlan()}>Start a new plan</button></div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="linkbtn" onClick={() => { setPlan(null); load(); }}>← All plans</button>
                <span className="chip">{plan.status === 'SUBMITTED' ? `Version ${plan.version} · submitted ${onDate(plan.submittedOn!)}` : `Version ${plan.version} · draft`}</span>
                <span className="note">{plan.words.toLocaleString('en-IN')} words · {plan.missing.length ? `${plan.missing.length} required chapters still empty` : 'all required chapters written'}</span>
              </div>
              <div className="form card" style={{ margin: '10px 0' }}>
                <Field id="pl-title" label="Title"><input id="pl-title" value={plan.title} onChange={(e) => { setPlan({ ...plan, title: e.target.value }); setDirty(true); }} /></Field>
                <Field id="pl-val" label="Plan value offered (₹)" error={fe.planValue}><input id="pl-val" inputMode="decimal" value={plan.planValue ?? ''} onChange={(e) => { setPlan({ ...plan, planValue: e.target.value.replace(/,/g, '') }); setDirty(true); }} /></Field>
              </div>
              <div className="list">{o.model.map((c, i) => {
                const text = plan.sections[c.key] ?? '';
                return (
                  <div key={c.key} className="list-row">
                    <button className="linkbtn" style={{ fontWeight: 600 }} onClick={() => setOpen(open === c.key ? null : c.key)}>{open === c.key ? '▾' : '▸'} {i + 1}. {c.title}</button>
                    <span className="note"> · {text.trim() ? `${text.split(/\s+/).filter(Boolean).length} words` : c.mandatory ? 'required – empty' : 'optional – empty'}</span>
                    {open === c.key && (
                      <div style={{ marginTop: 6 }}>
                        <div className="note">{c.guidance} <span className="mono small">({c.basis})</span></div>
                        <textarea rows={14} style={{ width: '100%', marginTop: 6 }} value={text} onChange={(e) => { setPlan({ ...plan, sections: { ...plan.sections, [c.key]: e.target.value } }); setDirty(true); }} />
                      </div>
                    )}
                  </div>
                );
              })}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button className="btn primary" disabled={!dirty} onClick={() => void save()}>{dirty ? 'Save' : 'Saved'}</button>
                <button className="btn" onClick={() => setRevising({ reason: 'RP_ASKED', note: '' })}>Revise the plan</button>
                {plan.status !== 'SUBMITTED' && <button className="btn" onClick={() => void markSubmitted()}>Record as submitted to the RP</button>}
              </div>
              {revising && (
                <form onSubmit={revise} className="form card" style={{ marginTop: 10 }}>
                  <h4>Revise the plan</h4>
                  <div className="note">Version {plan.version} is kept as it stands; you carry on editing version {plan.version + 1}.</div>
                  <Field id="rv-r" label="Why"><select id="rv-r" value={revising.reason} onChange={(e) => setRevising({ ...revising, reason: e.target.value })}>{Object.entries(o.reasons).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                  <Field id="rv-n" label="Note (what changes)" wide><input id="rv-n" value={revising.note} onChange={(e) => setRevising({ ...revising, note: e.target.value })} placeholder="For example: RP asked to raise the upfront payment to OCs; we add ₹2 crore to the plan value" /></Field>
                  <div style={{ display: 'flex', gap: 8 }}><button className="btn primary">Keep version {plan.version} and revise</button><button type="button" className="btn" onClick={() => setRevising(null)}>Cancel</button></div>
                </form>
              )}
              {plan.versions.length > 0 && (
                <div className="card" style={{ marginTop: 12 }}>
                  <h4>Earlier versions</h4>
                  <div className="list">{plan.versions.map((v) => <div key={v.version} className="list-row">Version {v.version} · {onDate(v.createdAt)} · {v.reasonLabel}{v.reasonNote ? ` – ${v.reasonNote}` : ''} · plan value {rupees(v.planValue)}</div>)}</div>
                </div>
              )}
              <PrivatePapers api={api} category="RESOLUTION_PLAN" heading="Plan documents (Word / PDF versions, annexures)" hint="Upload the full plan document and its annexures here; each upload keeps its versions." />
            </>
          )}
        </div>
      )}

      {sub === 'deposits' && (
        <div style={{ marginTop: 12 }}>
          <div className="note">The RP usually asks applicants for a non-refundable application fee and, from the successful applicant, a performance bank guarantee (reg. 36B(4A)); some processes also ask for earnest money. Keep each one here with its due date, payment or guarantee details and validity.</div>
          {o.deposits.length === 0 ? <div className="empty">Nothing recorded yet.</div> : (
            <div className="table-wrap"><table className="reg">
              <thead><tr><th>What</th><th>Amount</th><th>Due</th><th>Paid / issued</th><th>Reference</th><th>Valid till</th><th>Status</th><th></th></tr></thead>
              <tbody>{o.deposits.map((x) => (
                <tr key={x.id}>
                  <td>{x.kindLabel}{x.notes ? <div className="small">{x.notes}</div> : null}</td><td>{rupees(x.amount)}</td><td>{x.dueOn ? onDate(x.dueOn) : '—'}</td><td>{x.paidOn ? onDate(x.paidOn) : '—'}</td>
                  <td>{x.reference ?? '—'}{x.bank ? <div className="small">{x.bank}</div> : null}</td><td>{x.validTill ? onDate(x.validTill) : '—'}</td><td>{x.statusLabel}</td>
                  <td><button className="linkbtn" onClick={() => setDep({ id: x.id, kind: x.kind, amount: x.amount, dueOn: x.dueOn ?? '', paidOn: x.paidOn ?? '', validTill: x.validTill ?? '', reference: x.reference ?? '', bank: x.bank ?? '', status: x.status, notes: x.notes ?? '' })}>Edit</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {!dep && <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => setDep({ kind: 'APPLICATION_FEE', amount: '', dueOn: '', paidOn: '', validTill: '', reference: '', bank: '', status: 'DUE', notes: '' })}>Add a fee, deposit or guarantee</button></div>}
          {dep && (
            <form onSubmit={saveDeposit} className="form card" style={{ marginTop: 10 }}>
              <Field id="dp-k" label="What"><select id="dp-k" value={dep.kind} onChange={(e) => setDep({ ...dep, kind: e.target.value })}>{Object.entries(o.depositKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field id="dp-a" label="Amount (₹)" error={fe.amount}><input id="dp-a" inputMode="decimal" value={dep.amount} onChange={(e) => setDep({ ...dep, amount: e.target.value })} /></Field>
              <Field id="dp-s" label="Status"><select id="dp-s" value={dep.status} onChange={(e) => setDep({ ...dep, status: e.target.value })}>{Object.entries(o.depositStatus).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field id="dp-d" label="Due on"><input id="dp-d" type="date" value={dep.dueOn} onChange={(e) => setDep({ ...dep, dueOn: e.target.value })} /></Field>
              <Field id="dp-p" label="Paid / issued on"><input id="dp-p" type="date" value={dep.paidOn} onChange={(e) => setDep({ ...dep, paidOn: e.target.value })} /></Field>
              <Field id="dp-v" label="Valid till (guarantee)"><input id="dp-v" type="date" value={dep.validTill} onChange={(e) => setDep({ ...dep, validTill: e.target.value })} /></Field>
              <Field id="dp-r" label="UTR / BG number"><input id="dp-r" value={dep.reference} onChange={(e) => setDep({ ...dep, reference: e.target.value })} /></Field>
              <Field id="dp-b" label="Bank"><input id="dp-b" value={dep.bank} onChange={(e) => setDep({ ...dep, bank: e.target.value })} /></Field>
              <Field id="dp-n" label="Notes" wide><input id="dp-n" value={dep.notes} onChange={(e) => setDep({ ...dep, notes: e.target.value })} /></Field>
              <div style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setDep(null)}>Cancel</button></div>
            </form>
          )}
          <PrivatePapers api={api} category="DEPOSIT" heading="Receipts and guarantee copies" />
        </div>
      )}

      {sub === 'help' && (
        <div style={{ marginTop: 12 }}>
          <div className="note">VRC can draft your resolution plan (typically 100–200 pages with annexures), revise it when the RP asks or when you want to improve your bid, and arrange an independent valuation.</div>
          <form onSubmit={askHelp} className="form card" style={{ marginTop: 10 }}>
            <Field id="hp-k" label="What do you need"><select id="hp-k" value={help.kind} onChange={(e) => setHelp({ ...help, kind: e.target.value })}><option value="DRAFT_PLAN">Draft our resolution plan</option><option value="REVISE_PLAN">Revise our resolution plan</option><option value="VALUATION">Independent valuation of the company</option><option value="OTHER">Something else</option></select></Field>
            <Field id="hp-m" label="Details" wide><textarea id="hp-m" rows={4} value={help.message} onChange={(e) => setHelp({ ...help, message: e.target.value })} placeholder="Timelines, the RFRP's due date, who to contact…" /></Field>
            <div><button className="btn primary">Send to VRC</button></div>
          </form>
          {o.help.length > 0 && <div className="list" style={{ marginTop: 10 }}>{o.help.map((h) => <div key={h.id} className="list-row">{onDate(h.createdAt)} · {h.kind.replace(/_/g, ' ').toLowerCase()} · {h.status.toLowerCase()} · <span className="note">{h.message}</span></div>)}</div>}
        </div>
      )}
    </section>
  );
}
