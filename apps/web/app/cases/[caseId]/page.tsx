'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ActionsTab } from '../../../components/case/ActionsTab';
import { CirpClock } from '../../../components/case/CirpClock';
import { DirectoryTab } from '../../../components/case/DirectoryTab';
import { StakeholderHome } from '../../../components/case/StakeholderHome';
import { ResolutionPlanTab } from '../../../components/case/ResolutionPlanTab';
import { ValuationTab } from '../../../components/case/ValuationTab';
import { RoleCaseLaw } from '../../../components/case/RoleCaseLaw';
import { CostsTab } from '../../../components/case/CostsTab';
import { FilingsTab } from '../../../components/case/FilingsTab';
import { TeamTab } from '../../../components/case/TeamTab';
import { AuditTab } from '../../../components/case/AuditTab';
import { CalendarTab } from '../../../components/case/CalendarTab';
import { CocTab } from '../../../components/case/CocTab';
import { ContactsTab } from '../../../components/case/ContactsTab';
import { CaseLawTab } from '../../../components/case/CaseLawTab';
import { DirectorTab } from '../../../components/case/DirectorTab';
import { NoticesTab } from '../../../components/case/NoticesTab';
import { NcltTab } from '../../../components/case/NcltTab';
import { ComplianceTab } from '../../../components/case/ComplianceTab';
import { MarketingTab } from '../../../components/case/MarketingTab';
import { RecordTab } from '../../../components/case/RecordTab';
import { DirectorsTeamTab } from '../../../components/case/DirectorsTeamTab';
import { CorporateTab } from '../../../components/case/CorporateTab';
import { DocumentsTab } from '../../../components/case/DocumentsTab';
import { IbbiTab } from '../../../components/case/IbbiTab';
import { OverviewTab } from '../../../components/case/OverviewTab';
import { PeopleTab } from '../../../components/case/PeopleTab';
import { ProcessTab } from '../../../components/case/ProcessTab';
import { ErrorBanner, onDate, TopBar } from '../../../components/ui';
import { ApiError, errorMessage } from '../../../lib/api';
import { caseApi } from '../../../lib/case-api';
import { CaseOverview, ROUTE_LABEL } from '../../../lib/types';
import { useMe } from '../../../lib/use-me';

const TABS = [
  ['home', 'Home', 'CASE_VIEW'],
  ['overview', 'Overview', 'CASE_VIEW'],
  ['corporate', 'Corporate', 'CASE_VIEW'],
  ['process', 'Process plan', 'CASE_VIEW'],
  ['coc', 'CoC', 'CASE_VIEW'],
  ['actions', 'Actions', 'CASE_VIEW'],
  ['costs', 'Costs', 'CASE_VIEW'],
  ['calendar', 'Calendar', 'CASE_VIEW'],
  ['documents', 'Documents', 'CASE_VIEW'],
  ['people', 'People', 'CASE_VIEW'],
  ['contacts', 'Contacts', 'TEAM'],
  ['directory', 'Contacts', 'CASE_VIEW'],
  ['caselaw', 'Case law', 'TEAM'],
  ['position', 'My position', 'CASE_VIEW'],
  ['notices', 'My notices and papers', 'CASE_VIEW'],
  ['nclt', 'NCLT and IAs', 'CASE_VIEW'],
  ['compliance', 'Process compliance', 'CASE_VIEW'],
  ['marketing', 'Finding a buyer', 'CASE_VIEW'],
  ['record', 'My record', 'CASE_VIEW'],
  ['directors', 'Directors', 'TEAM'],
  ['plan', 'Resolution plan', 'CASE_VIEW'],
  ['valuation', 'Valuation', 'CASE_VIEW'],
  ['law', 'Case law', 'CASE_VIEW'],
  ['team', 'Team', 'TEAM'],
  ['filings', 'Filings', 'TEAM'],
  ['ibbi', 'IBBI', 'CASE_VIEW'],
  ['audit', 'Audit trail', 'AUDIT_VIEW'],
] as const;

type TabKey = (typeof TABS)[number][0];

/**
 * Each stakeholder gets their own screens. The appointed professional sees everything; the team sees
 * the working screens; creditors see the committee's business; a suspended director, counsel and a
 * resolution applicant see what they are entitled to; support sees the record only. Labels differ
 * where the same screen means something else to the reader (the process plan is "Progress" to a
 * creditor).
 */
/** buttons: the main sections as a row of buttons; `more` go under a "More" drop-down. */
const SCREENS: Record<string, { tabs: TabKey[]; labels?: Partial<Record<TabKey, string>>; home: TabKey; buttons?: true; more?: TabKey[] }> = {
  IRP: { tabs: ['overview', 'corporate', 'process', 'coc', 'actions', 'costs', 'calendar', 'documents', 'people', 'contacts', 'directors', 'caselaw', 'team', 'filings', 'ibbi', 'audit'], home: 'overview' },
  RP: { tabs: ['overview', 'corporate', 'process', 'coc', 'actions', 'costs', 'calendar', 'documents', 'people', 'contacts', 'directors', 'caselaw', 'team', 'filings', 'ibbi', 'audit'], home: 'overview' },
  LIQUIDATOR: { tabs: ['overview', 'corporate', 'process', 'coc', 'actions', 'costs', 'calendar', 'documents', 'people', 'contacts', 'directors', 'caselaw', 'team', 'filings', 'ibbi', 'audit'], labels: { coc: 'Stakeholders' }, home: 'overview' },
  COORDINATOR: { tabs: ['overview', 'corporate', 'process', 'coc', 'actions', 'costs', 'calendar', 'documents', 'people', 'contacts', 'directors', 'caselaw', 'team', 'filings', 'ibbi'], home: 'overview' },
  FINANCIAL_CREDITOR: { tabs: ['home', 'coc', 'calendar', 'process', 'costs', 'documents', 'directory', 'law', 'overview', 'corporate', 'people'], labels: { coc: 'Meetings and voting', calendar: 'Hearings and dates', process: 'Progress', costs: 'CIRP costs', directory: 'Contacts', overview: 'Case details', corporate: 'The company', people: 'Who is who' }, home: 'home', buttons: true, more: ['overview', 'corporate', 'people'] },
  OPERATIONAL_CREDITOR: { tabs: ['home', 'coc', 'calendar', 'process', 'costs', 'documents', 'directory', 'law', 'overview', 'corporate', 'people'], labels: { coc: 'Meetings', calendar: 'Hearings and dates', process: 'Progress', costs: 'CIRP costs', directory: 'Contacts', overview: 'Case details', corporate: 'The company', people: 'Who is who' }, home: 'home', buttons: true, more: ['overview', 'corporate', 'people'] },
  SUSPENDED_DIRECTOR: { tabs: ['home', 'notices', 'nclt', 'compliance', 'marketing', 'record', 'position', 'coc', 'calendar', 'process', 'documents', 'directory', 'law', 'overview', 'corporate', 'people'], labels: { notices: 'Notices and papers', position: 'My position', coc: 'CoC meetings', process: 'Progress', calendar: 'Hearings and dates', directory: 'Contacts', overview: 'Case details', corporate: 'The company', people: 'Who is who' }, home: 'home', buttons: true, more: ['overview', 'corporate', 'people'] },
  RESOLUTION_APPLICANT: { tabs: ['home', 'corporate', 'process', 'documents', 'plan', 'valuation', 'directory', 'law', 'calendar', 'overview', 'people'], labels: { corporate: 'Company and IM', process: 'Clock and key dates', documents: 'Data room', plan: 'Resolution plan', valuation: 'Valuation', directory: 'Contacts', calendar: 'Dates', overview: 'Case details', people: 'Who is who' }, home: 'home', buttons: true, more: ['calendar', 'overview', 'people'] },
  COUNSEL: { tabs: ['home', 'notices', 'nclt', 'compliance', 'marketing', 'record', 'position', 'calendar', 'documents', 'directory', 'law', 'overview', 'people'], labels: { record: "Client's record", notices: "Client's notices and papers", position: "Client's position", calendar: 'Hearings', documents: 'Filings and papers', directory: 'Contacts', overview: 'Case details', people: 'Who is who' }, home: 'home', buttons: true, more: ['overview', 'people'] },
  SUPPORT: { tabs: ['overview', 'audit'], home: 'audit' },
};

function CaseWorkspace() {
  const { caseId } = useParams<{ caseId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const as = params.get('as');
  const requestedTab = params.get('tab');
  const { me } = useMe();
  const api = useMemo(() => caseApi(caseId, as), [caseId, as]);
  const [data, setData] = useState<CaseOverview | null>(null);
  const [choose, setChoose] = useState<{ assignmentId: string; label: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomPending, setRoomPending] = useState(0);
  const cap = data?.actingAs.capacity;
  useEffect(() => {
    if (cap !== 'SUSPENDED_DIRECTOR' && cap !== 'COUNSEL') return;
    api.get<{ pending: number }>('/documents/room').then((r) => setRoomPending(r.pending)).catch(() => setRoomPending(0));
  }, [api, cap, requestedTab]);

  const load = useCallback(() => {
    setError(null);
    api.get<CaseOverview>()
      .then((d) => { setData(d); setChoose(null); })
      .catch((e) => {
        if (e instanceof ApiError && e.code === 'CAPACITY_REQUIRED') {
          // Several capacities on this case: the person chooses; nothing is assumed.
          fetch(`/api/me/cases`).then((r) => r.json()).then((cs: { caseId: string; capacities: { assignmentId: string; label: string; party?: string | null }[] }[]) => {
            const mine = cs.find((c) => c.caseId === caseId);
            setChoose(mine?.capacities.map((c) => ({ assignmentId: c.assignmentId, label: `${c.label}${c.party ? ` for ${c.party}` : ''}` })) ?? []);
          });
        } else setError(errorMessage(e));
      });
  }, [api, caseId]);

  useEffect(load, [load]);

  const go = (next: Record<string, string>) => {
    const q = new URLSearchParams(params.toString());
    Object.entries(next).forEach(([k, v]) => q.set(k, v));
    router.push(`/cases/${caseId}?${q}`);
  };

  if (choose) {
    return (
      <>
        <TopBar me={me} />
        <main className="wrap" style={{ maxWidth: 640 }}>
          <div className="page-head"><div><h1 className="co-name">In which capacity are you working?</h1><div className="co-meta">You act on this case in more than one capacity. Each sees and does different things.</div></div></div>
          <div className="list">
            {choose.map((c) => <button key={c.assignmentId} className="list-row btn" onClick={() => go({ as: c.assignmentId })}>{c.label}</button>)}
          </div>
        </main>
      </>
    );
  }

  // 'TEAM' marks tabs for the professional's own team (the appointed professional and case team members).
  const caps = [...(data?.actingAs.capabilities ?? []), ...(data && (data.actingAs.isAppointed || data.actingAs.capacity === 'COORDINATOR') ? ['TEAM'] : [])];
  const screens = SCREENS[data?.actingAs.capacity ?? ''] ?? { tabs: ['overview'] as TabKey[], home: 'overview' as TabKey };
  const clientIsDirector = data?.parties.find((p) => p.id === data.actingAs.partyId)?.kind === 'SUSPENDED_DIRECTOR';
  const visibleTabs = TABS.filter(([key, , cap]) => screens.tabs.includes(key) && caps.includes(cap) && !(['position', 'notices', 'nclt', 'compliance', 'marketing', 'record'].includes(key) && data?.actingAs.capacity === 'COUNSEL' && !clientIsDirector)).sort((a, b) => screens.tabs.indexOf(a[0]) - screens.tabs.indexOf(b[0]));
  const tab: TabKey = visibleTabs.some(([k]) => k === requestedTab) ? (requestedTab as TabKey) : screens.home;
  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <ErrorBanner message={error} />
        {error && <p><Link href="/">Back to My cases</Link></p>}
        {data && (
          <>
            <div className="page-head">
              <div>
                <h1 className="co-name">{data.case.debtorName}</h1>
                <div className="co-meta">
                  <span className="mono">{data.case.debtorCin ?? 'CIN not recorded'}</span> · {data.case.internalRef} · {ROUTE_LABEL[data.case.route] ?? data.case.route} · {data.case.ownerOrg}
                  {data.case.processDay !== null && <> · Day {data.case.processDay} (from {onDate(data.case.commencementDate)})</>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'stretch', flexWrap: 'wrap' }}>
                {caps.includes('TEAM') && <Link className="btn primary" style={{ display: 'flex', alignItems: 'center' }} href={`/cases/${caseId}/operations${as ? `?as=${as}` : ''}`}>Operations of the CD</Link>}
                <CirpClock api={api} canEdit={caps.includes('CASE_EDIT') && data.case.status === 'ACTIVE'} />
              </div>
            </div>
            <div className="capacity-bar">
              <span>Acting as <b>{data.actingAs.label}</b>{data.actingAs.party ? <> for <b>{data.actingAs.party}</b></> : null}</span>
              {data.otherCapacities.length > 0 && (
                <span>Switch to: {data.otherCapacities.map((o) => <button key={o.assignmentId} className="linkbtn" onClick={() => go({ as: o.assignmentId })}>{o.label}</button>)}</span>
              )}
              {data.case.status !== 'ACTIVE' && <span className="chip CLOSED">Case {data.case.status.toLowerCase()} – read only</span>}
            </div>
            {screens.buttons ? (() => {
              const name = (k: TabKey) => screens.labels?.[k] ?? visibleTabs.find(([key]) => key === k)?.[1] ?? k;
              const main = visibleTabs.filter(([k]) => !screens.more?.includes(k));
              const more = visibleTabs.filter(([k]) => screens.more?.includes(k));
              const inMore = screens.more?.includes(tab);
              return (
                <div className="section-buttons" role="navigation" aria-label="Case sections">
                  {main.map(([key]) => (
                    <button key={key} className="section-btn" aria-current={tab === key ? 'page' : undefined} onClick={() => { setMenuOpen(false); go({ tab: key }); }}>
                      {key === 'home' ? '⌂ ' : ''}{name(key)}{key === 'documents' && roomPending > 0 && <span className="badge">{roomPending}</span>}
                    </button>
                  ))}
                  {more.length > 0 && (
                    <span className="section-menu">
                      <button className="section-btn" aria-current={inMore ? 'page' : undefined} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>{inMore ? name(tab) : 'More'} ▾</button>
                      {menuOpen && (
                        <>
                          <div className="section-menu-backdrop" onClick={() => setMenuOpen(false)} />
                          <div className="section-menu-list" role="menu">
                            {more.map(([key]) => <button key={key} role="menuitem" aria-current={tab === key ? 'page' : undefined} onClick={() => { setMenuOpen(false); go({ tab: key }); }}>{name(key)}</button>)}
                          </div>
                        </>
                      )}
                    </span>
                  )}
                </div>
              );
            })() : (
              <nav className="tabs" aria-label="Case sections">
                {visibleTabs.map(([key, label]) => (
                  <button key={key} aria-selected={tab === key} onClick={() => go({ tab: key })}>{screens.labels?.[key] ?? label}{key === 'documents' && roomPending > 0 && <span className="badge">{roomPending}</span>}</button>
                ))}
              </nav>
            )}
            {tab === 'home' && <StakeholderHome api={api} data={data} roomPending={roomPending} go={(t) => go({ tab: t })} tiles={visibleTabs.map(([k]) => k).filter((k) => k !== 'home' && !screens.more?.includes(k))} label={(k) => screens.labels?.[k as TabKey] ?? visibleTabs.find(([key]) => key === k)?.[1] ?? k} />}
            {tab === 'overview' && <OverviewTab api={api} data={data} onChanged={load} />}
            {tab === 'corporate' && <CorporateTab api={api} data={data} />}
            {tab === 'process' && <ProcessTab api={api} data={data} />}
            {tab === 'contacts' && <ContactsTab api={api} data={data} />}
            {tab === 'caselaw' && <CaseLawTab api={api} />}
            {tab === 'position' && <DirectorTab api={api} />}
            {tab === 'notices' && <NoticesTab api={api} caseId={caseId} as={as} />}
            {tab === 'nclt' && <NcltTab api={api} />}
            {tab === 'compliance' && <ComplianceTab api={api} />}
            {tab === 'marketing' && <MarketingTab api={api} />}
            {tab === 'record' && <RecordTab api={api} />}
            {tab === 'directors' && <DirectorsTeamTab api={api} data={data} />}
            {tab === 'directory' && <DirectoryTab api={api} />}
            {tab === 'plan' && <ResolutionPlanTab api={api} initialSub={params.get('sub')} />}
            {tab === 'law' && <RoleCaseLaw api={api} />}
            {tab === 'valuation' && <ValuationTab api={api} onAskHelp={() => go({ tab: 'plan', sub: 'help' })} />}
            {tab === 'coc' && <CocTab api={api} data={data} caseId={caseId} as={as} />}
            {tab === 'actions' && <ActionsTab api={api} data={data} />}
            {tab === 'costs' && <CostsTab api={api} data={data} />}
            {tab === 'calendar' && <CalendarTab api={api} data={data} />}
            {tab === 'documents' && <DocumentsTab api={api} data={data} />}
            {tab === 'people' && <PeopleTab api={api} data={data} />}
            {tab === 'team' && <TeamTab api={api} data={data} />}
            {tab === 'filings' && <FilingsTab api={api} data={data} />}
            {tab === 'ibbi' && <IbbiTab api={api} data={data} />}
            {tab === 'audit' && caps.includes('AUDIT_VIEW') && <AuditTab api={api} />}
          </>
        )}
      </main>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="note wrap">Loading…</p>}><CaseWorkspace /></Suspense>;
}
