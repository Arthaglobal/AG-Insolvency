'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CAPACITY_OPTIONS, CaseOverview, PARTY_BOUND, People } from '../../lib/types';
import { Chip, Drawer, ErrorBanner, Field, onDate, useToast } from '../ui';

/** Who is on the case, invitations, approvals and removal of access (SC-02). */
export function PeopleTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const caps = data.actingAs.capabilities;
  const active = data.case.status === 'ACTIVE';
  const appointed = ['IRP', 'RP', 'LIQUIDATOR'].includes(data.actingAs.capacity);
  const [people, setPeople] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ link: string; needsApproval: boolean; emailed?: string | null; emailError?: string | null; mailer?: string } | null>(null);
  const [f, setF] = useState({ email: '', fullName: '', capacity: 'FINANCIAL_CREDITOR', representedPartyId: '', authorityNote: '' });
  const [contacts, setContacts] = useState<{ id: string; folder: string; name: string; email: string | null; organisation: string | null; partyId: string | null }[]>([]);
  useEffect(() => { if (inviting) api.get<{ contacts: { id: string; folder: string; name: string; email: string | null; organisation: string | null; partyId: string | null }[] }>('/contacts').then((r) => setContacts(r.contacts.filter((c) => c.email))).catch(() => setContacts([])); }, [api, inviting]);

  const load = useCallback(() => { api.get<People>('/people').then(setPeople).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null);
    try { await fn(); toast(done); load(); } catch (e) { setError(errorMessage(e)); }
  };

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setFe({});
    try {
      const r = await api.post<{ link: string; needsApproval: boolean; emailed?: string | null; emailError?: string | null; mailer?: string }>('/invitations', { ...f, fullName: f.fullName || undefined, representedPartyId: PARTY_BOUND.includes(f.capacity) ? f.representedPartyId || null : null });
      setLink(r); setInviting(false); load();
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  const capacityChoices = CAPACITY_OPTIONS.filter(([k]) => k !== 'SUPPORT' && (appointed || !['IRP', 'RP', 'LIQUIDATOR'].includes(k)));

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 className="title">People on this case</h2>
        {caps.includes('ACCESS_PROPOSE') && active && <button className="btn primary" onClick={() => setInviting(true)}>Invite someone</button>}
      </div>
      {link && (
        <div className="banner info" role="status">
          <div>
            <b>Invitation created.</b> {link.emailed ? (link.mailer === 'file' ? 'On this PC the email was written to apps/api/.mail-outbox (not sent). ' : 'An email with the link has been sent. ') : `The email could not be sent (${link.emailError ?? 'unknown reason'}); send this link yourself. `}It works once, only for the email you entered, for 7 days.
            {link.needsApproval && ' After they accept, the appointed professional must approve their access.'}
            <div className="mono small" style={{ wordBreak: 'break-all', marginTop: 6 }}>{link.link}</div>
            <button className="btn" style={{ marginTop: 6 }} onClick={() => { void navigator.clipboard.writeText(link.link); toast('Link copied.'); }}>Copy link</button>
          </div>
        </div>
      )}
      {people === null ? <p className="note">Loading…</p> : (
        <>
          <div className="list">
            {people.assignments.map((a) => (
              <div key={a.id} className="list-row">
                <div>
                  <div><b>{a.name}</b>{a.isMe && ' (you)'} <span className="small">· {a.label}{a.party ? ` for ${a.party}` : ''}</span></div>
                  <div className="small">{[a.email, a.ibbiRegNo, a.authorityNote ? `authority: ${a.authorityNote}` : null, `from ${onDate(a.effectiveFrom)}`, a.effectiveTo ? `to ${onDate(a.effectiveTo)}` : null, a.endedReason ? `ended: ${a.endedReason}` : null].filter(Boolean).join(' · ')}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Chip state={a.state}>{a.state === 'PROPOSED' ? 'Waiting for approval' : undefined}</Chip>
                  {active && caps.includes('ACCESS_APPROVE') && a.state === 'PROPOSED' && <button className="btn good" onClick={() => void run(() => api.post(`/assignments/${a.id}/approve`), 'Access approved.')}>Approve</button>}
                  {active && caps.includes('ACCESS_APPROVE') && (a.state === 'ACTIVE' || a.state === 'PROPOSED') && (
                    <button className="linkbtn" onClick={() => { const reason = window.prompt(`End ${a.name}'s access as ${a.label}? Give the reason:`); if (reason) void run(() => api.post(`/assignments/${a.id}/revoke`, { reason }), 'Access ended.'); }}>End access</button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {people.invitations.length > 0 && (
            <>
              <h3 style={{ margin: '8px 0 0' }}>Open invitations</h3>
              <div className="list">
                {people.invitations.map((i) => (
                  <div key={i.id} className="list-row">
                    <span>{i.email} <span className="small">· {i.label}{i.party ? ` for ${i.party}` : ''} · expires {onDate(i.expiresAt)}{i.preApproved ? '' : ' · needs approval after acceptance'}</span></span>
                    {active && caps.includes('ACCESS_PROPOSE') && <button className="linkbtn" onClick={() => void run(() => api.post(`/invitations/${i.id}/cancel`), 'Invitation withdrawn.')}>Withdraw</button>}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {inviting && (
        <Drawer title="Invite someone to this case" onClose={() => setInviting(false)}>
          <form onSubmit={invite} className="form-grid">
            {contacts.length > 0 && <Field id="ic" label="From Contacts (fills the email and name)" wide><select id="ic" defaultValue="" onChange={(e) => { const c = contacts.find((x) => x.id === e.target.value); if (c) setF({ ...f, email: c.email ?? '', fullName: c.name, representedPartyId: c.partyId ?? f.representedPartyId }); }}><option value="">Choose a contact…</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.organisation ? ` — ${c.organisation}` : ''} ({c.email})</option>)}</select></Field>}
            <Field id="ie" label="Their email (they must sign in with this email)" error={fe.email}><input id="ie" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field id="in" label="Full name (needed if they have no login yet)" error={fe.fullName}><input id="in" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
            <Field id="ic" label="They will act as"><select id="ic" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })}>{capacityChoices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {PARTY_BOUND.includes(f.capacity) && (
              <Field id="ip" label="For which party"><select id="ip" value={f.representedPartyId} onChange={(e) => setF({ ...f, fullName: f.fullName || undefined, representedPartyId: e.target.value })}><option value="">Choose…</option>{data.parties.filter((p) => p.kind !== 'CORPORATE_DEBTOR' || f.capacity === 'COUNSEL').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            )}
            <Field id="ia" label="Their authority (board resolution, vakalatnama, engagement…)" error={fe.authorityNote}><input id="ia" value={f.authorityNote} onChange={(e) => setF({ ...f, authorityNote: e.target.value })} /></Field>
            <div className="note">Add the party first (Overview tab) if it is not in the list.</div>
            <div className="form-actions"><button className="btn primary">Create invitation</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
