'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBanner, TopBar, useToast } from '../../components/ui';
import { api, errorMessage, post } from '../../lib/api';
import { useMe } from '../../lib/use-me';

interface Client { id: string; name: string; subscriber: boolean; since: string; ended: boolean; advocates: string[]; advocateUserIds: string[]; files: { matterId: string; kind: string; cpNumber: string; bench: string; parties: string; status: string }[] }
interface Data { firm: string; isAdmin: boolean; advocates: { userId: string; name: string; email: string; isAdmin: boolean; title: string | null }[]; clients: Client[]; note: string }

/** A law firm's clients: who acts for each, and the petition files for each (the firm's own and the clients' files it is in). */
export default function FirmClients() {
  const { me } = useMe();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; ids: string[] } | null>(null);
  const load = useCallback(() => { api<Data>('/firm/clients').then(setD).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); return false; } };

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head"><div><div className="note"><Link href="/">Home</Link> › Clients</div><h1 className="co-name">{d?.firm ?? 'Clients'}</h1><div className="co-meta">{d?.note}</div></div></div>
        <ErrorBanner message={error} />
        {d && (
          <>
            <section className="view">
              <div className="view-head"><h2 className="title">Clients</h2>
                <form style={{ display: 'flex', gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(() => post('/firm/clients', { name }), 'Client added.').then((ok) => ok && setName('')); }}>
                  <input placeholder="New client's name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary" type="submit">Add client</button>
                </form>
              </div>
              {d.clients.length === 0 ? <div className="empty">No clients yet. A client is added when you follow a petition for them, or when a subscriber adds one of your advocates to their file.</div> : (
                <div className="list">{d.clients.map((c) => (
                  <div key={c.id} className="list-row" style={{ display: 'block', opacity: c.ended ? 0.6 : 1 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <b>{c.name}</b>{c.subscriber && <span className="chip info">subscriber</span>}{c.ended && <span className="chip SUPERSEDED">ended</span>}
                      <span className="small">since {c.since} · acting: {c.advocates.join(', ') || 'nobody assigned'}</span>
                      {d.isAdmin && <button className="linkbtn" onClick={() => setEditing({ id: c.id, ids: c.advocateUserIds })}>who acts</button>}
                      {d.isAdmin && <button className="linkbtn" onClick={() => void run(() => post(`/firm/clients/${c.id}`, { ended: !c.ended }), c.ended ? 'Client restored.' : 'Client marked as ended.')}>{c.ended ? 'restore' : 'end'}</button>}
                    </div>
                    {editing?.id === c.id && (
                      <div className="card" style={{ margin: '6px 0' }}>
                        {d.advocates.map((a) => <label key={a.userId} style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={editing.ids.includes(a.userId)} onChange={(e) => setEditing({ ...editing, ids: e.target.checked ? [...editing.ids, a.userId] : editing.ids.filter((x) => x !== a.userId) })} /> {a.name}{a.title ? ` (${a.title})` : ''}</label>)}
                        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><button className="btn primary" onClick={() => void run(() => post(`/firm/clients/${c.id}`, { advocateUserIds: editing.ids }), 'Saved.').then((ok) => ok && setEditing(null))}>Save</button><button className="btn" onClick={() => setEditing(null)}>Cancel</button></div>
                      </div>
                    )}
                    {c.files.length > 0 && <ul style={{ margin: '4px 0 0 18px' }}>{c.files.map((f) => <li key={f.matterId} className="small"><Link href={`/petitions/${f.matterId}`}>{f.cpNumber}</Link> · {f.bench} · {f.parties} · {f.kind}</li>)}</ul>}
                  </div>
                ))}</div>
              )}
            </section>
            <section className="view">
              <h2 className="title">Advocates of the firm</h2>
              <div className="list">{d.advocates.map((a) => <div key={a.userId} className="list-row">{a.name} <span className="small">{a.email}{a.title ? ` · ${a.title}` : ''}{a.isAdmin ? ' · administrator' : ''}</span></div>)}</div>
              <p className="note">New advocates join the firm through its administrator, as staff do in a practice.</p>
            </section>
          </>
        )}
      </main>
    </>
  );
}
