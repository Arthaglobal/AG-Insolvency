'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, onDate } from '../ui';

interface Data {
  sections: { section: string; title: string | null; orders: number }[];
  section: string; sectionTitle: string | null; total: number; page: number; pageSize: number; note: string;
  orders: { id: string; forumLabel: string; orderDate: string; subject: string; caseNo: string | null; remarks: string | null; headnote: string | null; hasPdf: boolean; keySections: { section: string; title: string | null }[] }[];
}
const FORUMS: [string, string][] = [['', 'All forums'], ['supreme-court', 'Supreme Court'], ['high-courts', 'High Courts'], ['nclat', 'NCLAT'], ['nclt', 'NCLT']];

/** Case law for the person's role: the sections that matter to them, and the orders mainly about each. */
export function RoleCaseLaw({ api }: { api: CaseApi }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState({ section: '', forum: '', page: 1 });
  const load = useCallback(() => {
    const qs = new URLSearchParams({ ...(q.section ? { section: q.section } : {}), ...(q.forum ? { forum: q.forum } : {}), page: String(q.page) });
    api.get<Data>(`/caselaw/for-me?${qs}`).then(setD).catch((e) => setError(errorMessage(e)));
  }, [api, q]);
  useEffect(load, [load]);
  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const pages = Math.ceil(d.total / d.pageSize);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Case law</h2></div>
      <div className="note">Choose a section of the Code to see the orders of the Supreme Court, High Courts, NCLAT and NCLT that deal with it. {d.note}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
        {d.sections.map((s) => (
          <button key={s.section} className="chipbtn" aria-pressed={d.section === s.section} title={s.title ?? undefined} onClick={() => setQ({ ...q, section: s.section, page: 1 })}>
            s.{s.section}{s.title ? ` · ${s.title}` : ''} ({s.orders.toLocaleString('en-IN')})
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>s.{d.section}{d.sectionTitle ? ` – ${d.sectionTitle}` : ''}</b>
        <span className="note">{d.total.toLocaleString('en-IN')} orders</span>
        <select aria-label="Forum" value={q.forum} onChange={(e) => setQ({ ...q, forum: e.target.value, page: 1 })}>{FORUMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {d.orders.length === 0 ? <div className="empty">No orders yet for this section.</div> : (
        <div className="list" style={{ marginTop: 8 }}>{d.orders.map((o) => (
          <div key={o.id} className="list-row">
            <div><span className="chip info">{o.forumLabel}</span> <span className="note">{onDate(o.orderDate)}</span> {o.caseNo && <span className="mono small">{o.caseNo}</span>}</div>
            <div style={{ margin: '4px 0' }}>{o.subject}</div>
            {o.headnote && <div className="note">{o.headnote}</div>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {o.keySections.map((k) => <span key={k.section} className="chip APPROVED" title={k.title ?? undefined}>s.{k.section}{k.title ? ` – ${k.title}` : ''}</span>)}
              {o.hasPdf && <a className="small" href={`/caselaw/view/${o.id}`} target="_blank" rel="noopener noreferrer">Read the order</a>}
            </div>
          </div>
        ))}</div>
      )}
      {pages > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <button className="btn" disabled={q.page <= 1} onClick={() => setQ({ ...q, page: q.page - 1 })}>Previous</button>
          <span className="note">Page {d.page} of {pages}</span>
          <button className="btn" disabled={q.page >= pages} onClick={() => setQ({ ...q, page: q.page + 1 })}>Next</button>
        </div>
      )}
    </section>
  );
}
