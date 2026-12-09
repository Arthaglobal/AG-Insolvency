'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { AUDIENCE_LABEL, CaseOverview, DocItem, PRIVATE_LABEL, ROOM_LABEL, VERIFICATION_LABEL } from '../../lib/types';
import { bytes, Chip, Drawer, ErrorBanner, Field, onDate, useToast } from '../ui';

const CATEGORIES: [string, string][] = [['APPOINTMENT', 'Appointment'], ['ORDER', 'Order'], ['PUBLIC_ANNOUNCEMENT', 'Public announcement'], ['CLAIMS_LIST', 'Claims list'], ['EOI', 'EOI / Form G'], ['AUCTION_NOTICE', 'Auction notice'], ['NOTICE', 'Notice'], ['CORRESPONDENCE', 'Correspondence'], ['FINANCIAL_STATEMENTS', 'Financial statements'], ['CIRP_COSTS', 'CIRP costs'], ['CREDITORS_LIST', 'List of creditors (FCs, OCs, workmen)'], ['RFRP', 'RFRP / evaluation matrix'], ['VALUATION', 'Valuation'], ['RESOLUTION_PLAN', 'Resolution plan'], ['DEPOSIT', 'Deposit / guarantee'], ['OTHER', 'Other']];
const DATA_ROOM: [string, string][] = [['FINANCIAL_STATEMENTS', 'Financial statements (previous years)'], ['CIRP_COSTS', 'CIRP costs'], ['CREDITORS_LIST', 'List of creditors – financial, operational, workmen and employees'], ['RFRP', 'RFRP and evaluation matrix']];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);

/** The case's document vault: audience per document, every version kept and hashed. */
export function DocumentsTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const team = ['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR', 'SUPPORT'].includes(data.actingAs.capacity);
  const canUpload = data.actingAs.capabilities.includes('DOC_UPLOAD') && data.case.status === 'ACTIVE';
  const [docs, setDocs] = useState<DocItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const ownParty = data.actingAs.partyId ?? '';
  const [f, setF] = useState({ title: '', category: 'OTHER', audience: team ? 'TEAM' : 'PARTY', partyId: team ? '' : ownParty });
  const [file, setFile] = useState<File | null>(null);

  const [room, setRoom] = useState<{ inRoom: boolean; members: { userId: string; name: string; role: string }[]; pending: number } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [to, setTo] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const load = useCallback(() => {
    api.get<DocItem[]>('/documents').then(setDocs).catch((e) => setError(errorMessage(e)));
    api.get<typeof room>('/documents/room').then((r) => { setRoom(r); if (r) setTo(r.members.map((m) => m.userId)); }).catch(() => setRoom(null));
  }, [api]);
  useEffect(load, [load]);

  const share = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) { setError('Choose a file.'); return; }
    if (to.length === 0) { setError('Choose at least one person to share with.'); return; }
    setBusy(true); setError(null);
    const form = new FormData();
    form.append('file', file); form.append('title', f.title); form.append('category', f.category); form.append('audience', 'DIRECTORS');
    form.append('recipients', JSON.stringify(to)); if (message.trim()) form.append('message', message.trim());
    try { await api.upload('/documents', form); toast('Shared. It shows as pending review for the people you chose.'); setSharing(false); setFile(null); setMessage(''); setF({ ...f, title: '' }); load(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const markReviewed = async (id: string) => {
    try { await api.post(`/documents/${id}/reviewed`, {}); toast('Marked as reviewed.'); load(); } catch (err) { setError(errorMessage(err)); }
  };
  const pendingDocs = (docs ?? []).filter((d) => d.room?.pending);
  const applicant = data.actingAs.capacity === 'RESOLUTION_APPLICANT';
  if (applicant) {
    const shared = (docs ?? []).filter((d) => d.audience !== 'PRIVATE');
    const groups: [string, string, DocItem[]][] = [...DATA_ROOM.map(([k, l]) => [k, l, shared.filter((d) => d.category === k)] as [string, string, DocItem[]]), ['OTHER', 'Other papers', shared.filter((d) => !DATA_ROOM.some(([k]) => k === d.category))]];
    return (
      <section className="view">
        <ErrorBanner message={error} />
        <div className="view-head"><h2 className="title">Data room</h2></div>
        <div className="note">Papers the RP has shared with resolution applicants under the confidentiality undertaking (s.29(2)). Your own drafts, valuation and guarantees are under Resolution plan and Valuation.</div>
        {docs === null ? <p className="note">Loading…</p> : groups.map(([k, l, list]) => (
          <div key={k} className="card" style={{ marginTop: 12 }}>
            <h4>{l} <span className="note">({list.length})</span></h4>
            {list.length === 0 ? <div className="note">Not shared yet.</div> : <div className="list">{list.map((d) => (
              <div key={d.id} className="list-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <b>{d.title}</b>{d.latest && <span className="note">{d.latest.fileName} · {bytes(d.latest.size)} · {onDate(d.latest.createdAt)}</span>}
                {d.latest && (d.latest.scanVerdict === 'CLEAN' || d.latest.scanVerdict === 'PENDING') && <a href={api.downloadUrl(d.id, d.latest.versionNo)}>Download</a>}
              </div>
            ))}</div>}
          </div>
        ))}
      </section>
    );
  }

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) { setError('Choose a file.'); return; }
    setBusy(true); setError(null);
    const form = new FormData();
    form.append('file', file);
    Object.entries(f).forEach(([k, v]) => form.append(k, v));
    try {
      const r = await api.upload<{ scan: string }>('/documents', form);
      toast(r.scan === 'INFECTED' ? 'The malware scan flagged the file; it was not stored in the vault.' : r.scan === 'PENDING' ? 'Uploaded. It can be downloaded once the malware scan finishes.' : 'Document added.');
      setAdding(false); setFile(null); setF({ ...f, title: '' }); load();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 className="title">Documents</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          {room?.inRoom && data.case.status === 'ACTIVE' && <button className="btn primary" onClick={() => setSharing(true)}>Share in the directors&apos; room</button>}
          {canUpload && <button className={room?.inRoom ? 'btn' : 'btn primary'} onClick={() => setAdding(true)}>Add a document</button>}
        </div>
      </div>
      {pendingDocs.length > 0 && (
        <div className="banner warn splash" role="status">
          <b>{pendingDocs.length} document{pendingDocs.length === 1 ? '' : 's'} pending your review</b> — shared with you in the directors&apos; room: {pendingDocs.slice(0, 3).map((d) => d.title).join(', ')}{pendingDocs.length > 3 ? ' …' : ''}.
          <button className="linkbtn" style={{ marginLeft: 8 }} onClick={() => setOnlyPending((x) => !x)}>{onlyPending ? 'Show all documents' : 'Show only these'}</button>
        </div>
      )}
      {room?.inRoom && <div className="note">The directors&apos; room is for the suspended directors and the directors&apos; advocates on this case. What you share there is seen only by the people you choose, not by the RP&apos;s team or creditors.</div>}
      {docs === null ? <p className="note">Loading…</p> : (onlyPending ? pendingDocs : docs).length === 0 ? <div className="empty">No documents you can see yet.</div> : (
        <div className="table-wrap">
          <table className="reg">
            <thead><tr><th>Document</th><th>Kind</th><th>Who sees it</th><th>Source</th><th>Latest version</th><th>SHA-256</th><th></th></tr></thead>
            <tbody>
              {(onlyPending ? pendingDocs : docs).map((d) => (
                <tr key={d.id} className={d.room?.pending ? 'row-pending' : undefined}>
                  <td>{d.title}{d.room && <div className="small">{d.room.byMe ? 'You shared' : `From ${d.room.sharedBy}`}{d.room.message ? ` – “${d.room.message}”` : ''}</div>}{d.room?.pending && <div><span className="chip PENDING">pending your review</span> <button className="linkbtn" onClick={() => markReviewed(d.id)}>Mark reviewed</button></div>}</td>
                  <td>{CATEGORY_LABEL[d.category] ?? d.category}</td>
                  <td>{d.audience === 'PRIVATE' ? PRIVATE_LABEL : d.room ? <>{ROOM_LABEL}<div className="small">{d.room.with.map((w) => `${w.name}${w.reviewed ? ' ✓' : ''}`).join(', ')}</div></> : <>{AUDIENCE_LABEL[d.audience]}{d.partyId ? ` (${data.parties.find((p) => p.id === d.partyId)?.name ?? ''})` : ''}</>}</td>
                  <td>{d.latest && <Chip state={d.latest.verification}>{VERIFICATION_LABEL[d.latest.verification]}</Chip>}{d.sourceUrl && <div className="small"><a href={d.sourceUrl} target="_blank" rel="noopener noreferrer">on IBBI</a>{d.latest?.sourceFetchedAt ? ` · copied ${onDate(d.latest.sourceFetchedAt)}` : ''}</div>}</td>
                  <td>{d.latest ? <>v{d.latest.versionNo} · {d.latest.fileName} · {bytes(d.latest.size)}<div className="small">{onDate(d.latest.createdAt)}{d.versions > 1 ? ` · ${d.versions} versions` : ''}</div></> : '—'}</td>
                  <td className="mono small" title={d.latest?.sha256}>{d.latest?.sha256.slice(0, 12)}…</td>
                  <td>{d.latest && (d.latest.scanVerdict === 'CLEAN' || d.latest.scanVerdict === 'PENDING'
                    ? <a href={api.downloadUrl(d.id, d.latest.versionNo)}>Download</a>
                    : <Chip state={d.latest.scanVerdict} />)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sharing && room && (
        <Drawer title="Share in the directors' room" onClose={() => setSharing(false)}>
          <form onSubmit={share} className="form-grid">
            <Field id="st" label="Title"><input id="st" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="sk" label="Kind"><select id="sk" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <fieldset style={{ gridColumn: '1 / -1', border: 0, padding: 0 }}>
              <legend className="note">Share with</legend>
              {room.members.length === 0 ? <div className="note">No other director or director&apos;s advocate is on this case yet.</div> : room.members.map((m) => (
                <label key={m.userId} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                  <input type="checkbox" checked={to.includes(m.userId)} onChange={(e) => setTo(e.target.checked ? [...to, m.userId] : to.filter((x) => x !== m.userId))} /> {m.name} <span className="note">· {m.role}</span>
                </label>
              ))}
            </fieldset>
            <Field id="sm" label="Message (optional)" wide><textarea id="sm" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="For example: please review before Friday's hearing" /></Field>
            <Field id="sf" label="File"><input id="sf" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
            <div className="form-actions"><button className="btn primary" disabled={busy || room.members.length === 0}>{busy ? 'Sharing…' : 'Share'}</button></div>
          </form>
        </Drawer>
      )}

      {adding && (
        <Drawer title="Add a document" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="form-grid">
            <Field id="dt" label="Title"><input id="dt" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="dk" label="Kind"><select id="dk" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {team ? (
              <>
                <Field id="da" label="Who sees it"><select id="da" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>{Object.entries(AUDIENCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                {f.audience === 'PARTY' && <Field id="dp" label="Party"><select id="dp" value={f.partyId} onChange={(e) => setF({ ...f, partyId: e.target.value })}><option value="">Choose…</option>{data.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
              </>
            ) : <div className="note">This document goes to the workspace of {data.actingAs.party}, visible to them and the RP&apos;s team only.</div>}
            <Field id="df" label="File"><input id="df" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
            <div className="form-actions"><button className="btn primary" disabled={busy}>{busy ? 'Uploading…' : 'Add'}</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
