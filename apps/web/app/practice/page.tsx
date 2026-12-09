'use client';

import { useCallback, useEffect, useState } from 'react';
import { ErrorBanner, TopBar, useToast } from '../../components/ui';
import { api, errorMessage, put } from '../../lib/api';
import { useMe } from '../../lib/use-me';

interface Staff { userId: string; name: string; email: string | null; ibbiRegNo: string | null; isAdmin: boolean; duty: string; title: string | null; disabled: boolean }
interface Practice { orgId: string; name: string; iAmAdmin: boolean; members: Staff[] }

const DUTIES = [['MAKER', 'Maker: prepares'], ['CHECKER', 'Checker: checks'], ['BOTH', 'Maker and checker'], ['NONE', 'View only']] as const;

/**
 * Practice staff and seats (AGCSCM's pattern): the practice's administrator says who prepares and who
 * checks. On each case the appointed professional then chooses the team and their areas, never beyond
 * the seat set here.
 */
export default function PracticePage() {
  const { me } = useMe();
  const toast = useToast();
  const [rows, setRows] = useState<Practice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});

  const load = useCallback(() => { api<Practice[]>('/orgs/mine/staff').then(setRows).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(load, [load]);
  const set = async (orgId: string, m: Staff, patch: { duty?: string; title?: string | null; isAdmin?: boolean }) => {
    setError(null);
    try { await put(`/orgs/${orgId}/staff/${m.userId}`, { duty: patch.duty ?? m.duty, ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.isAdmin !== undefined ? { isAdmin: patch.isAdmin } : {}) }); toast('Saved.'); load(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head"><div><h1 className="co-name">Practice staff</h1><div className="co-meta">Seats decide who may prepare and who may check. The appointed professional picks the team for each case on its Team tab, within these seats.</div></div></div>
        <ErrorBanner message={error} />
        {rows === null ? <p className="note">Loading…</p> : rows.length === 0 ? <div className="empty">You are not on the staff of an insolvency practice in AG Insolvency.</div> : rows.map((p) => (
          <section key={p.orgId} className="view">
            <div className="view-head"><h2 className="title">{p.name}</h2>{!p.iAmAdmin && <span className="note">View only: the practice&apos;s administrator sets seats.</span>}</div>
            <div className="list">
              {p.members.map((m) => (
                <div key={m.userId} className="list-row" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 220 }}><b>{m.name}</b>{m.isAdmin && <span className="chip info" style={{ marginLeft: 6 }}>administrator</span>}{m.disabled && <span className="chip CLOSED" style={{ marginLeft: 6 }}>disabled</span>}<div className="note">{m.email ?? ''}{m.ibbiRegNo ? ` · ${m.ibbiRegNo}` : ''}</div></div>
                  <select value={m.duty} disabled={!p.iAmAdmin} onChange={(e) => void set(p.orgId, m, { duty: e.target.value })} aria-label={`Seat of ${m.name}`}>{DUTIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <input value={titles[m.userId] ?? m.title ?? ''} disabled={!p.iAmAdmin} placeholder="Title (e.g. Accountant)" onChange={(e) => setTitles({ ...titles, [m.userId]: e.target.value })} onBlur={(e) => { if (e.target.value !== (m.title ?? '')) void set(p.orgId, m, { title: e.target.value || null }); }} aria-label={`Title of ${m.name}`} />
                  {p.iAmAdmin && m.userId !== me?.id && <label className="note" style={{ display: 'flex', gap: 4 }}><input type="checkbox" checked={m.isAdmin} onChange={(e) => void set(p.orgId, m, { isAdmin: e.target.checked })} /> administrator</label>}
                </div>
              ))}
            </div>
            <p className="note" style={{ marginTop: 8 }}>New staff join the practice when they first accept an invitation to one of its cases, or are added by the administrator (coming with practice management).</p>
          </section>
        ))}
      </main>
    </>
  );
}
