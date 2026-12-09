'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, Field, onDate, useToast } from '../ui';

interface Entry { id: string; category: string; categoryLabel: string; description: string; payee: string; period: string | null; spentOn: string; amount: string; gstAmount: string; voucherRef: string | null; paidByCd: boolean; status: string; preparedById: string | null; decisionId: string | null; rejectedReason: string | null; agBooksRef: string | null }
interface Summary { total: string; professionalOwn: string; awaitingRatification: string; reimbursableOutstanding: string; byCategory: Record<string, string>; byStatus: Record<string, string> }
interface Data { categories: { code: string; label: string }[]; summary: Summary; entries: Entry[]; note: string }
interface Statement { upTo: string; ids: string[]; summary: Summary; wording: string; count: number }
interface Decision { id: string; wording: string; meetingSeq: number; outcome: string | null }

const rs = (s: string) => `₹ ${Number(s).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

/**
 * The CIRP cost register: the accountant records spending for the CD and the professional's charges;
 * a checker checks; the RP approves; approved costs go to the CoC for ratification. Creditors see the
 * ratified statement.
 */
export function CostsTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const a = data.actingAs;
  const active = data.case.status === 'ACTIVE';
  const makes = a.rights.maker.includes('ACCOUNTS') && active;
  const checks = a.rights.checker.includes('ACCOUNTS') && active;
  const approves = a.isAppointed && active;
  const team = a.isAppointed || a.capacity === 'COORDINATOR';
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const blank = { category: 'GOING_CONCERN', description: '', payee: '', period: today.slice(0, 7), spentOn: today, amount: '', gstAmount: '0', voucherRef: '', paidByCd: true, agBooksRef: '' };
  const [f, setF] = useState(blank);
  const [stmt, setStmt] = useState<Statement | null>(null);
  const [upTo, setUpTo] = useState(today);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [decisionId, setDecisionId] = useState('');

  const load = useCallback(() => { api.get<Data>('/costs').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setFe({}); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const needsPeriod = f.category === 'RP_FEE' || f.category === 'OFFICE_STAFF';
    if (await run(() => api.post('/costs', { ...f, period: needsPeriod ? f.period : null, voucherRef: f.voucherRef || null, agBooksRef: f.agBooksRef || null }), 'Cost entry prepared. It now goes to a checker.')) { setAdding(false); setF(blank); }
  };
  const prepareStatement = async () => {
    setError(null);
    try { setStmt(await api.get<Statement>(`/costs/statement?upTo=${upTo}`)); setDecisions((await api.get<Decision[]>('/decisions')).filter((x) => x.outcome === 'PASSED')); } catch (e) { setError(errorMessage(e)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const s = d.summary;
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">CIRP costs</h2>{makes && <button className="btn primary" onClick={() => setAdding(true)}>Record a cost</button>}</div>
      <div className="cards">
        <div className="card"><div className="note">Total recorded</div><b style={{ fontSize: 20 }}>{rs(s.total)}</b></div>
        <div className="card"><div className="note">Professional&apos;s fee, office charges, reimbursements</div><b style={{ fontSize: 20 }}>{rs(s.professionalOwn)}</b></div>
        {team && <div className="card"><div className="note">Approved, awaiting CoC ratification</div><b style={{ fontSize: 20 }}>{rs(s.awaitingRatification)}</b></div>}
        {team && <div className="card"><div className="note">Paid by the professional, not yet ratified</div><b style={{ fontSize: 20 }}>{rs(s.reimbursableOutstanding)}</b></div>}
      </div>
      <div className="note" style={{ marginTop: 8 }}>{d.note}{team ? ' The corporate debtor’s books are kept in AG Books; record its voucher reference on each entry.' : ''}</div>

      {adding && (
        <form onSubmit={add} className="form card" style={{ marginTop: 14 }}>
          <h4>Record a cost</h4>
          <Field id="cat" label="Category" error={fe.category}><select id="cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, paidByCd: e.target.value === 'REIMBURSEMENT' ? false : f.paidByCd })}>{d.categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</select></Field>
          <Field id="desc" label="Description" error={fe.description} wide><input id="desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field id="payee" label="Paid to" error={fe.payee}><input id="payee" value={f.payee} onChange={(e) => setF({ ...f, payee: e.target.value })} /></Field>
          {(f.category === 'RP_FEE' || f.category === 'OFFICE_STAFF') && <Field id="period" label="Month" error={fe.period}><input id="period" type="month" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} /></Field>}
          <Field id="spentOn" label="Date of expense / invoice" error={fe.spentOn}><input id="spentOn" type="date" value={f.spentOn} onChange={(e) => setF({ ...f, spentOn: e.target.value })} /></Field>
          <Field id="amount" label="Amount (₹)" error={fe.amount}><input id="amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="12500.00" /></Field>
          <Field id="gst" label="GST (₹)" error={fe.gstAmount}><input id="gst" value={f.gstAmount} onChange={(e) => setF({ ...f, gstAmount: e.target.value })} /></Field>
          <Field id="voucher" label="Voucher / invoice reference" error={fe.voucherRef}><input id="voucher" value={f.voucherRef} onChange={(e) => setF({ ...f, voucherRef: e.target.value })} placeholder="Or upload it under Documents and quote its title" /></Field>
          <Field id="agb" label="AG Books reference (optional)"><input id="agb" value={f.agBooksRef} onChange={(e) => setF({ ...f, agBooksRef: e.target.value })} /></Field>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.paidByCd} onChange={(e) => setF({ ...f, paidByCd: e.target.checked })} /> Paid from the corporate debtor&apos;s account (untick if the professional or practice paid and is to be reimbursed)</label>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Prepare</button><button className="btn" type="button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      )}

      <h4 style={{ margin: '14px 0 6px' }}>Entries</h4>
      {d.entries.length === 0 ? <div className="empty">{team ? 'No costs recorded yet.' : 'No ratified costs yet.'}</div> : (
        <div className="list">{d.entries.map((e) => (
          <div key={e.id} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <b>{rs(e.amount)}</b>{Number(e.gstAmount) > 0 && <span className="note">+ GST {rs(e.gstAmount)}</span>}
              <span>{e.description}</span> <span className="note">· {e.categoryLabel} · {e.payee} · {onDate(e.spentOn)}{e.period ? ` · ${e.period}` : ''}</span>
              <Chip state={e.status}>{e.status.toLowerCase()}</Chip>
              {!e.paidByCd && <span className="chip info">to reimburse</span>}
            </div>
            {(e.voucherRef || e.agBooksRef || e.rejectedReason) && <div className="note">{e.voucherRef ? `Voucher ${e.voucherRef}` : ''}{e.agBooksRef ? ` · AG Books ${e.agBooksRef}` : ''}{e.rejectedReason ? ` · Rejected: ${e.rejectedReason}` : ''}</div>}
            {active && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                {e.status === 'PREPARED' && checks && e.preparedById !== a.userId && <button className="btn" onClick={() => void run(() => api.post(`/costs/${e.id}/check`), 'Checked. It now goes to the RP.')}>Check</button>}
                {e.status === 'CHECKED' && approves && e.preparedById !== a.userId && <button className="btn good" onClick={() => void run(() => api.post(`/costs/${e.id}/approve`), 'Approved. Include it in the next statement for the CoC.')}>Approve</button>}
                {['PREPARED', 'CHECKED', 'APPROVED'].includes(e.status) && (approves || (checks && e.status === 'PREPARED')) && e.preparedById !== a.userId && <button className="btn danger" onClick={() => { const reason = window.prompt('Why is this entry rejected?'); if (reason) void run(() => api.post(`/costs/${e.id}/reject`, { reason }), 'Rejected.'); }}>Reject</button>}
              </div>
            )}
          </div>
        ))}</div>
      )}

      {team && (
        <div className="card" style={{ marginTop: 14 }}>
          <h4>Statement for the CoC</h4>
          <div className="note">Approved costs up to a date, with the agenda wording. Add the wording as an agenda item (class ROUTINE) in the next meeting; once the decision is confirmed, mark the entries ratified here.</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="date" value={upTo} onChange={(e) => setUpTo(e.target.value)} aria-label="Up to" />
            <button className="btn" onClick={() => void prepareStatement()}>Prepare statement</button>
          </div>
          {stmt && (
            <>
              <div className="note">{stmt.count} approved entries up to {onDate(stmt.upTo)} · {rs(stmt.summary.awaitingRatification)} (professional&apos;s own: {rs(stmt.summary.professionalOwn)})</div>
              <div className="list">{Object.entries(stmt.summary.byCategory).map(([k, v]) => <div key={k} className="list-row">{d.categories.find((c) => c.code === k)?.label ?? k}: {rs(v)}</div>)}</div>
              <textarea readOnly value={stmt.wording} rows={4} style={{ width: '100%' }} />
              {approves && stmt.count > 0 && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select value={decisionId} onChange={(e) => setDecisionId(e.target.value)}><option value="">Confirmed decision that ratified these…</option>{decisions.map((x) => <option key={x.id} value={x.id}>Meeting {x.meetingSeq}: {x.wording.slice(0, 80)}</option>)}</select>
                  <button className="btn good" disabled={!decisionId} onClick={() => void run(() => api.post('/costs/ratify', { decisionId, ids: stmt.ids }).then(() => setStmt(null)), 'Marked ratified.')}>Mark ratified</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
