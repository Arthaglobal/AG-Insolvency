'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, Field, useToast } from '../ui';

interface Card { name: string; organisation: string | null; designation: string | null; email: string | null; phone: string | null; address: string | null }
interface Row extends Card { id: string; folder: string; self: boolean; isMe: boolean }
interface Data { folders: { key: string; label: string; count: number }[]; contacts: Row[]; myFolder: string; myFolderLabel: string; mine: Card; hasCard: boolean; note: string | null }

const toForm = (c: Card) => ({ name: c.name ?? '', organisation: c.organisation ?? '', designation: c.designation ?? '', email: c.email ?? '', phone: c.phone ?? '', address: c.address ?? '' });

/** Contacts every login on the case sees: the RP and office, directors, creditors and others, plus a
 *  form for the person's own details. Directors and advocates do not see resolution applicants. */
export function DirectoryTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [folder, setFolder] = useState<string | null>(null);
  const [form, setForm] = useState<ReturnType<typeof toForm> | null>(null);

  const load = useCallback(() => { api.get<Data>('/directory').then((x) => { setD(x); if (!x.hasCard) setForm(toForm(x.mine)); }).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!form) return;
    setError(null); setFe({});
    try {
      await api.post('/directory/me', { name: form.name, organisation: form.organisation || null, designation: form.designation || null, email: form.email, phone: form.phone, address: form.address });
      toast('Your contact details are saved.'); setForm(null); load();
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const current = folder ?? d.folders[0]?.key;
  const list = d.contacts.filter((c) => c.folder === current);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Contacts</h2>{!form && <button className="btn primary" onClick={() => setForm(toForm(d.mine))}>{d.hasCard ? 'Edit my details' : 'Add my details'}</button>}</div>
      <div className="note">Name, mobile, email and address of the people on this case. {d.note}</div>

      {form && (
        <form onSubmit={save} className="form card" style={{ margin: '12px 0' }}>
          <h4>My contact details</h4>
          <div className="note" style={{ gridColumn: '1 / -1' }}>Shown to the others on this case under <b>{d.myFolderLabel}</b>.</div>
          <Field id="my-name" label="Name" error={fe.name}><input id="my-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field id="my-phone" label="Mobile number" error={fe.phone}><input id="my-phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field id="my-email" label="Email" error={fe.email}><input id="my-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field id="my-org" label="Organisation / firm (optional)"><input id="my-org" value={form.organisation} onChange={(e) => setForm({ ...form, organisation: e.target.value })} /></Field>
          <Field id="my-des" label="Designation (optional)"><input id="my-des" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
          <Field id="my-addr" label="Address" error={fe.address} wide><textarea id="my-addr" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save my details</button>{d.hasCard && <button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button>}</div>
        </form>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>{d.folders.map((f) => <button key={f.key} className="chipbtn" aria-pressed={current === f.key} onClick={() => setFolder(f.key)}>{f.label} ({f.count})</button>)}</div>
      {list.length === 0 ? <div className="empty">No contacts here yet.</div> : (
        <div className="list">{list.map((c) => (
          <div key={c.id} className="list-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 1fr) minmax(200px, 1fr) minmax(200px, 1.4fr)', gap: 12, alignItems: 'start' }}>
            <div><b>{c.name}</b>{c.isMe && <span className="chip info" style={{ marginLeft: 6 }}>you</span>}{c.designation ? <div className="note">{c.designation}</div> : null}{c.organisation ? <div className="note">{c.organisation}</div> : null}</div>
            <div className="note">{c.phone && <div><a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a></div>}{c.email && <div><a href={`mailto:${c.email}`}>{c.email}</a></div>}</div>
            <div className="note">{c.address ?? ''}</div>
          </div>
        ))}</div>
      )}
    </section>
  );
}
