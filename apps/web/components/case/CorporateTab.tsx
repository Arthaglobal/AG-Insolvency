'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, Field, useToast, when } from '../ui';

interface Table { columns: string[]; rows: string[][] }
interface Section { key: string; title: string; audience: string; body: string; table: Table | null; documentIds: string[]; documents: { id: string; title: string; category: string }[]; hint: string | null; builtIn: boolean; updatedAt: string | null }
interface Data { sections: Section[]; canEdit: boolean; audiences: string[] }
interface Doc { id: string; title: string; category: string }

const AUD_LABEL: Record<string, string> = { TEAM: 'team only', PARTICIPANTS: 'everyone on the case', RESOLUTION_APPLICANTS: 'team and resolution applicants' };

/**
 * Corporate: the corporate debtor's profile, one section at a time from the drop-down — background,
 * Information Memorandum (shared with resolution applicants), directors, shareholding pattern, and
 * any section the RP adds. Each has text, a table where useful, and documents from the case.
 */
export function CorporateTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const active = data.case.status === 'ACTIVE';
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [key, setKey] = useState('BACKGROUND');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ title: string; body: string; audience: string; table: Table | null; documentIds: string[] } | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [adding, setAdding] = useState(false);
  const [nf, setNf] = useState({ title: '', audience: 'TEAM', withTable: '' });

  const load = useCallback(() => { api.get<Data>('/corporate').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  useEffect(() => { api.get<{ documents?: Doc[] } | Doc[]>('/documents').then((r) => setDocs(Array.isArray(r) ? r : r.documents ?? [])).catch(() => setDocs([])); }, [api]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setFe({}); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const s = d.sections.find((x) => x.key === key) ?? d.sections[0];
  const canEdit = d.canEdit && active;

  const startEdit = () => { if (!s) return; setDraft({ title: s.title, body: s.body, audience: s.audience, table: s.table ? { columns: [...s.table.columns], rows: s.table.rows.map((r) => [...r]) } : null, documentIds: [...s.documentIds] }); setEditing(true); };
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!draft || !s) return;
    const table = draft.table ? { ...draft.table, rows: draft.table.rows.filter((r) => r.some((c) => c.trim())) } : null;
    if (await run(() => api.post(`/corporate/${s.key}`, { title: draft.title, body: draft.body, audience: draft.audience, table, documentIds: draft.documentIds }), 'Section saved.')) setEditing(false);
  };
  const addSection = async (e: FormEvent) => {
    e.preventDefault();
    const withTable = nf.withTable.split(',').map((c) => c.trim()).filter(Boolean);
    const r = await (async () => { try { const x = await api.post<{ key: string }>('/corporate', { title: nf.title, audience: nf.audience, withTable: withTable.length ? withTable : undefined }); toast('Section added.'); load(); return x; } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); return null; } })();
    if (r) { setAdding(false); setKey(r.key); setNf({ title: '', audience: 'TEAM', withTable: '' }); }
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 className="title">Corporate</h2>
          <select value={s?.key} onChange={(e) => { setKey(e.target.value); setEditing(false); }} aria-label="Section">{d.sections.map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}</select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canEdit && !editing && s && <button className="btn" onClick={startEdit}>Edit</button>}
          {canEdit && <button className="btn primary" onClick={() => setAdding(true)}>Add a section</button>}
        </div>
      </div>

      {adding && (
        <form onSubmit={addSection} className="form card" style={{ marginBottom: 12 }}>
          <h4>New section</h4>
          <Field id="nt" label="Title" error={fe.title}><input id="nt" value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="e.g. Plants and locations, Litigation summary, Key contracts" /></Field>
          <Field id="na" label="Who sees it"><select id="na" value={nf.audience} onChange={(e) => setNf({ ...nf, audience: e.target.value })}>{d.audiences.map((a) => <option key={a} value={a}>{AUD_LABEL[a]}</option>)}</select></Field>
          <Field id="nc" label="Table columns (optional, comma-separated)" wide><input id="nc" value={nf.withTable} onChange={(e) => setNf({ ...nf, withTable: e.target.value })} placeholder="e.g. Location, Owned / leased, Area, Status" /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Add</button><button className="btn" type="button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      )}

      {s && !editing && (
        <div className="card">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><h3 style={{ margin: 0 }}>{s.title}</h3><Chip state={s.audience === 'TEAM' ? 'SUPERSEDED' : 'info'}>{AUD_LABEL[s.audience]}</Chip>{s.updatedAt && <span className="note">updated {when(s.updatedAt)}</span>}</div>
          {s.hint && !s.body && <div className="note">{s.hint}</div>}
          {s.body ? <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{s.body}</div> : <div className="empty">Nothing written yet.</div>}
          {s.table && (
            <div style={{ overflowX: 'auto' }}>
              <table className="grid"><thead><tr>{s.table.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{s.table.rows.length === 0 ? <tr><td colSpan={s.table.columns.length} className="note">No rows yet.</td></tr> : s.table.rows.map((r, i) => <tr key={i}>{s.table!.columns.map((_, j) => <td key={j}>{r[j] ?? ''}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {s.documents.length > 0 && <div><b>Documents:</b> {s.documents.map((x) => <span key={x.id} className="chip info" style={{ marginRight: 6 }}>{x.title}</span>)} <span className="note">(open them under Documents)</span></div>}
        </div>
      )}

      {s && editing && draft && (
        <form onSubmit={save} className="form card">
          {!s.builtIn && <Field id="t" label="Title" error={fe.title}><input id="t" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>}
          <Field id="aud" label="Who sees it"><select id="aud" value={draft.audience} onChange={(e) => setDraft({ ...draft, audience: e.target.value })}>{d.audiences.map((a) => <option key={a} value={a}>{AUD_LABEL[a]}</option>)}</select></Field>
          {s.key === 'IM' && draft.audience === 'RESOLUTION_APPLICANTS' && <div className="note">Shared only with people who hold the resolution-applicant capacity on this case (after their confidentiality undertaking is recorded under People).</div>}
          <Field id="body" label="Text" wide><textarea id="body" rows={10} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} style={{ width: '100%' }} placeholder={s.hint ?? ''} /></Field>
          {draft.table && (
            <div>
              <b>Table</b>
              <div style={{ overflowX: 'auto' }}>
                <table className="grid"><thead><tr>{draft.table.columns.map((c) => <th key={c}>{c}</th>)}<th /></tr></thead>
                  <tbody>{draft.table.rows.map((r, i) => (
                    <tr key={i}>{draft.table!.columns.map((_, j) => <td key={j}><input value={r[j] ?? ''} onChange={(e) => { const rows = draft.table!.rows.map((x) => [...x]); rows[i][j] = e.target.value; setDraft({ ...draft, table: { ...draft.table!, rows } }); }} style={{ width: '100%', minWidth: 90 }} /></td>)}<td><button type="button" className="linkbtn" onClick={() => setDraft({ ...draft, table: { ...draft.table!, rows: draft.table!.rows.filter((_, x) => x !== i) } })}>remove</button></td></tr>
                  ))}</tbody>
                </table>
              </div>
              <button type="button" className="btn" onClick={() => setDraft({ ...draft, table: { ...draft.table!, rows: [...draft.table!.rows, draft.table!.columns.map(() => '')] } })}>Add row</button>
            </div>
          )}
          <div>
            <b>Documents from the case</b>
            {docs.length === 0 ? <div className="note">No documents on the case yet; upload them under Documents first.</div> : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>{docs.map((x) => <label key={x.id} className="chipbtn" style={{ display: 'inline-flex', gap: 4 }}><input type="checkbox" checked={draft.documentIds.includes(x.id)} onChange={(e) => setDraft({ ...draft, documentIds: e.target.checked ? [...draft.documentIds, x.id] : draft.documentIds.filter((y) => y !== x.id) })} />{x.title}</label>)}</div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setEditing(false)}>Cancel</button></div>
        </form>
      )}
    </section>
  );
}
