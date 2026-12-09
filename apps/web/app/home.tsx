'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PetitionsHome } from '../components/PetitionsHome';
import { SignIn } from '../components/SignIn';
import { Chip, ErrorBanner, onDate, TopBar, when } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { EVENT_TYPE_LABEL, MyCase, ROUTE_LABEL, UpcomingItem } from '../lib/types';
import { useMe } from '../lib/use-me';

/** SC-01: sign-in, then My Cases and Upcoming. Only cases the person is assigned to appear. */
export default function Home({ devAuth, cognito, quick = [] }: { devAuth: boolean; cognito: boolean; quick?: { label: string; email: string }[] }) {
  const { me, loading } = useMe();
  const [cases, setCases] = useState<MyCase[] | null>(null);
  const [upcoming, setUpcoming] = useState<UpcomingItem[] | null>(null);
  const [caseFilter, setCaseFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api<MyCase[]>('/me/cases').then(setCases).catch((e) => setError(errorMessage(e)));
  }, [me]);

  useEffect(() => {
    if (!me) return;
    const q = new URLSearchParams({ days: '60', ...(caseFilter ? { caseId: caseFilter } : {}), ...(typeFilter ? { type: typeFilter } : {}) });
    api<UpcomingItem[]>(`/me/upcoming?${q}`).then(setUpcoming).catch((e) => setError(errorMessage(e)));
  }, [me, caseFilter, typeFilter]);

  const practice = me?.organisations.some((o) => o.kind === 'IP_PRACTICE') ?? false;
  if (loading) return <><TopBar /><main className="wrap"><p className="note">Checking your sign-in…</p></main></>;

  if (!me) {
    return (
      <>
        <TopBar />
        <main className="wrap" style={{ maxWidth: 460 }}>
          <div className="page-head"><div><h1 className="co-name">AG Insolvency</h1><div className="co-meta">Case workspace for corporate insolvency proceedings</div></div></div>
          {!cognito && !devAuth ? <div className="banner error">Sign-in is not configured on this server.</div> : <SignIn quick={quick} />}
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head">
          <div>
            <h1 className="co-name">{practice || (cases?.length ?? 0) > 0 ? 'My cases' : 'My matters'}</h1>
            <div className="co-meta">Signed in as {me.name}{me.ibbiRegNo ? ` · ${me.ibbiRegNo}` : ''}</div>
          </div>
          {me.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') && <Link className="btn primary" href="/cases/new">Open a case</Link>}
        </div>
        <ErrorBanner message={error} />

        {/* A practice sees its CIRP cases first; a company, creditor or law firm its petitions first. */}
        {!practice && <PetitionsHome first />}

        {(practice || (cases?.length ?? 0) > 0) && <section className="view">
          {cases === null ? <p className="note">Loading your cases…</p> : cases.length === 0 ? (
            <div className="empty">You are not assigned to any case yet. When the professional handling a case invites you, open the link in the invitation.</div>
          ) : (
            <div className="cards">
              {cases.map((c) => (
                <Link key={c.caseId} href={`/cases/${c.caseId}${c.capacities.length === 1 ? `?as=${c.capacities[0].assignmentId}` : ''}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Chip state={c.status} />
                    <span className="chip info">{ROUTE_LABEL[c.route] ?? c.route}</span>
                    {c.pendingApprovals > 0 && <span className="chip late">{c.pendingApprovals} waiting for approval</span>}
                  </div>
                  <h4 style={{ margin: '4px 0 0' }}>{c.debtorName}</h4>
                  <div className="small mono">{c.debtorCin ?? 'CIN not recorded'} · {c.internalRef}</div>
                  <div className="small">You act as: {c.capacities.map((k) => `${k.label}${k.party ? ` (for ${k.party})` : ''}`).join('; ')}</div>
                  {c.processDay !== null && <div className="small">Day {c.processDay} of the process (commenced {onDate(c.commencementDate)})</div>}
                  <div className="small">{c.nextEvent ? <>Next: {c.nextEvent.title} · {when(c.nextEvent.startsAt)} · <i>{c.nextEvent.stateLabel}</i></> : 'No upcoming events'}</div>
                </Link>
              ))}
            </div>
          )}
        </section>}

        {practice && <PetitionsHome first={false} />}

        {(practice || (cases?.length ?? 0) > 0) && <section className="view">
          <div className="view-head">
            <h2 className="title">Upcoming (next 60 days)</h2>
            <div className="filters" style={{ display: 'flex', gap: 8 }}>
              <select aria-label="Case" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)}>
                <option value="">All cases</option>
                {cases?.map((c) => <option key={c.caseId} value={c.caseId}>{c.debtorName}</option>)}
              </select>
              <select aria-label="Event type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="">All types</option>
                {Object.entries(EVENT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          {upcoming === null ? <p className="note">Loading…</p> : upcoming.length === 0 ? <div className="empty">Nothing scheduled.</div> : (
            <div className="list">
              {upcoming.map((u) => (
                <div key={u.id} className="list-row">
                  <div>
                    <div><b>{u.title}</b> <span className="small">· {EVENT_TYPE_LABEL[u.type]}</span></div>
                    <div className="small">{u.debtorName} · {u.internalRef}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <span className="small">{when(u.startsAt)}</span>
                    <Chip state={u.state}>{u.stateLabel}</Chip>
                    {u.join.kind === 'OPEN' ? <a className="btn" href={u.join.url} target="_blank" rel="noopener noreferrer">{u.join.official ? 'Open official link' : 'Join meeting'}</a> : <span className="small" title={u.join.reason}>{u.join.reason}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>}
      </main>
    </>
  );
}
