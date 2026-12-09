'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, Drawer, ErrorBanner, Field, onDate, useToast, when } from '../ui';

interface Issue { line: number; field: string; severity: 'ERROR' | 'WARNING'; message: string }
interface RegisterVersion { id: string; versionNo: number; sourceFileName: string; sourceHash: string; status: string; effectiveAt: string; totals: { votingShare: string; voters: number; lines: number }; issues: Issue[]; uploadedById: string; checkedById: string | null; checkedAt: string | null; approvedAt: string | null; createdAt: string }
interface Preview { approvable: boolean; issues: Issue[]; totals: { votingShare: string; admittedAmountVoting: string | null; voters: number; lines: number }; lines: { line: number; partyRef: string; partyName: string; category: string; relatedParty: boolean; email: string; admittedAmount: string | null; votingShare: string; votes: boolean }[]; rulePack: { id: string; version: number; status: string; note: string | null } }
interface MeetingRow { id: string; seq: number; title: string; scheduledAt: string; mode: string; status: string; venue: string | null }

const istIso = (local: string) => (local ? `${local}:00+05:30` : '');
const STATUS_LABEL: Record<string, string> = { DRAFT: 'Draft', IN_REVIEW: 'Notice in review', APPROVED_FOR_NOTICE: 'Notice approved', ISSUED: 'Notice issued', IN_SESSION: 'In session', HELD: 'Held', ADJOURNED: 'Adjourned', CANCELLED: 'Cancelled' };

/** CoC: the creditor register (team) and the meetings. */
export function CocTab({ api, data, caseId, as }: { api: CaseApi; data: CaseOverview; caseId: string; as: string | null }) {
  const toast = useToast();
  const caps = data.actingAs.capabilities;
  const prepare = caps.includes('COC_PREPARE') && data.case.status === 'ACTIVE';
  const approve = caps.includes('COC_APPROVE') && data.case.status === 'ACTIVE';
  const checksRegister = data.actingAs.rights.checker.includes('REGISTER') && data.case.status === 'ACTIVE';
  const me = data.actingAs.userId;
  const [versions, setVersions] = useState<RegisterVersion[] | null>(null);
  const [meetings, setMeetings] = useState<MeetingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [effectiveAt, setEffectiveAt] = useState(new Date().toISOString().slice(0, 10));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [creating, setCreating] = useState(false);
  const [m, setM] = useState({ title: '', scheduledAt: '', mode: 'VIDEO', venue: '', providerUrl: '' });
  const [fe, setFe] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    if (caps.includes('COC_PREPARE')) api.get<RegisterVersion[]>('/creditor-registers').then(setVersions).catch((e) => setError(errorMessage(e)));
    api.get<MeetingRow[]>('/meetings').then(setMeetings).catch((e) => setError(errorMessage(e)));
  }, [api, caps]);
  useEffect(load, [load]);

  const pick = async (file: File | undefined) => {
    setPreview(null);
    if (!file) { setCsv(null); return; }
    if (file.size > 2 * 1024 * 1024) { setError('The file is larger than 2 MB.'); return; }
    const text = await file.text();
    setCsv({ name: file.name, text });
    try { setPreview(await api.post<Preview>('/creditor-registers/preview', { csv: text })); } catch (e) { setError(errorMessage(e)); }
  };

  const save = async () => {
    if (!csv) return;
    setError(null);
    try {
      const r = await api.post<{ approvable: boolean }>('/creditor-registers/import', { fileName: csv.name, csv: csv.text, effectiveAt });
      toast(r.approvable ? 'Register saved as a draft. A checker checks it, then the appointed professional approves it.' : 'Saved with errors: correct the file and import again.');
      setImporting(false); setCsv(null); setPreview(null); load();
    } catch (e) { setError(errorMessage(e)); }
  };

  const createMeeting = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setFe({});
    try {
      await api.post('/meetings', { title: m.title, scheduledAt: istIso(m.scheduledAt), mode: m.mode, venue: m.venue || null, providerUrl: m.providerUrl || null });
      toast('Meeting created as a draft.');
      setCreating(false); load();
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  const meetingHref = (id: string) => `/cases/${caseId}/meetings/${id}${as ? `?as=${as}` : ''}`;

  return (
    <section className="view">
      <ErrorBanner message={error} />

      {versions !== null && (
        <div className="card">
          <div className="view-head">
            <h2 className="title">Creditor register</h2>
            {prepare && <button className="btn" onClick={() => setImporting(true)}>Import a register (CSV)</button>}
          </div>
          {versions.length === 0 ? <div className="empty">No register imported yet. The CoC notice goes to the people in the approved register, and votes use its voting shares.</div> : (
            <div className="list">
              {versions.map((v) => (
                <div key={v.id} className="list-row">
                  <div>
                    <b>Version {v.versionNo}</b> · {v.sourceFileName} <span className="small">· as on {onDate(v.effectiveAt)} · {v.totals.lines} lines · {v.totals.voters} voting · total {v.totals.votingShare}%</span>
                    <div className="small mono" title={v.sourceHash}>file hash {v.sourceHash.slice(0, 16)}…{v.issues.length ? ` · ${v.issues.filter((i) => i.severity === 'ERROR').length} errors, ${v.issues.filter((i) => i.severity === 'WARNING').length} warnings` : ''}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Chip state={v.status === 'DRAFT' ? 'PROPOSED' : v.status === 'APPROVED' ? 'VERIFIED' : 'SUPERSEDED'}>{v.status.toLowerCase()}</Chip>
                    {v.status === 'DRAFT' && !v.checkedById && <span className="chip PREPARED">awaiting check</span>}
                    {v.status === 'DRAFT' && v.checkedById && <span className="chip CHECKED">checked · awaiting approval</span>}
                    {checksRegister && v.status === 'DRAFT' && !v.checkedById && v.uploadedById !== me && !v.issues.some((i) => i.severity === 'ERROR') && <button className="btn" onClick={async () => { try { await api.post(`/creditor-registers/${v.id}/check`); toast('Register checked. The appointed professional can now approve it.'); load(); } catch (e) { setError(errorMessage(e)); } }}>Check</button>}
                    {approve && v.status === 'DRAFT' && v.checkedById && !v.issues.some((i) => i.severity === 'ERROR') && <button className="btn good" onClick={async () => { try { await api.post(`/creditor-registers/${v.id}/approve`); toast('Register approved.'); load(); } catch (e) { setError(errorMessage(e)); } }}>Approve</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="view-head">
        <h2 className="title">CoC meetings</h2>
        {prepare && <button className="btn primary" onClick={() => setCreating(true)}>New meeting</button>}
      </div>
      {meetings === null ? <p className="note">Loading…</p> : meetings.length === 0 ? <div className="empty">No meetings{prepare ? '' : ' with an issued notice'} yet.</div> : (
        <div className="list">
          {meetings.map((x) => (
            <Link key={x.id} href={meetingHref(x.id)} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span><b>{x.title}</b> <span className="small">· meeting {x.seq} · {x.mode.toLowerCase().replace('_', ' ')}</span></span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="small">{when(x.scheduledAt)}</span><Chip state={x.status === 'HELD' ? 'VERIFIED' : x.status === 'CANCELLED' ? 'CANCELLED' : 'PROPOSED'}>{STATUS_LABEL[x.status] ?? x.status}</Chip></span>
            </Link>
          ))}
        </div>
      )}

      {importing && (
        <Drawer title="Import the creditor register" onClose={() => { setImporting(false); setPreview(null); setCsv(null); }}>
          <div className="form-grid">
            <div className="note">CSV columns: party_ref, party_name, category, related_party, representative_email, admitted_amount, voting_share_percent, evidence_ref. Nothing is saved until you choose &quot;Save as draft&quot;.</div>
            <Field id="rf" label="CSV file"><input id="rf" type="file" accept=".csv,text/csv" onChange={(e) => void pick(e.target.files?.[0])} /></Field>
            <Field id="re" label="Register as on"><input id="re" type="date" value={effectiveAt} onChange={(e) => setEffectiveAt(e.target.value)} /></Field>
            {preview && (
              <>
                {preview.rulePack.note && <div className="disclaimer">{preview.rulePack.note}</div>}
                <div className={`integrity${preview.approvable ? '' : ' fail'}`}>
                  {preview.totals.lines} lines · {preview.totals.voters} with a vote · voting shares total {preview.totals.votingShare}% · {preview.approvable ? 'no errors' : `${preview.issues.filter((i) => i.severity === 'ERROR').length} error(s)`}
                </div>
                {preview.issues.length > 0 && (
                  <div className="list">{preview.issues.map((i, k) => <div key={k} className="small" style={{ color: i.severity === 'ERROR' ? 'var(--bad)' : 'var(--warn)' }}>{i.line ? `Line ${i.line}` : 'File'} · {i.field}: {i.message}</div>)}</div>
                )}
                <div className="table-wrap">
                  <table className="reg">
                    <thead><tr><th>Line</th><th>Party</th><th>Category</th><th>Representative</th><th>Admitted</th><th>Voting share</th></tr></thead>
                    <tbody>{preview.lines.map((l) => <tr key={l.line}><td>{l.line}</td><td>{l.partyName} <span className="small mono">{l.partyRef}</span>{l.relatedParty ? ' (related)' : ''}</td><td className="small">{l.category.toLowerCase().replace(/_/g, ' ')}</td><td className="small">{l.email}</td><td className="num">{l.admittedAmount ?? '—'}</td><td className="num">{l.votes ? `${l.votingShare}%` : 'no vote'}</td></tr>)}</tbody>
                  </table>
                </div>
                <div className="form-actions"><button className="btn primary" onClick={() => void save()}>Save as draft</button></div>
              </>
            )}
          </div>
        </Drawer>
      )}

      {creating && (
        <Drawer title="New CoC meeting" onClose={() => setCreating(false)}>
          <form onSubmit={createMeeting} className="form-grid">
            <Field id="mt" label="Title" error={fe.title}><input id="mt" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} placeholder="3rd meeting of the Committee of Creditors" /></Field>
            <Field id="ms" label="Date and time (IST)" error={fe.scheduledAt}><input id="ms" type="datetime-local" value={m.scheduledAt} onChange={(e) => setM({ ...m, scheduledAt: e.target.value })} /></Field>
            <Field id="mm" label="Mode"><select id="mm" value={m.mode} onChange={(e) => setM({ ...m, mode: e.target.value })}><option value="VIDEO">Video</option><option value="HYBRID">In person and video</option><option value="IN_PERSON">In person</option></select></Field>
            {m.mode !== 'VIDEO' && <Field id="mv" label="Venue"><input id="mv" value={m.venue} onChange={(e) => setM({ ...m, venue: e.target.value })} /></Field>}
            {m.mode !== 'IN_PERSON' && <Field id="mp" label="Video link (Zoom, Teams…)"><input id="mp" value={m.providerUrl} onChange={(e) => setM({ ...m, providerUrl: e.target.value })} /></Field>}
            <div className="form-actions"><button className="btn primary">Create</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
