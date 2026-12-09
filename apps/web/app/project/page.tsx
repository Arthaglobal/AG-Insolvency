'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Drawer, ErrorBanner, Field, onDate, TopBar, useToast } from '../../components/ui';
import { api, errorMessage, post } from '../../lib/api';
import { useMe } from '../../lib/use-me';

interface Item { id: string; key: string; title: string; milestone: string | null; status: string; area: string | null; kind: string; priority: string; owner: string; detail: string | null; doneOn: string | null; updatedAt: string; notes: number }
interface Milestone { key: string; title: string; goal: string; target: string; total: number; done: number; percent: number }
interface Data { updated: string | null; statuses: { key: string; label: string }[]; milestones: Milestone[]; items: Item[]; counts: Record<string, number>; risks: { key: string; title: string; impact: string; mitigation: string }[]; log: { date: string; text: string }[] }
interface Note { id: string; authorName: string; body: string; createdAt: string }

const VIEWS = [['overview', 'Overview'], ['board', 'Board'], ['milestones', 'Milestones'], ['risks', 'Risks'], ['log', 'Change log']] as const;
const BOARD = ['NEW', 'BACKLOG', 'IN_PROGRESS', 'WAITING_VENKAT', 'DONE'];
const OWNER: Record<string, string> = { CLAUDE: 'Claude', VENKAT: 'Venkat', BOTH: 'Venkat and Claude' };
const KIND: Record<string, string> = { FEATURE: 'Feature', FIX: 'Fix', REVIEW: 'Legal review', DECISION: 'Decision', CHORE: 'Housekeeping' };

/** Project Manager for building AG Insolvency: milestones, backlog, what waits for Venkat, risks and the change log. */
export default function ProjectManager() {
  const { me } = useMe();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('overview');
  const [ms, setMs] = useState('');
  const [open, setOpen] = useState<Item | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState<{ title: string; detail: string; kind: string; priority: string } | null>(null);

  const load = useCallback(() => { api<Data>('/project').then(setD).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(load, [load]);
  const openItem = async (i: Item) => { setOpen(i); setNote(''); try { setNotes(await api<Note[]>(`/project/items/${i.id}/notes`)); } catch { setNotes([]); } };
  const change = async (i: Item, patch: Record<string, string>) => {
    try { await post(`/project/items/${i.id}`, patch); toast('Updated.'); setOpen({ ...i, ...patch }); load(); } catch (e) { setError(errorMessage(e)); }
  };
  const addNote = async (e: FormEvent) => {
    e.preventDefault(); if (!open || !note.trim()) return;
    try { await post(`/project/items/${open.id}/notes`, { body: note }); setNote(''); setNotes(await api<Note[]>(`/project/items/${open.id}/notes`)); load(); } catch (err) { setError(errorMessage(err)); }
  };
  const ask = async (e: FormEvent) => {
    e.preventDefault(); if (!asking) return;
    try { await post('/project/items', { title: asking.title, detail: asking.detail || undefined, kind: asking.kind, priority: asking.priority }); toast('Added as a new request. Claude will plan it.'); setAsking(null); load(); } catch (err) { setError(errorMessage(err)); }
  };

  const label = (s: string) => d?.statuses.find((x) => x.key === s)?.label ?? s;
  const items = (d?.items ?? []).filter((i) => !ms || i.milestone === ms);
  const card = (i: Item) => (
    <button key={i.id} className={`pm-card ${i.priority}`} onClick={() => void openItem(i)}>
      <span className="pm-card-title">{i.title}</span>
      <span className="small">{i.priority} · {KIND[i.kind] ?? i.kind}{i.area ? ` · ${i.area}` : ''}{i.owner !== 'CLAUDE' ? ` · ${OWNER[i.owner]}` : ''}{i.notes ? ` · ${i.notes} note${i.notes === 1 ? '' : 's'}` : ''}</span>
    </button>
  );

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head">
          <div><div className="note"><Link href="/">Home</Link> › Project</div><h1 className="co-name">Project Manager</h1><div className="co-meta">Building AG Insolvency{d?.updated ? ` · plan updated ${onDate(d.updated)}` : ''}</div></div>
          <button className="btn primary" onClick={() => setAsking({ title: '', detail: '', kind: 'FEATURE', priority: 'P2' })}>Ask for a change</button>
        </div>
        <ErrorBanner message={error} />
        <div className="section-buttons" style={{ marginBottom: 12 }}>{VIEWS.map(([k, l]) => <button key={k} className="section-btn" aria-current={view === k ? 'page' : undefined} onClick={() => setView(k)}>{l}</button>)}</div>
        {!d ? (!error && <p className="note">Loading…</p>) : (
          <>
            {view === 'overview' && (
              <>
                <div className="tile-grid">
                  {[['IN_PROGRESS', 'In progress'], ['WAITING_VENKAT', 'Waiting for you'], ['NEW', 'Your new requests'], ['BACKLOG', 'To do'], ['DONE', 'Done']].map(([k, l]) => (
                    <button key={k} className={`tile${k === 'WAITING_VENKAT' && d.counts[k] ? ' alert' : ''}`} onClick={() => setView('board')}><span className="tile-title">{d.counts[k] ?? 0}</span><span className="tile-line">{l}</span></button>
                  ))}
                </div>
                <section className="view" style={{ marginTop: 14 }}>
                  <h2 className="title">Needs your decision or review</h2>
                  {d.items.filter((i) => i.status === 'WAITING_VENKAT').length === 0 ? <div className="note">Nothing waiting for you.</div> : <div className="pm-list">{d.items.filter((i) => i.status === 'WAITING_VENKAT').map(card)}</div>}
                </section>
                <section className="view">
                  <h2 className="title">Now and next</h2>
                  <div className="pm-list">{d.items.filter((i) => i.status === 'IN_PROGRESS' || (i.status === 'BACKLOG' && i.priority === 'P1') || i.status === 'NEW').map(card)}</div>
                </section>
                <section className="view">
                  <h2 className="title">Milestones</h2>
                  {d.milestones.map((m) => (
                    <div key={m.key} className="pm-ms">
                      <div><b>{m.key} · {m.title}</b> <span className="note">target {onDate(m.target)} · {m.done} of {m.total} done</span></div>
                      <div className="pm-bar"><span style={{ width: `${m.percent}%` }} /></div>
                    </div>
                  ))}
                </section>
                {d.log[0] && <section className="view"><h2 className="title">Latest</h2><p><b>{onDate(d.log[0].date)}</b> – {d.log[0].text}</p></section>}
              </>
            )}

            {view === 'board' && (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                  <select aria-label="Milestone" value={ms} onChange={(e) => setMs(e.target.value)}><option value="">All milestones</option>{d.milestones.map((m) => <option key={m.key} value={m.key}>{m.key} · {m.title}</option>)}</select>
                  <span className="note">{items.length} items</span>
                </div>
                <div className="pm-board">
                  {BOARD.map((s) => (
                    <div key={s} className="pm-col">
                      <div className="pm-col-head">{label(s)} <span className="note">({items.filter((i) => i.status === s).length})</span></div>
                      {items.filter((i) => i.status === s).map(card)}
                    </div>
                  ))}
                </div>
              </>
            )}

            {view === 'milestones' && d.milestones.map((m) => (
              <section key={m.key} className="view">
                <div className="view-head"><h2 className="title">{m.key} · {m.title}</h2><span className="note">target {onDate(m.target)} · {m.percent}% done</span></div>
                <div className="note">{m.goal}</div>
                <div className="pm-bar" style={{ margin: '8px 0' }}><span style={{ width: `${m.percent}%` }} /></div>
                <div className="pm-list">{d.items.filter((i) => i.milestone === m.key && i.status !== 'DROPPED').sort((a, b) => BOARD.indexOf(a.status) - BOARD.indexOf(b.status)).map((i) => (
                  <div key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={`chip ${i.status === 'DONE' ? 'APPROVED' : i.status === 'WAITING_VENKAT' ? 'PENDING' : 'info'}`}>{label(i.status)}</span>{card(i)}</div>
                ))}</div>
              </section>
            ))}

            {view === 'risks' && (
              <div className="table-wrap"><table className="reg">
                <thead><tr><th>Risk</th><th>What it could do</th><th>What we do about it</th></tr></thead>
                <tbody>{d.risks.map((r) => <tr key={r.key}><td>{r.title}</td><td>{r.impact}</td><td>{r.mitigation}</td></tr>)}</tbody>
              </table></div>
            )}

            {view === 'log' && <div className="list">{d.log.map((l) => <div key={l.date + l.text} className="list-row"><b>{onDate(l.date)}</b> – {l.text}</div>)}</div>}
          </>
        )}

        {open && (
          <Drawer title={open.title} kicker={`${open.milestone ?? 'No milestone'} · ${KIND[open.kind] ?? open.kind}`} onClose={() => setOpen(null)}>
            <p className="note">{open.area ?? ''}{open.area ? ' · ' : ''}Owner: {OWNER[open.owner] ?? open.owner}{open.doneOn ? ` · done ${onDate(open.doneOn)}` : ''}</p>
            {open.detail && <p>{open.detail}</p>}
            <div className="form" style={{ marginTop: 8 }}>
              <Field id="pm-s" label="Status"><select id="pm-s" value={open.status} onChange={(e) => void change(open, { status: e.target.value })}>{d?.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
              <Field id="pm-p" label="Priority"><select id="pm-p" value={open.priority} onChange={(e) => void change(open, { priority: e.target.value })}><option value="P1">P1 – now</option><option value="P2">P2 – next</option><option value="P3">P3 – later</option></select></Field>
            </div>
            <h4 style={{ marginTop: 14 }}>Notes</h4>
            {notes.length === 0 ? <div className="note">No notes yet.</div> : <div className="list">{notes.map((n) => <div key={n.id} className="list-row"><b>{n.authorName}</b> <span className="note">{onDate(n.createdAt)}</span><div>{n.body}</div></div>)}</div>}
            <form onSubmit={addNote} style={{ marginTop: 8 }}><textarea rows={3} style={{ width: '100%' }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note or instruction for Claude" /><button className="btn" style={{ marginTop: 6 }}>Add note</button></form>
          </Drawer>
        )}

        {asking && (
          <Drawer title="Ask for a change" onClose={() => setAsking(null)}>
            <form onSubmit={ask} className="form-grid">
              <Field id="ak-t" label="What do you want"><input id="ak-t" value={asking.title} onChange={(e) => setAsking({ ...asking, title: e.target.value })} placeholder="For example: creditors should see the CoC agenda 5 days ahead" /></Field>
              <Field id="ak-k" label="Kind"><select id="ak-k" value={asking.kind} onChange={(e) => setAsking({ ...asking, kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field id="ak-p" label="Priority"><select id="ak-p" value={asking.priority} onChange={(e) => setAsking({ ...asking, priority: e.target.value })}><option value="P1">P1 – now</option><option value="P2">P2 – next</option><option value="P3">P3 – later</option></select></Field>
              <Field id="ak-d" label="Details" wide><textarea id="ak-d" rows={4} value={asking.detail} onChange={(e) => setAsking({ ...asking, detail: e.target.value })} /></Field>
              <div className="form-actions"><button className="btn primary">Add request</button></div>
            </form>
          </Drawer>
        )}
      </main>
    </>
  );
}
