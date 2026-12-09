'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { ErrorBanner, Field, useToast } from '../ui';

interface Contact { id: string; folder: string; name: string; organisation: string | null; designation: string | null; email: string | null; phone: string | null; address: string | null; notes: string | null; partyId: string | null; shared: boolean; userId: string | null }
interface Data { folders: { key: string; label: string; count: number }[]; contacts: Contact[]; parties: { id: string; name: string; kind: string }[]; canEdit: boolean }

const blank = (folder: string) => ({ folder, name: '', organisation: '', designation: '', email: '', phone: '', address: '', notes: '', partyId: '', shared: folder === 'RP_OFFICE' || folder === 'DIRECTORS' || folder.endsWith('CREDITORS') });

/** Contacts: the people the team deals with on the case, in folders. Seen by the team only. */
export function ContactsTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const active = data.case.status === 'ACTIVE';
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [folder, setFolder] = useState('RP_OFFICE');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<(ReturnType<typeof blank> & { id?: string }) | null>(null);

  const load = useCallback(() => { api.get<Data>('/contacts').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!form) return;
    setError(null); setFe({});
    const body = { folder: form.folder, name: form.name, organisation: form.organisation || null, designation: form.designation || null, email: form.email || null, phone: form.phone || null, address: form.address || null, notes: form.notes || null, partyId: form.partyId || null, shared: form.shared };
    try { await api.post(form.id ? `/contacts/${form.id}` : '/contacts', body); toast(form.id ? 'Contact updated.' : 'Contact added.'); setForm(null); load(); } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const canEdit = d.canEdit && active;
  const list = d.contacts.filter((c) => c.folder === folder).filter((c) => !q || [c.name, c.organisation, c.designation, c.email, c.phone].some((x) => x?.toLowerCase().includes(q.toLowerCase())));
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Contacts</h2><div style={{ display: 'flex', gap: 8 }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search contacts" />{canEdit && <button className="btn primary" onClick={() => setForm(blank(folder))}>Add contact</button>}</div></div>
      <div className="note">Contacts marked <b>shown to all</b> appear under Contacts for everyone on the case (name, mobile, email, address; never your notes), except that directors and advocates do not see resolution applicants, and resolution applicants see only the RP and office. Others are kept for the team. Participants can also enter their own details, marked <i>entered by them</i>. Emails to creditors (CoC notices) are addressed to the contacts in the Financial and Operational creditors folders, matched to the party; the creditor register&apos;s email is used only when no contact is recorded. People who need access to the case are invited under People.</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>{d.folders.map((f) => <button key={f.key} className="chipbtn" aria-pressed={folder === f.key} onClick={() => setFolder(f.key)}>{f.label} ({f.count})</button>)}</div>

      {form && (
        <form onSubmit={save} className="form card" style={{ marginBottom: 12 }}>
          <h4>{form.id ? 'Edit contact' : 'New contact'}</h4>
          <Field id="folder" label="Folder"><select id="folder" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })}>{d.folders.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></Field>
          <Field id="name" label="Name" error={fe.name}><input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field id="org" label="Organisation / firm"><input id="org" value={form.organisation} onChange={(e) => setForm({ ...form, organisation: e.target.value })} /></Field>
          <Field id="des" label="Designation"><input id="des" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
          <Field id="email" label="Email" error={fe.email}><input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field id="phone" label="Mobile"><input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field id="party" label="Party on the case (optional)"><select id="party" value={form.partyId} onChange={(e) => setForm({ ...form, partyId: e.target.value })}><option value="">—</option>{d.parties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.kind.toLowerCase().replace(/_/g, ' ')})</option>)}</select></Field>
          <Field id="addr" label="Address" wide><input id="addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <label style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={form.shared} onChange={(e) => setForm({ ...form, shared: e.target.checked })} /> Show to everyone on the case under Contacts</label>
          <Field id="notes" label="Notes (team only)" wide><input id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      {list.length === 0 ? <div className="empty">No contacts in this folder{q ? ' match the search' : ''}.</div> : (
        <div className="list">{list.map((c) => (
          <div key={c.id} className="list-row" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ minWidth: 220 }}><b>{c.name}</b>{c.designation ? <span className="note"> · {c.designation}</span> : null}{c.organisation ? <div className="note">{c.organisation}</div> : null}</div>
            <div className="note">{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}{c.email && c.phone ? ' · ' : ''}{c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}</div>
            {c.shared && <span className="chip ACTIVE">shown to all</span>}
            {c.userId && <span className="chip">entered by them</span>}
            {c.partyId && <span className="chip info">{d.parties.find((p) => p.id === c.partyId)?.name ?? 'party'}</span>}
            {c.notes && <span className="note">{c.notes}</span>}
            {canEdit && !c.userId && <button className="btn" onClick={() => setForm({ id: c.id, folder: c.folder, name: c.name, organisation: c.organisation ?? '', designation: c.designation ?? '', email: c.email ?? '', phone: c.phone ?? '', address: c.address ?? '', notes: c.notes ?? '', partyId: c.partyId ?? '', shared: c.shared })}>Edit</button>}
          </div>
        ))}</div>
      )}
    </section>
  );
}
