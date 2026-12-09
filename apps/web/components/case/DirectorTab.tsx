'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, Field, onDate, useToast } from '../ui';

interface GuideItem { title: string; text: string; ref?: string }
interface Tx { id: string; kindLabel: string; counterparty: string; description: string; amount: string | null; transactionOn: string | null; status: string; applicationRef: string | null; applicationOn: string | null; orderRef: string | null; orderOn: string | null; why: string }
interface Note { id: string; transactionId: string | null; title: string; body: string; updatedAt: string }
interface Data { director: string | null; debtorName: string; msme: boolean; guide: { key: string; title: string; items: GuideItem[] }[]; transactions: Tx[]; notes: Note[]; note: string }

/**
 * "My position" for a suspended director: rights, risks and how to defend; the avoidance transactions
 * that concern them; and their private defence notes (per transaction or general).
 */
export function DirectorTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ transactionId: string | null; title: string; body: string } | null>(null);
  const load = useCallback(() => { api.get<Data>('/director').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!draft) return;
    try { await api.post('/director/notes', draft); toast('Saved. Only you (and your counsel) can see it.'); setDraft(null); load(); } catch (err) { setError(errorMessage(err)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const notesFor = (id: string | null) => d.notes.filter((n) => n.transactionId === id);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <h2 style={{ marginTop: 0 }}>My position{d.director ? ` — ${d.director}` : ''}</h2>
      <div className="banner ok"><div>{d.note}</div></div>

      <h3>Transactions that concern you</h3>
      {d.transactions.length === 0 ? <p className="note">None shared with you. The RP reviews past transactions (preferential, undervalued, fraudulent, extortionate); you will see any that concern you once an application is filed, or earlier if the RP asks for your explanation.</p> : (
        <div className="list">{d.transactions.map((t) => (
          <div key={t.id} className="card" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><span className="chip PROPOSED">{t.kindLabel}</span><b>{t.counterparty}</b>{t.amount && <span className="note">₹ {Number(t.amount).toLocaleString('en-IN')}</span>}{t.transactionOn && <span className="note">{onDate(t.transactionOn)}</span>}</div>
            <div className="note" style={{ marginTop: 4 }}>{t.description}</div>
            <div className="small">{t.why}{t.applicationRef ? ` · ${t.applicationRef}${t.applicationOn ? ` (${onDate(t.applicationOn)})` : ''}` : ''}{t.orderRef ? ` · order ${t.orderRef}` : ''}</div>
            {notesFor(t.id).map((n) => <details key={n.id} style={{ marginTop: 6 }}><summary>{n.title}</summary><div style={{ whiteSpace: 'pre-wrap' }} className="small">{n.body}</div></details>)}
            <button className="linkbtn" onClick={() => setDraft({ transactionId: t.id, title: `My explanation: ${t.counterparty}`, body: '' })}>Add my explanation / defence note</button>
          </div>
        ))}</div>
      )}

      <div className="view-head"><h3>My notes</h3><button className="btn" onClick={() => setDraft({ transactionId: null, title: '', body: '' })}>Add a note</button></div>
      {draft && (
        <form className="form card" onSubmit={save} style={{ marginBottom: 12 }}>
          <Field id="t" label="Title" wide><input id="t" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field id="b" label="Note (facts, documents you hold, what you will say)" wide><textarea id="b" rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} style={{ width: '100%' }} /></Field>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setDraft(null)}>Cancel</button></div>
        </form>
      )}
      {notesFor(null).length === 0 && !draft ? <p className="note">No general notes yet.</p> : notesFor(null).map((n) => <details key={n.id} className="card" style={{ marginBottom: 6 }}><summary><b>{n.title}</b> <span className="small">· {onDate(n.updatedAt.slice(0, 10))}</span></summary><div style={{ whiteSpace: 'pre-wrap' }} className="small">{n.body}</div></details>)}

      {d.guide.map((sec) => (
        <div key={sec.key} style={{ marginTop: 16 }}>
          <h3>{sec.title}</h3>
          <div className="list">{sec.items.map((i) => (
            <div key={i.title} className="list-row" style={{ display: 'block' }}><b>{i.title}</b>{i.ref ? <span className="small"> · {i.ref}</span> : null}<div className="small">{i.text}</div></div>
          ))}</div>
        </div>
      ))}
    </section>
  );
}
