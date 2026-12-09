'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { DocItem } from '../../lib/types';
import { bytes, ErrorBanner, Field, onDate, useToast } from '../ui';

/** A party's own private papers of one kind (never seen by the RP's team or other parties). */
export function PrivatePapers({ api, category, heading, hint, onChange }: { api: CaseApi; category: string; heading: string; hint?: string; onChange?: (docs: DocItem[]) => void }) {
  const toast = useToast();
  const [docs, setDocs] = useState<DocItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.get<DocItem[]>('/documents').then((all) => { const mine = all.filter((d) => d.audience === 'PRIVATE' && d.category === category); setDocs(mine); onChange?.(mine); }).catch((e) => setError(errorMessage(e)));
  }, [api, category, onChange]);
  useEffect(load, [load]);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || title.trim().length < 2) { setError('Give a title and choose a file.'); return; }
    setBusy(true); setError(null);
    const f = new FormData(); f.append('file', file); f.append('title', title.trim()); f.append('category', category); f.append('audience', 'PRIVATE');
    try { await api.upload('/documents', f); toast('Saved to your private papers.'); setTitle(''); setFile(null); load(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <h4>{heading}</h4>
      {hint && <div className="note">{hint}</div>}
      <ErrorBanner message={error} />
      {docs === null ? <p className="note">Loading…</p> : docs.length === 0 ? <div className="empty">Nothing here yet.</div> : (
        <div className="list">{docs.map((d) => (
          <div key={d.id} className="list-row" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>{d.title}</b>
            {d.latest && <span className="note">v{d.latest.versionNo} · {d.latest.fileName} · {bytes(d.latest.size)} · {onDate(d.latest.createdAt)}</span>}
            {d.latest && <a href={api.downloadUrl(d.id, d.latest.versionNo)}>Download</a>}
          </div>
        ))}</div>
      )}
      <form onSubmit={add} className="form" style={{ marginTop: 10 }}>
        <Field id={`pt-${category}`} label="Title"><input id={`pt-${category}`} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field id={`pf-${category}`} label="File"><input id={`pf-${category}`} type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <div><button className="btn" disabled={busy}>{busy ? 'Uploading…' : 'Add'}</button></div>
      </form>
    </div>
  );
}
