'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { Chip, ErrorBanner, onDate, useToast } from '../ui';

interface Order { id: string; forum: string; forumLabel: string; orderDate: string; subject: string; caseNo: string | null; remarks: string | null; issuesVerified: boolean; headnote: string | null; starred: boolean; textSections: string[] }
interface Group { key: string; label: string; sections: string[]; orders: Order[]; total: number }
interface Data { issues: string[]; groups: Group[]; all: { key: string; label: string; stage: string }[]; note: string }

const STAGE: Record<string, string> = { ADMISSION: 'Admission', CIRP: 'During CIRP', RESOLUTION: 'Resolution plan', LIQUIDATION: 'Liquidation', PERSONAL: 'Personal guarantors', GENERAL: 'General' };

/**
 * Case law for this case: the team marks the points of law that are live, and the library brings
 * the orders that deal with them (confirmed tags first, then the higher forum, then the latest).
 * For the professional and the case team only.
 */
export function CaseLawTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);

  const load = useCallback(() => { api.get<Data>('/caselaw').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const save = async () => {
    if (!picking) return;
    try { await api.post('/caselaw/issues', { issues: picking }); toast('Points of law saved.'); setPicking(null); load(); } catch (e) { setError(errorMessage(e)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const stages = [...new Set(d.all.map((i) => i.stage))];
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>Case law for this case</h2>
        <div style={{ display: 'flex', gap: 8 }}><Link className="btn" href="/caselaw">Open the library</Link><button className="btn primary" onClick={() => setPicking(d.issues)}>Points of law on this case</button></div>
      </div>
      <p className="note">{d.note}</p>

      {picking && (
        <div className="card" style={{ marginBottom: 12 }}>
          <div className="note">Tick the questions that are live on this case. The library shows orders on each.</div>
          {stages.map((st) => (
            <div key={st} style={{ marginTop: 8 }}>
              <b>{STAGE[st] ?? st}</b>
              <div style={{ columns: 2, columnGap: 18, marginTop: 4 }}>{d.all.filter((i) => i.stage === st).map((i) => (
                <label key={i.key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', breakInside: 'avoid', marginBottom: 4 }}>
                  <input type="checkbox" checked={picking.includes(i.key)} onChange={(e) => setPicking(e.target.checked ? [...picking, i.key] : picking.filter((k) => k !== i.key))} />
                  <span>{i.label}</span>
                </label>
              ))}</div>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button className="btn primary" onClick={() => void save()}>Save</button><button className="btn" onClick={() => setPicking(null)}>Cancel</button></div>
        </div>
      )}

      {d.groups.length === 0 && !picking && <p className="note">No points of law marked yet. Choose “Points of law on this case” to bring the relevant orders here.</p>}
      {d.groups.map((g) => (
        <div key={g.key} className="card" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>{g.label}</h3>
            <span className="note">{g.sections.length ? `s. ${g.sections.join(', ')} · ` : ''}{g.total.toLocaleString('en-IN')} order(s) in the library · <Link href={`/caselaw?issue=${g.key}`}>see all</Link></span>
          </div>
          {g.orders.length === 0 && <p className="note">No orders tagged with this point yet. Tags appear as the library reads each order&apos;s text.</p>}
          <div className="list">{g.orders.map((o) => (
            <div key={o.id} className="list-row" style={{ display: 'block' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {o.starred && <span title="Starred by the practice">★</span>}
                <Chip state="info">{o.forumLabel}</Chip><span className="note">{onDate(o.orderDate)}</span>
                <b>{o.subject.replace(/^in the matter of\s+/i, '')}</b>
                {o.remarks && <span className="note">{o.remarks}</span>}
                <span className={`chip ${o.issuesVerified ? 'APPROVED' : 'PROPOSED'}`}>{o.issuesVerified ? 'confirmed' : 'suggested'}</span>
              </div>
              {o.headnote && <div className="note" style={{ marginTop: 4 }}>{o.headnote}</div>}
              <div style={{ marginTop: 4 }}><a className="small" href={`/caselaw/view/${o.id}`} target="_blank" rel="noopener noreferrer">Open the order</a></div>
            </div>
          ))}</div>
        </div>
      ))}
    </section>
  );
}
