'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, Field, onDate, useToast } from '../ui';

interface Milestone { key: string; workstream: string; title: string; ref: string; day: number | null; norm: string; owner: string; note?: string; dueOn: string | null; status: string; doneOn: string | null; overdueDays: number; dueSoon: boolean; ownerName?: string | null; evidence?: string | null; customDue?: boolean }
interface Summary { total: number; done: number; overdue: number; dueSoon: number; notApplicable: number }
interface Pufe { id: string; kind: string; kindLabel: string; counterparty: string; relatedParty: boolean; description: string; amount: string | null; transactionOn: string | null; status: string; auditorName: string | null; opinionOn: string | null; determinationOn: string | null; applicationRef: string | null; applicationOn: string | null; orderRef: string | null; orderOn: string | null; droppedReason: string | null; concernsPartyIds?: string[]; sharedWithConcerned?: boolean }
interface Plan { id: string; applicantName: string; receivedOn: string; planValue: string | null; status: string; complianceNote: string | null; decisionId: string | null; orderRef: string | null; orderOn: string | null ; distribution?: Dist[] | null }
interface Dist { cls: string; admitted: string; payable: string }
interface Data { planSummary?: { received: number; putToVote: number; approved: boolean }; waterfall?: { order: string[]; ref: string; floor: string; floorRef: string }; msme?: boolean; sector: string | null; sectorLabel: string | null; sectors: { code: string; label: string }[]; playbook: { sector: string; version: number; status: string; steps: number } | null; pack: { id: string; version: number; status: string; note: string | null }; commencement: string | null; today: string; excludedDays: number; workstreams: { key: string; label: string; summary: Summary }[]; summary: Summary; milestones: Milestone[]; pufe: Pufe[]; pufeKinds: { code: string; label: string }[]; plans: Plan[] }

const STATUS_LABEL: Record<string, string> = { PENDING: 'pending', IN_PROGRESS: 'in progress', DONE: 'done', NOT_APPLICABLE: 'n/a' };
const PUFE_NEXT: Record<string, string[]> = { SUSPECTED: ['UNDER_REVIEW', 'DROPPED'], UNDER_REVIEW: ['DETERMINED', 'DROPPED'], DETERMINED: ['APPLICATION_FILED', 'DROPPED'], APPLICATION_FILED: ['ORDERED'], ORDERED: [], DROPPED: [] };
const PLAN_NEXT: Record<string, string[]> = { RECEIVED: ['COMPLIANT', 'NON_COMPLIANT', 'WITHDRAWN'], COMPLIANT: ['PUT_TO_VOTE', 'WITHDRAWN'], NON_COMPLIANT: ['COMPLIANT', 'WITHDRAWN'], PUT_TO_VOTE: ['APPROVED_BY_COC', 'REJECTED_BY_COC'], APPROVED_BY_COC: ['SUBMITTED_TO_AA'], REJECTED_BY_COC: [], SUBMITTED_TO_AA: ['APPROVED_BY_AA'], APPROVED_BY_AA: [], WITHDRAWN: [] };
const nice = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const rs = (s: string | null) => (s ? `₹ ${Number(s).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '');

/**
 * The RP's process plan: the model timeline by workstream (going concern, claims, PUFE, resolution,
 * court), with due dates that move with the CIRP clock; the register of avoidance transactions; and
 * the resolution-plan track.
 */
export function ProcessTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const a = data.actingAs;
  const plans = (a.isAppointed || a.rights.maker.includes('CASE')) && data.case.status === 'ACTIVE';
  const team = a.isAppointed || a.capacity === 'COORDINATOR';
  const directors = team ? data.parties.filter((p) => p.kind === 'SUSPENDED_DIRECTOR') : [];
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string>(a.capacity === 'RESOLUTION_APPLICANT' ? 'RESOLUTION' : 'CLAIMS');
  const [marking, setMarking] = useState<{ key: string; status: string; doneOn: string; evidence: string; note: string } | null>(null);
  const [addingPufe, setAddingPufe] = useState(false);
  const [pf, setPf] = useState({ kind: 'PREFERENTIAL', counterparty: '', relatedParty: false, description: '', amount: '', transactionOn: '', auditorName: '' });
  const [movingPufe, setMovingPufe] = useState<{ id: string; status: string; determinationOn: string; applicationRef: string; applicationOn: string; orderRef: string; orderOn: string; reason: string } | null>(null);
  const [addingPlan, setAddingPlan] = useState(false);
  const [pl, setPl] = useState({ applicantName: '', receivedOn: '', planValue: '', notes: '' });
  const [movingPlan, setMovingPlan] = useState<{ id: string; status: string; decisionId: string; orderRef: string; orderOn: string; reason: string } | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE'>('OPEN');

  const load = useCallback(() => { api.get<Data>('/process').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setFe({}); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const today = d.today;
  const shown = d.milestones.filter((m) => m.workstream === open).filter((m) => filter === 'ALL' || (filter === 'OPEN' ? m.status !== 'DONE' && m.status !== 'NOT_APPLICABLE' : m.overdueDays > 0));

  const mark = async (e: FormEvent) => {
    e.preventDefault(); if (!marking) return;
    if (await run(() => api.post(`/process/milestones/${marking.key}`, { status: marking.status, doneOn: marking.doneOn || null, evidence: marking.evidence || null, note: marking.note || null }), 'Step updated.')) setMarking(null);
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Process plan</h2><span className="note">{d.commencement ? `Day ${Math.round((Date.parse(today) - Date.parse(d.commencement)) / 86_400_000)} · ${d.summary.done}/${d.summary.total} steps done` : 'Record the commencement date to date the plan.'}</span></div>
      {d.pack.note && <div className="banner warn">{d.pack.note}</div>}
      {team && (
        <div className="note" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Kind of business:</span>
          {plans ? <select value={d.sector ?? ''} onChange={(e) => void run(() => api.post('/process/sector', { sector: e.target.value }), 'Sector set; its first-30-days steps are in the Running the company workstream.')}><option value="" disabled>Choose…</option>{d.sectors.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</select> : <b>{d.sectorLabel ?? 'not set'}</b>}
          {d.sector && !d.playbook && <span>(no sector playbook yet for this kind of business; the general steps apply)</span>}
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={Boolean(d.msme)} disabled={!plans} onChange={(e) => void run(() => api.post('/process/msme', { msme: e.target.checked }), e.target.checked ? 'Marked as an MSME: promoters may bid (s.240A).' : 'Not an MSME.')} /> MSME (s.240A)</label>
          {d.playbook && <span>· {d.playbook.steps} playbook steps, {d.playbook.status.toLowerCase()} v{d.playbook.version} — to be corrected from the practice&apos;s experience</span>}
        </div>
      )}
      {!d.commencement && <div className="banner warn">Without the commencement date the model days cannot be turned into dates. Set it under Case details.</div>}

      <div className="cards">
        {d.workstreams.map((w) => (
          <button key={w.key} className={`card ws ${open === w.key ? 'current' : ''}`} onClick={() => setOpen(w.key)} style={{ textAlign: 'left', cursor: 'pointer' }}>
            <h4>{w.label}</h4>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="chip APPROVED">{w.summary.done} done</span>
              {w.summary.overdue > 0 && <span className="chip late">{w.summary.overdue} overdue</span>}
              {w.summary.dueSoon > 0 && <span className="chip info">{w.summary.dueSoon} due in 14 days</span>}
              <span className="chip SUPERSEDED">{w.summary.total - w.summary.done - w.summary.notApplicable} open</span>
            </div>
          </button>
        ))}
      </div>

      <div className="view-head" style={{ marginTop: 14 }}>
        <h3 className="title" style={{ fontSize: 16 }}>{d.workstreams.find((w) => w.key === open)?.label}</h3>
        <div style={{ display: 'flex', gap: 6 }}>{(['OPEN', 'OVERDUE', 'ALL'] as const).map((f) => <button key={f} className="chipbtn" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'OPEN' ? 'Open' : f === 'OVERDUE' ? 'Overdue' : 'All'}</button>)}</div>
      </div>
      {shown.length === 0 ? <div className="empty">Nothing here with this filter.</div> : (
        <div className="list">{shown.map((m) => (
          <div key={m.key} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip state={m.status === 'DONE' ? 'APPROVED' : m.overdueDays > 0 ? 'late' : m.status === 'IN_PROGRESS' ? 'CHECKED' : m.status === 'NOT_APPLICABLE' ? 'SUPERSEDED' : 'PROPOSED'}>{m.overdueDays > 0 ? `${m.overdueDays} days overdue` : STATUS_LABEL[m.status]}</Chip>
              <b>{m.title}</b>
              <span className="note">{m.ref}{m.day !== null ? ` · T+${m.day}` : ''}{m.dueOn ? ` · due ${onDate(m.dueOn)}${m.customDue ? ' (set for this case)' : ''}` : ''} · {m.owner}</span>
              {m.dueSoon && <span className="chip info">due soon</span>}
            </div>
            <div className="note">{m.norm}{m.note ? ` · ${m.note}` : ''}{m.doneOn ? ` · done ${onDate(m.doneOn)}` : ''}{m.evidence ? ` · ${m.evidence}` : ''}</div>
            {plans && m.status !== 'DONE' && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                {m.status === 'PENDING' && <button className="btn" onClick={() => void run(() => api.post(`/process/milestones/${m.key}`, { status: 'IN_PROGRESS' }), 'Marked in progress.')}>Start</button>}
                <button className="btn good" onClick={() => setMarking({ key: m.key, status: 'DONE', doneOn: today, evidence: '', note: '' })}>Mark done</button>
                {m.status !== 'NOT_APPLICABLE' && <button className="btn" onClick={() => setMarking({ key: m.key, status: 'NOT_APPLICABLE', doneOn: '', evidence: '', note: '' })}>Not applicable</button>}
              </div>
            )}
            {marking?.key === m.key && (
              <form onSubmit={mark} className="form">
                {marking.status === 'DONE' && <>
                  <Field id="doneOn" label="Done on" error={fe.doneOn}><input id="doneOn" type="date" value={marking.doneOn} onChange={(e) => setMarking({ ...marking, doneOn: e.target.value })} /></Field>
                  <Field id="evidence" label="Evidence (order, filing, document, email)" error={fe.evidence} wide><input id="evidence" value={marking.evidence} onChange={(e) => setMarking({ ...marking, evidence: e.target.value })} /></Field>
                </>}
                {marking.status === 'NOT_APPLICABLE' && <Field id="why" label="Why it does not apply" error={fe.note} wide><input id="why" value={marking.note} onChange={(e) => setMarking({ ...marking, note: e.target.value })} /></Field>}
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setMarking(null)}>Cancel</button></div>
              </form>
            )}
          </div>
        ))}</div>
      )}

      {open === 'PUFE' && team && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="view-head"><h4>Avoidance transactions under review</h4>{plans && <button className="btn primary" onClick={() => setAddingPufe(true)}>Record a transaction</button>}</div>
          <div className="note">Look-back from commencement: 1 year (2 years for related parties) for preferential and undervalued transactions; 2 years for extortionate credit; none for fraudulent trading. To be confirmed by the legal reviewer. An application filed before the Bench opens a CP‑4 under Filings.</div>
          {d.pufe.length === 0 ? <div className="empty">No transactions recorded.</div> : (
            <div className="list">{d.pufe.map((t) => (
              <div key={t.id} className="list-row" style={{ display: 'block' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Chip state={t.status === 'ORDERED' ? 'APPROVED' : t.status === 'DROPPED' ? 'SUPERSEDED' : 'CHECKED'}>{nice(t.status)}</Chip>
                  <b>{t.counterparty}</b>{t.relatedParty && <span className="chip info">related party</span>}
                  <span className="note">{t.kindLabel}{t.amount ? ` · ${rs(t.amount)}` : ''}{t.transactionOn ? ` · ${onDate(t.transactionOn)}` : ''}</span>
                </div>
                <div className="note">{t.description}{t.auditorName ? ` · auditor ${t.auditorName}` : ''}{t.determinationOn ? ` · determined ${onDate(t.determinationOn)}` : ''}{t.applicationRef ? ` · ${t.applicationRef}` : ''}{t.orderRef ? ` · ${t.orderRef}` : ''}{t.droppedReason ? ` · dropped: ${t.droppedReason}` : ''}</div>
                {directors.length > 0 && (
                  <div className="note" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                    <span>Concerns:</span>
                    {directors.map((p) => <label key={p.id} style={{ display: 'flex', gap: 4 }}><input type="checkbox" disabled={!plans} checked={(t.concernsPartyIds ?? []).includes(p.id)} onChange={(e) => { const ids = e.target.checked ? [...(t.concernsPartyIds ?? []), p.id] : (t.concernsPartyIds ?? []).filter((x) => x !== p.id); void run(() => api.post(`/process/pufe/${t.id}/concerns`, { concernsPartyIds: ids, sharedWithConcerned: Boolean(t.sharedWithConcerned) }), 'Saved.'); }} /> {p.name}</label>)}
                    {(t.concernsPartyIds ?? []).length > 0 && <label style={{ display: 'flex', gap: 4 }}><input type="checkbox" disabled={!plans} checked={Boolean(t.sharedWithConcerned)} onChange={(e) => void run(() => api.post(`/process/pufe/${t.id}/concerns`, { concernsPartyIds: t.concernsPartyIds ?? [], sharedWithConcerned: e.target.checked }), e.target.checked ? 'Shared with the directors concerned (they can now see it and reply).' : 'No longer shared before an application.')} /> share with them now (to ask for their explanation)</label>}
                    <span className="small">They see it once an application is filed, or now if shared.</span>
                  </div>
                )}
                {plans && PUFE_NEXT[t.status].length > 0 && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>{PUFE_NEXT[t.status].map((n) => <button key={n} className={`btn ${n === 'DROPPED' ? 'danger' : ''}`} onClick={() => setMovingPufe({ id: t.id, status: n, determinationOn: today, applicationRef: '', applicationOn: today, orderRef: '', orderOn: today, reason: '' })}>{nice(n)}</button>)}</div>
                )}
                {movingPufe?.id === t.id && (
                  <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => api.post(`/process/pufe/${t.id}`, { status: movingPufe.status, determinationOn: movingPufe.status === 'DETERMINED' ? movingPufe.determinationOn : null, applicationRef: movingPufe.applicationRef || null, applicationOn: movingPufe.status === 'APPLICATION_FILED' ? movingPufe.applicationOn : null, orderRef: movingPufe.orderRef || null, orderOn: movingPufe.status === 'ORDERED' ? movingPufe.orderOn : null, reason: movingPufe.reason || null }), 'Updated.').then((ok) => ok && setMovingPufe(null)); }}>
                    {movingPufe.status === 'DETERMINED' && <Field id="det" label="Determination made on"><input id="det" type="date" value={movingPufe.determinationOn} onChange={(e) => setMovingPufe({ ...movingPufe, determinationOn: e.target.value })} /></Field>}
                    {movingPufe.status === 'APPLICATION_FILED' && <>
                      <Field id="ia" label="Application (IA number)" error={fe.applicationRef}><input id="ia" value={movingPufe.applicationRef} onChange={(e) => setMovingPufe({ ...movingPufe, applicationRef: e.target.value })} /></Field>
                      <Field id="iaon" label="Filed on"><input id="iaon" type="date" value={movingPufe.applicationOn} onChange={(e) => setMovingPufe({ ...movingPufe, applicationOn: e.target.value })} /></Field>
                    </>}
                    {movingPufe.status === 'ORDERED' && <>
                      <Field id="ord" label="Order" error={fe.orderRef} wide><input id="ord" value={movingPufe.orderRef} onChange={(e) => setMovingPufe({ ...movingPufe, orderRef: e.target.value })} /></Field>
                      <Field id="ordon" label="Order date"><input id="ordon" type="date" value={movingPufe.orderOn} onChange={(e) => setMovingPufe({ ...movingPufe, orderOn: e.target.value })} /></Field>
                    </>}
                    {movingPufe.status === 'DROPPED' && <Field id="rsn" label="Why" error={fe.reason} wide><input id="rsn" value={movingPufe.reason} onChange={(e) => setMovingPufe({ ...movingPufe, reason: e.target.value })} /></Field>}
                    <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setMovingPufe(null)}>Cancel</button></div>
                  </form>
                )}
              </div>
            ))}</div>
          )}
          {addingPufe && (
            <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => api.post('/process/pufe', { ...pf, amount: pf.amount || null, transactionOn: pf.transactionOn || null, auditorName: pf.auditorName || null }), 'Transaction recorded.').then((ok) => { if (ok) { setAddingPufe(false); setPf({ kind: 'PREFERENTIAL', counterparty: '', relatedParty: false, description: '', amount: '', transactionOn: '', auditorName: '' }); } }); }}>
              <Field id="kind" label="Kind"><select id="kind" value={pf.kind} onChange={(e) => setPf({ ...pf, kind: e.target.value })}>{d.pufeKinds.map((k) => <option key={k.code} value={k.code}>{k.label}</option>)}</select></Field>
              <Field id="cp" label="Counterparty" error={fe.counterparty}><input id="cp" value={pf.counterparty} onChange={(e) => setPf({ ...pf, counterparty: e.target.value })} /></Field>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={pf.relatedParty} onChange={(e) => setPf({ ...pf, relatedParty: e.target.checked })} /> Related party</label>
              <Field id="desc" label="Description" error={fe.description} wide><input id="desc" value={pf.description} onChange={(e) => setPf({ ...pf, description: e.target.value })} /></Field>
              <Field id="amt" label="Amount (₹, optional)" error={fe.amount}><input id="amt" value={pf.amount} onChange={(e) => setPf({ ...pf, amount: e.target.value })} /></Field>
              <Field id="ton" label="Date of transaction" error={fe.transactionOn}><input id="ton" type="date" value={pf.transactionOn} onChange={(e) => setPf({ ...pf, transactionOn: e.target.value })} /></Field>
              <Field id="aud" label="Transaction / forensic auditor (optional)"><input id="aud" value={pf.auditorName} onChange={(e) => setPf({ ...pf, auditorName: e.target.value })} /></Field>
              <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setAddingPufe(false)}>Cancel</button></div>
            </form>
          )}
        </div>
      )}

      {open === 'RESOLUTION' && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="view-head"><h4>Resolution plans</h4>{plans && <button className="btn primary" onClick={() => { setAddingPlan(true); setPl({ applicantName: '', receivedOn: today, planValue: '', notes: '' }); }}>Record a plan received</button>}</div>
          {!team && d.planSummary && <div className="note">Plans received so far: <b>{d.planSummary.received}</b>{d.planSummary.putToVote ? ` · put to the CoC: ${d.planSummary.putToVote}` : ''}. Rival plans stay confidential to the committee until one is approved; then the successful applicant, the plan value and the distribution by class appear here.</div>}
          {d.plans.length === 0 ? <div className="empty">{team ? 'No plans received yet.' : 'No plan approved by the committee yet.'}</div> : (
            <div className="list">{d.plans.map((p) => (
              <div key={p.id} className="list-row" style={{ display: 'block' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Chip state={p.status.includes('APPROVED') ? 'APPROVED' : p.status.includes('REJECTED') || p.status === 'WITHDRAWN' || p.status === 'NON_COMPLIANT' ? 'SUPERSEDED' : 'CHECKED'}>{nice(p.status)}</Chip>
                  <b>{p.applicantName}</b><span className="note">received {onDate(p.receivedOn)}{p.planValue ? ` · ${rs(p.planValue)}` : ''}{p.orderRef ? ` · ${p.orderRef}` : ''}{p.complianceNote ? ` · ${p.complianceNote}` : ''}</span>
                </div>
                <DistributionTable plan={p} canEdit={plans} onSave={(rows) => run(() => api.post(`/process/plans/${p.id}/distribution`, { rows }), 'Distribution saved.')} />
                {plans && PLAN_NEXT[p.status].length > 0 && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>{PLAN_NEXT[p.status].map((n) => <button key={n} className="btn" onClick={() => setMovingPlan({ id: p.id, status: n, decisionId: '', orderRef: '', orderOn: today, reason: '' })}>{nice(n)}</button>)}</div>
                )}
                {movingPlan?.id === p.id && (
                  <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => api.post(`/process/plans/${p.id}`, { status: movingPlan.status, decisionId: movingPlan.decisionId || null, orderRef: movingPlan.orderRef || null, orderOn: movingPlan.status === 'APPROVED_BY_AA' ? movingPlan.orderOn : null, reason: movingPlan.reason || null }), 'Updated.').then((ok) => ok && setMovingPlan(null)); }}>
                    {(movingPlan.status === 'APPROVED_BY_COC' || movingPlan.status === 'REJECTED_BY_COC') && <Field id="dec" label="Confirmed CoC decision id" error={fe.decisionId}><input id="dec" value={movingPlan.decisionId} onChange={(e) => setMovingPlan({ ...movingPlan, decisionId: e.target.value })} placeholder="From the meeting's Voting section" /></Field>}
                    {movingPlan.status === 'APPROVED_BY_AA' && <><Field id="pord" label="Order" error={fe.orderRef} wide><input id="pord" value={movingPlan.orderRef} onChange={(e) => setMovingPlan({ ...movingPlan, orderRef: e.target.value })} /></Field><Field id="pordon" label="Order date"><input id="pordon" type="date" value={movingPlan.orderOn} onChange={(e) => setMovingPlan({ ...movingPlan, orderOn: e.target.value })} /></Field></>}
                    {(movingPlan.status === 'NON_COMPLIANT' || movingPlan.status === 'WITHDRAWN') && <Field id="prsn" label="Reason" error={fe.reason} wide><input id="prsn" value={movingPlan.reason} onChange={(e) => setMovingPlan({ ...movingPlan, reason: e.target.value })} /></Field>}
                    <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setMovingPlan(null)}>Cancel</button></div>
                  </form>
                )}
              </div>
            ))}</div>
          )}
          {d.waterfall && (
            <details style={{ marginTop: 10 }}><summary>How the money is shared (the waterfall)</summary>
              <ol className="small">{d.waterfall.order.map((x) => <li key={x}>{x}</li>)}</ol>
              <div className="small">{d.waterfall.ref}. {d.waterfall.floor} ({d.waterfall.floorRef}). To be confirmed by the legal reviewer.</div>
            </details>
          )}
          {addingPlan && (
            <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => api.post('/process/plans', { applicantName: pl.applicantName, receivedOn: pl.receivedOn, planValue: pl.planValue || null, notes: pl.notes || null }), 'Plan recorded.').then((ok) => ok && setAddingPlan(false)); }}>
              <Field id="an" label="Resolution applicant" error={fe.applicantName}><input id="an" value={pl.applicantName} onChange={(e) => setPl({ ...pl, applicantName: e.target.value })} /></Field>
              <Field id="ron" label="Received on" error={fe.receivedOn}><input id="ron" type="date" value={pl.receivedOn} onChange={(e) => setPl({ ...pl, receivedOn: e.target.value })} /></Field>
              <Field id="pv" label="Plan value (₹, optional)" error={fe.planValue}><input id="pv" value={pl.planValue} onChange={(e) => setPl({ ...pl, planValue: e.target.value })} /></Field>
              <Field id="pn" label="Notes" wide><input id="pn" value={pl.notes} onChange={(e) => setPl({ ...pl, notes: e.target.value })} /></Field>
              <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setAddingPlan(false)}>Cancel</button></div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

/** Distribution under a plan by class: entered by the RP; read by creditors once the CoC approves the plan. */
function DistributionTable({ plan, canEdit, onSave }: { plan: { status: string; distribution?: Dist[] | null }; canEdit: boolean; onSave: (rows: Dist[]) => Promise<unknown> }) {
  const [rows, setRows] = useState<Dist[] | null>(null);
  const shown = plan.distribution ?? [];
  const approved = ['APPROVED_BY_COC', 'SUBMITTED_TO_AA', 'APPROVED_BY_AA'].includes(plan.status);
  if (!canEdit && !shown.length) return null;
  const pct = (r: Dist) => (Number(r.admitted) > 0 ? `${((Number(r.payable) / Number(r.admitted)) * 100).toFixed(1)}%` : '—');
  return (
    <div style={{ marginTop: 6 }}>
      {shown.length > 0 && !rows && (
        <table className="grid"><thead><tr><th>Class</th><th>Admitted claims (₹)</th><th>Payable under the plan (₹)</th><th>Recovery</th></tr></thead>
          <tbody>{shown.map((r) => <tr key={r.cls}><td>{r.cls}</td><td>{Number(r.admitted).toLocaleString('en-IN')}</td><td>{Number(r.payable).toLocaleString('en-IN')}</td><td>{pct(r)}</td></tr>)}</tbody></table>
      )}
      {canEdit && !rows && <button className="linkbtn" onClick={() => setRows(shown.length ? shown : [{ cls: 'Secured financial creditors', admitted: '', payable: '' }, { cls: 'Unsecured financial creditors', admitted: '', payable: '' }, { cls: 'Operational creditors (workmen and employees)', admitted: '', payable: '' }, { cls: 'Operational creditors (government)', admitted: '', payable: '' }, { cls: 'Other operational creditors', admitted: '', payable: '' }])}>{shown.length ? 'Edit distribution' : 'Enter distribution by class'}{approved ? '' : ' (shown to creditors once the CoC approves)'}</button>}
      {rows && (
        <div className="card">
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
              <input value={r.cls} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, cls: e.target.value } : x)))} style={{ flex: 2 }} />
              <input placeholder="Admitted ₹" value={r.admitted} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, admitted: e.target.value } : x)))} style={{ flex: 1 }} />
              <input placeholder="Payable ₹" value={r.payable} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, payable: e.target.value } : x)))} style={{ flex: 1 }} />
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={() => setRows([...rows, { cls: '', admitted: '', payable: '' }])}>Add a class</button><button className="btn primary" onClick={() => void onSave(rows.filter((r) => r.cls.trim())).then(() => setRows(null))}>Save</button><button className="btn" onClick={() => setRows(null)}>Cancel</button></div>
        </div>
      )}
    </div>
  );
}

