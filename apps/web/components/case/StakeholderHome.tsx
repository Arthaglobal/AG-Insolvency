'use client';

import { useEffect, useState } from 'react';
import { CaseApi } from '../../lib/case-api';
import { CalendarItem, CaseOverview } from '../../lib/types';
import { onDate } from '../ui';

/** One line per section, by the capacity the person acts in. */
const LINES: Record<string, Record<string, string>> = {
  SUSPENDED_DIRECTOR: {
    record: 'Your tenure, hand-over register with the RP\'s acknowledgements, your written answers, and the look-back windows against your tenure.',
    marketing: 'The sale process as dates: Form G and re-issues, EOIs, applicant lists, plan dates, the CoC vote. No values or plan contents.',
    compliance: 'Each statutory step with due date, date done and evidence; deviations in plain words; your views for the minutes.',
    nclt: 'The CP and every IA: who filed it, against whom, next date, orders and appeal dates; alerts when one names you.',
    notices: 'Every CoC notice, agenda, paper and minutes sent to you, and documents shared with you: what arrived when, what is unread; acknowledge receipt.',
    law: 'Orders on avoidance transactions, fraudulent trading, cooperation with the RP, s.29A and MSME bids.',
    position: 'Your rights, risks and defence; transactions the RP has raised with you; your private notes.',
    coc: 'Notices, agenda and minutes of the meetings you attend.',
    calendar: 'NCLT hearings and other dates in the process.',
    process: 'Where the process stands: claims, resolution plans, timelines.',
    documents: "Case papers, and the directors' room to share with other directors and advocates.",
    directory: 'RP and office, directors, creditors and advocates; your own details.',
  },
  FINANCIAL_CREDITOR: {
    law: 'Orders on admission, CoC powers, plans, distribution and withdrawal.',
    coc: 'Meetings, agenda with points to weigh before you vote, e-voting and minutes.',
    calendar: 'CoC meetings, NCLT hearings and deadlines.',
    process: 'Claims, the resolution track (EOI, RFRP, approved plan and distribution) and timelines.',
    costs: 'CIRP costs incurred and to be approved.',
    documents: 'Papers shared with creditors and with your organisation.',
    directory: 'RP and office, other creditors, directors; your own details.',
  },
  OPERATIONAL_CREDITOR: {
    law: 'Orders on demand notices, disputes, plans and the waterfall.',
    coc: 'Meetings you may attend (dues of 10% or more) and their minutes.',
    calendar: 'CoC meetings, NCLT hearings and claim deadlines.',
    process: 'Claims, the resolution track (approved plan, distribution and waterfall) and timelines.',
    costs: 'CIRP costs.',
    documents: 'Papers shared with creditors and with your organisation.',
    directory: 'RP and office, creditors, directors; your own details.',
  },
  COUNSEL: {
    record: "Client's tenure, hand-over, written answers to the RP and look-back windows.",
    marketing: 'Form G rounds, EOIs, applicant lists, plan dates and the CoC vote (no confidential content).',
    compliance: 'Statutory steps, due and done, with deviations; views lodged for the CoC minutes.',
    nclt: 'IA register with next dates, orders and s.61 appeal dates; alerts when an IA names your client.',
    notices: 'Notices, papers and minutes received on the case, with your own read and acknowledgement marks.',
    law: 'Orders by section: admission, moratorium, limitation, appeals, plans.',
    position: "Your client's position as a suspended director: transactions raised, the guide and defence notes.",
    calendar: 'Hearings before the NCLT and other dates.',
    documents: "Filings and papers for your client; for a director's advocate, the directors' room.",
    directory: 'RP and office, directors, creditors; your own details.',
  },
  RESOLUTION_APPLICANT: {
    law: 'Orders on s.29A eligibility, plan requirements, approval and clean slate.',
    corporate: 'The company, its background and the Information Memorandum.',
    process: 'The CIRP clock and key dates: EOI, RFRP, last date for plans.',
    documents: 'Data room: previous years’ financial statements, CIRP costs, lists of financial and operational creditors and workmen, RFRP.',
    plan: 'Model plan; draft and revise your plan; application fee, deposits and performance guarantee.',
    valuation: 'Your independent valuation of the company: reports and working papers.',
    directory: "The RP and the RP's office.",
  },

};

interface Tile { key: string; title: string; line: string; count?: number | null; alert?: boolean }

/** A short landing page for a stakeholder: a status line and one tile per section. */
export function StakeholderHome({ api, data, go, roomPending, tiles, label }: { api: CaseApi; data: CaseOverview; go: (tab: string) => void; roomPending: number; tiles: string[]; label: (k: string) => string }) {
  const cap = data.actingAs.capacity;
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [concerns, setConcerns] = useState<number | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const [alerts, setAlerts] = useState<number | null>(null);
  useEffect(() => {
    api.get<CalendarItem[]>('/calendar').then(setItems).catch(() => setItems([]));
    if (tiles.includes('notices')) api.get<{ unread: number }>('/director/notices').then((d) => setUnread(d.unread)).catch(() => setUnread(null));
    if (tiles.includes('nclt')) api.get<{ alerts: { acknowledgedAt: string | null }[] }>('/director/nclt').then((d) => setAlerts(d.alerts.filter((a) => !a.acknowledgedAt).length)).catch(() => setAlerts(null));
    if (tiles.includes('position')) api.get<{ transactions: unknown[] }>('/director').then((d) => setConcerns(d.transactions.length)).catch(() => setConcerns(null));
  }, [api, tiles]);
  const upcoming = (items ?? []).filter((i) => new Date(i.startsAt).getTime() >= Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const nextAny = upcoming[0];
  const nextCoc = upcoming.find((i) => i.type === 'COC_MEETING');
  const lines = LINES[cap] ?? {};

  const list: Tile[] = tiles.map((key) => {
    const t: Tile = { key, title: label(key), line: lines[key] ?? '' };
    if (key === 'notices' && unread) { t.count = unread; t.alert = true; t.line = `${unread} not yet opened. ${t.line}`; }
    if (key === 'nclt' && alerts) { t.count = alerts; t.alert = true; }
    if (key === 'position' && concerns) { t.count = concerns; t.alert = true; }
    if (key === 'calendar' && nextAny) t.line = `Next: ${nextAny.title} on ${onDate(nextAny.startsAt)}`;
    if (key === 'coc' && nextCoc) t.line = `Next meeting: ${nextCoc.title} on ${onDate(nextCoc.startsAt)}. ${t.line}`;
    if (key === 'documents' && roomPending > 0) { t.count = roomPending; t.alert = true; t.line = `${roomPending} shared with you for review in the directors' room.`; }
    return t;
  });
  return (
    <section className="view dir-home">
      <p className="dir-status">
        {data.actingAs.label}{data.actingAs.party ? ` for ${data.actingAs.party}` : ''} · {data.case.status === 'ACTIVE' ? 'CIRP in progress' : `Case ${data.case.status.toLowerCase()}`}
        {data.case.processDay !== null ? ` · day ${data.case.processDay}` : ''}
      </p>
      <div className="tile-grid">
        {list.map((t) => (
          <button key={t.key} className={`tile${t.alert ? ' alert' : ''}`} onClick={() => go(t.key)}>
            <span className="tile-title">{t.title}{t.count ? <span className="badge">{t.count}</span> : null}</span>
            <span className="tile-line">{t.line}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
