'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { datesIn } from '../../lib/format';
import { ErrorBanner, Field, onDate, useToast, when } from '../ui';

interface Round { seq: number; label: string; formGIssuedOn: string; eoiLastDate: string | null; eoiCount: number | null; provisionalListOn: string | null; finalListOn: string | null; rfrpIssuedOn: string | null; plansDueOn: string | null; plansDueChanges: { from: string | null; to: string; changedOn: string; reason: string | null }[]; reason: string | null; checks: string[] }
export interface MarketingData { rounds: Round[]; fromPlan: boolean; plansReceived: { count: number; dates: string[] }; votes: { meetingSeq: number; opensAt: string; closesAt: string; outcomeConfirmed: boolean }[]; cocVoteOn: string | null; observations: string[]; note?: string }

/** The sale process as milestones: no values, names or plan contents. Shared by the director's screen and the team's preview. */
export function MarketingView({ d }: { d: MarketingData }) {
  return (
    <>
      {d.observations.length > 0 && <div className="banner"><div><b>What stands out</b><ul style={{ margin: '4px 0 0 18px' }}>{d.observations.map((o) => <li key={o}>{datesIn(o)}</li>)}</ul></div></div>}
      {d.rounds.length === 0 ? <div className="empty">No Form G recorded yet.</div> : (
        <div className="table-wrap"><table className="reg plain">
          <thead><tr><th>Round</th><th>Form G issued</th><th>Last date for EOIs</th><th>EOIs</th><th>Provisional list</th><th>Final list</th><th>RFRP</th><th>Last date for plans</th></tr></thead>
          <tbody>{d.rounds.map((r) => (
            <tr key={r.seq}>
              <td><b>{r.label}</b>{r.reason && <div className="small">Why: {r.reason}</div>}{r.checks.map((c) => <div key={c} className="small" style={{ color: 'var(--warn)' }}>{datesIn(c)}</div>)}</td>
              <td>{onDate(r.formGIssuedOn)}</td><td>{onDate(r.eoiLastDate)}</td><td>{r.eoiCount ?? '—'}</td><td>{onDate(r.provisionalListOn)}</td><td>{onDate(r.finalListOn)}</td><td>{onDate(r.rfrpIssuedOn)}</td>
              <td>{onDate(r.plansDueOn)}{r.plansDueChanges.map((c, i) => <div key={i} className="small">moved from {onDate(c.from)} on {onDate(c.changedOn)}{c.reason ? ` (${c.reason})` : ''}</div>)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <div className="card" style={{ marginTop: 10 }}>
        <div><b>Plans received:</b> {d.plansReceived.count === 0 ? 'none recorded' : `${d.plansReceived.count}, on ${d.plansReceived.dates.map((x) => onDate(x)).join(', ')}`}</div>
        <div><b>CoC vote on a plan:</b> {d.votes.length ? d.votes.map((v) => `meeting ${v.meetingSeq}, voting ${when(v.opensAt)} to ${when(v.closesAt)}${v.outcomeConfirmed ? ' (outcome confirmed)' : ''}`).join('; ') : d.cocVoteOn ? onDate(d.cocVoteOn) : 'not yet'}</div>
      </div>
    </>
  );
}

export function MarketingTab({ api }: { api: CaseApi }) {
  const [d, setD] = useState<MarketingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.get<MarketingData>('/director/marketing').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  return (
    <section className="view">
      <h2 style={{ marginTop: 0 }}>Finding a buyer</h2>
      <p className="note">{d.note}</p>
      {d.fromPlan && <p className="note">The RP's office has not recorded Form G rounds yet; these dates come from the process plan.</p>}
      <MarketingView d={d} />
    </section>
  );
}

const EMPTY = { formGIssuedOn: '', eoiLastDate: '', eoiCount: '', provisionalListOn: '', finalListOn: '', rfrpIssuedOn: '', plansDueOn: '', reason: '', plansDueReason: '' };
type RoundForm = typeof EMPTY;
interface TeamRound { id: string; seq: number; formGIssuedOn: string; eoiLastDate: string | null; eoiCount: number | null; provisionalListOn: string | null; finalListOn: string | null; rfrpIssuedOn: string | null; plansDueOn: string | null; reason: string | null }

/** The team records each Form G round; the preview is what directors see. */
export function MarketingRounds({ api, canEdit }: { api: CaseApi; canEdit: boolean }) {
  const toast = useToast();
  const [d, setD] = useState<{ rounds: TeamRound[]; view: MarketingData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string | null; f: RoundForm } | null>(null);
  const load = useCallback(() => { api.get<{ rounds: TeamRound[]; view: MarketingData }>('/marketing-rounds').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const nul = (s: string) => (s.trim() ? s.trim() : null);
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!form) return; setError(null);
    const f = form.f;
    const body = { formGIssuedOn: f.formGIssuedOn, eoiLastDate: nul(f.eoiLastDate), eoiCount: f.eoiCount ? Number(f.eoiCount) : null, provisionalListOn: nul(f.provisionalListOn), finalListOn: nul(f.finalListOn), rfrpIssuedOn: nul(f.rfrpIssuedOn), plansDueOn: nul(f.plansDueOn), reason: nul(f.reason) };
    try {
      if (form.id) await api.patch(`/marketing-rounds/${form.id}`, { ...body, plansDueReason: nul(f.plansDueReason) }); else await api.post('/marketing-rounds', body);
      toast('Saved.'); setForm(null); load();
    } catch (err) { setError(errorMessage(err)); }
  };
  const edit = (r: TeamRound) => setForm({ id: r.id, f: { formGIssuedOn: r.formGIssuedOn, eoiLastDate: r.eoiLastDate ?? '', eoiCount: r.eoiCount?.toString() ?? '', provisionalListOn: r.provisionalListOn ?? '', finalListOn: r.finalListOn ?? '', rfrpIssuedOn: r.rfrpIssuedOn ?? '', plansDueOn: r.plansDueOn ?? '', reason: r.reason ?? '', plansDueReason: '' } });
  const date = (k: keyof RoundForm, label: string) => form && <Field id={`mr-${k}`} label={label}><input id={`mr-${k}`} type="date" value={form.f[k]} onChange={(e) => setForm({ ...form, f: { ...form.f, [k]: e.target.value } })} /></Field>;
  return (
    <div className="card">
      <div className="view-head"><h3 className="title">Marketing milestones (as directors see them)</h3>{canEdit && !form && <button className="btn" onClick={() => setForm({ id: null, f: EMPTY })}>{d?.rounds.length ? 'Record a re-issue of Form G' : 'Record Form G'}</button>}</div>
      <ErrorBanner message={error} />
      {form && (
        <form className="grid2" onSubmit={save} style={{ marginBottom: 10 }}>
          {date('formGIssuedOn', 'Form G issued')}{date('eoiLastDate', 'Last date for EOIs')}
          <Field id="mr-c" label="EOIs received"><input id="mr-c" inputMode="numeric" value={form.f.eoiCount} onChange={(e) => setForm({ ...form, f: { ...form.f, eoiCount: e.target.value.replace(/\D/g, '') } })} /></Field>
          {date('provisionalListOn', 'Provisional list')}{date('finalListOn', 'Final list')}{date('rfrpIssuedOn', 'RFRP issued')}{date('plansDueOn', 'Last date for plans')}
          {form.id && <Field id="mr-pr" label="If the last date for plans changes: why"><input id="mr-pr" value={form.f.plansDueReason} onChange={(e) => setForm({ ...form, f: { ...form.f, plansDueReason: e.target.value } })} /></Field>}
          {((d?.rounds.length ?? 0) > 0 || form.f.reason) && <Field id="mr-r" label="Why Form G was re-issued"><input id="mr-r" value={form.f.reason} onChange={(e) => setForm({ ...form, f: { ...form.f, reason: e.target.value } })} /></Field>}
          <div className="form-actions" style={{ display: 'flex', gap: 8 }}><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}
      {canEdit && d && d.rounds.length > 0 && <p className="small">Edit: {d.rounds.map((r) => <button key={r.id} className="linkbtn" onClick={() => edit(r)}>round {r.seq}</button>)}</p>}
      {d && <MarketingView d={d.view} />}
    </div>
  );
}
