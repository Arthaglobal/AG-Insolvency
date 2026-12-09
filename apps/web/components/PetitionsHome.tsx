'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { ErrorBanner, onDate } from './ui';

export interface MatterCard {
  id: string; role: string; roleLabel: string; side: 'APPLICANT' | 'RESPONDENT' | 'OBSERVER'; clientName: string | null; org: string | null;
  petition: { id: string; bench: string; cpNumber: string; section: string; applicantName: string; debtorName: string; status: string; admittedOn: string | null; caseId: string | null };
  nextHearing: string | null; lastOrder: { on: string; title: string } | null; openTasks: number; dueSoon: { title: string; dueOn: string }[]; flags: { label: string; state: string }[];
}
interface Mine { canFollow: boolean; orgs: { id: string; name: string; kind: string }[]; matters: MatterCard[] }

export const PETITION_STATUS: Record<string, string> = { FILED: 'Filed', NOTICE_ISSUED: 'Notice issued', RESERVED: 'Orders reserved', ADMITTED: 'Admitted', DISMISSED: 'Dismissed', WITHDRAWN: 'Withdrawn', SETTLED: 'Settled' };
const STATUS_CHIP: Record<string, string> = { FILED: 'PROPOSED', NOTICE_ISSUED: 'PROPOSED', RESERVED: 'late', ADMITTED: 'APPROVED', DISMISSED: 'SUPERSEDED', WITHDRAWN: 'SUPERSEDED', SETTLED: 'SUPERSEDED' };

/** The heading a subscriber sees for its matters, by role. */
const GROUPS: { roles: string[]; title: string; empty?: string }[] = [
  { roles: ['CORPORATE_DEBTOR'], title: 'Petitions against your company' },
  { roles: ['COUNSEL_APPLICANT', 'COUNSEL_DEBTOR'], title: 'Your briefs' },
  { roles: ['APPLICANT_FC', 'APPLICANT_OC'], title: 'Your petitions' },
  { roles: ['PROPOSED_IRP'], title: 'Petitions where you are the proposed IRP' },
  { roles: ['OBSERVER_FC'], title: 'Petitions you follow' },
];

/**
 * Pre-admission part of the home page: a cause list of the next hearings across everything the
 * person's organisations follow, then the matters grouped by the subscriber's role.
 */
export function PetitionsHome({ first }: { first: boolean }) {
  const [d, setD] = useState<Mine | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Mine>('/petitions').then(setD).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <section className="view"><ErrorBanner message={error} /></section>;
  if (!d) return first ? <section className="view"><p className="note">Loading petitions…</p></section> : null;
  if (!d.matters.length && !first) return null;
  const hearings = d.matters.filter((m) => m.nextHearing).sort((a, b) => a.nextHearing!.localeCompare(b.nextHearing!));
  const counsel = d.matters.some((m) => m.role.startsWith('COUNSEL'));
  return (
    <>
      {hearings.length > 0 && (
        <section className="view">
          <div className="view-head"><h2 className="title">{counsel ? 'Cause list' : 'Next hearings'}</h2>{d.canFollow && <Link className="btn" href="/petitions/new">Follow a petition</Link>}</div>
          <table className="grid"><thead><tr><th>Date</th><th>Bench</th><th>Petition</th><th>Parties</th><th>{counsel ? 'For' : 'You are'}</th></tr></thead>
            <tbody>{hearings.map((m) => (
              <tr key={m.id}><td>{onDate(m.nextHearing!)}</td><td>{m.petition.bench}</td><td><Link href={`/petitions/${m.id}`}>{m.petition.cpNumber}</Link></td><td>{m.petition.applicantName} v. {m.petition.debtorName}</td><td>{m.role.startsWith('COUNSEL') ? (m.clientName ?? m.roleLabel) : m.roleLabel}</td></tr>
            ))}</tbody></table>
        </section>
      )}
      {GROUPS.map((g) => {
        const list = d.matters.filter((m) => g.roles.includes(m.role));
        if (!list.length) return null;
        return (
          <section key={g.title} className="view">
            <div className="view-head"><h2 className="title">{g.title}</h2>{!hearings.length && d.canFollow && <Link className="btn" href="/petitions/new">Follow a petition</Link>}</div>
            <div className="cards">{list.map((m) => (
              <Link key={m.id} href={`/petitions/${m.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`chip ${STATUS_CHIP[m.petition.status] ?? 'info'}`}>{PETITION_STATUS[m.petition.status] ?? m.petition.status}</span>
                  <span className="chip info">s. {m.petition.section}</span>
                  {m.flags.map((f) => <span key={f.label} className={`chip ${f.state === 'BAR' ? 'late' : 'PROPOSED'}`}>{f.label}</span>)}
                </div>
                <h4 style={{ margin: '4px 0 0' }}>{m.petition.applicantName} v. {m.petition.debtorName}</h4>
                <div className="small mono">{m.petition.cpNumber} · {m.petition.bench}</div>
                <div className="small">{m.roleLabel}{m.clientName ? ` (for ${m.clientName})` : ''}{m.org ? ` · ${m.org}` : ''}</div>
                <div className="small">{m.nextHearing ? <>Next hearing: <b>{onDate(m.nextHearing)}</b></> : 'No hearing date recorded'}{m.lastOrder ? ` · last order ${onDate(m.lastOrder.on)}` : ''}</div>
                {m.dueSoon.length > 0 && <div className="small">Due soon: {m.dueSoon.map((x) => `${x.title} (${onDate(x.dueOn)})`).join('; ')}</div>}
              </Link>
            ))}</div>
          </section>
        );
      })}
      {!d.matters.length && first && (
        <section className="view">
          <div className="empty">{d.canFollow ? <>You are not following any petition yet. <Link href="/petitions/new">Follow a petition</Link> filed before the NCLT, whether by or against your organisation.</> : 'You are not part of an organisation yet.'}</div>
        </section>
      )}
    </>
  );
}
