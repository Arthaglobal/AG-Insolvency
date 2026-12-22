'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { datesIn } from '../../lib/format';
import { ErrorBanner, Field, onDate, useToast, when } from '../ui';

interface Step { key: string; source: string; group: string; title: string; ref: string; dueOn: string | null; doneOn: string | null; evidence: string | null; state: string; lateDays: number; deviation: string | null }
export interface LodgedView { id: string; director: string | null; meetingId: string; meeting: string; agendaSeq: number | null; body: string; lodgedAt: string; status: string; rpNote: string | null; decidedAt: string | null; minutesVersion: number | null; minutes: { id: string; versionNo: number; status: string }[]; stateText: string }
interface Data {
  today: string; available: boolean; reason: string | null; steps: Step[]; summary: { steps: number; done: number; doneLate: number; overdue: number; deviations: number };
  views: LodgedView[]; meetings: { id: string; seq: number; title: string; scheduledAt: string; status: string }[]; note: string; viewsNote: string;
}

const STATE: Record<string, [string, string]> = {
  DONE: ['Done', 'APPROVED'], DONE_LATE: ['Done late', 'late'], OVERDUE: ['Overdue', 'REJECTED'], DUE_SOON: ['Due soon', 'info'], PENDING: ['Not yet due', 'DRAFT'], NOT_APPLICABLE: ['Not applicable', 'DRAFT'], NO_DATE: ['—', 'DRAFT'],
};
export const VIEW_STATUS: Record<string, [string, string]> = { LODGED: ['Lodged', 'PENDING'], MINUTED: ['In the minutes', 'APPROVED'], NOT_MINUTED: ['Not in the minutes', 'REJECTED'] };

/**
 * The director's compliance view: each statutory step with due date, date done and evidence, with
 * deviations in plain words; and their written views or objections for the CoC minutes.
 */
export function ComplianceTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState(true);
  const [draft, setDraft] = useState<{ meetingId: string; agendaSeq: string; body: string } | null>(null);
  const load = useCallback(() => { api.get<Data>('/director/compliance').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const lodge = async (e: FormEvent) => {
    e.preventDefault(); if (!draft) return; setError(null);
    try { await api.post('/director/views', { meetingId: draft.meetingId, agendaSeq: draft.agendaSeq ? Number(draft.agendaSeq) : null, body: draft.body }); toast('Lodged with the RP. Keep your own copy.'); setDraft(null); load(); } catch (err) { setError(errorMessage(err)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const groups = [...new Set(d.steps.map((s) => s.group))];
  const shown = d.steps.filter((s) => !only || (s.deviation && s.state !== 'NOT_APPLICABLE') || s.state === 'OVERDUE');
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <h2 style={{ marginTop: 0 }}>Is the process on track?</h2>
      <p className="note">{d.note}</p>
      {!d.available ? <div className="empty">{d.reason}</div> : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <span className="chip APPROVED">{d.summary.done} of {d.summary.steps} done</span>
            {d.summary.doneLate > 0 && <span className="chip late">{d.summary.doneLate} done late</span>}
            {d.summary.overdue > 0 && <span className="chip REJECTED">{d.summary.overdue} overdue</span>}
            <button className="chipbtn" aria-pressed={only} onClick={() => setOnly(!only)}>{only ? `Showing deviations (${d.summary.deviations}) · show all` : 'Showing all · show deviations only'}</button>
          </div>
          {groups.map((g) => {
            const rows = shown.filter((s) => s.group === g);
            if (!rows.length) return null;
            return (
              <div key={g} style={{ marginBottom: 12 }}>
                <h3>{g}</h3>
                <div className="table-wrap"><table className="reg plain">
                  <thead><tr><th>Step</th><th>Due</th><th>Done</th><th>Evidence</th><th>State</th></tr></thead>
                  <tbody>{rows.map((s) => (
                    <tr key={s.key}>
                      <td><b>{s.title}</b> <span className="small">{s.ref}</span>{s.deviation && <div className="small" style={{ color: 'var(--warn)' }}>{datesIn(s.deviation)}</div>}</td>
                      <td>{onDate(s.dueOn)}</td><td>{onDate(s.doneOn)}</td>
                      <td className="small">{s.evidence ? (/^https?:\/\//.test(s.evidence) ? <a href={s.evidence} target="_blank" rel="noreferrer">link</a> : s.evidence) : '—'}</td>
                      <td><span className={`chip ${STATE[s.state]?.[1] ?? ''}`}>{STATE[s.state]?.[0] ?? s.state}</span></td>
                    </tr>
                  ))}</tbody>
                </table></div>
              </div>
            );
          })}
        </>
      )}

      <div className="view-head"><h3>My views and objections for the minutes</h3>{!draft && d.meetings.length > 0 && <button className="btn" onClick={() => setDraft({ meetingId: d.meetings[0].id, agendaSeq: '', body: '' })}>Lodge a view</button>}</div>
      <p className="note">{d.viewsNote}</p>
      {draft && (
        <form className="form card" onSubmit={lodge} style={{ marginBottom: 12 }}>
          <Field id="vm" label="CoC meeting"><select id="vm" value={draft.meetingId} onChange={(e) => setDraft({ ...draft, meetingId: e.target.value })}>{d.meetings.map((m) => <option key={m.id} value={m.id}>Meeting {m.seq}: {m.title} ({onDate(m.scheduledAt)})</option>)}</select></Field>
          <Field id="va" label="Agenda item number (optional)"><input id="va" inputMode="numeric" value={draft.agendaSeq} onChange={(e) => setDraft({ ...draft, agendaSeq: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field id="vb" label="Your view or objection, as you want it recorded" wide><textarea id="vb" rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} style={{ width: '100%' }} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary">Lodge with the RP</button><button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button></div>
        </form>
      )}
      {d.views.length === 0 ? <div className="empty">You have not lodged any views here.</div> : (
        <div className="list">{d.views.map((v) => (
          <div key={v.id} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><b>{v.meeting}{v.agendaSeq ? `, item ${v.agendaSeq}` : ''}</b><span className={`chip ${VIEW_STATUS[v.status]?.[1]}`}>{VIEW_STATUS[v.status]?.[0] ?? v.status}</span><span className="small">lodged {when(v.lodgedAt)}</span></div>
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{v.body}</div>
            <div className="small"><i>{v.stateText}</i></div>
          </div>
        ))}</div>
      )}
    </section>
  );
}
