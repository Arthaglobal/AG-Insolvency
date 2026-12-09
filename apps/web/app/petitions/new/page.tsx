'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ErrorBanner, Field, TopBar } from '../../../components/ui';
import { api, ApiError, errorMessage, post } from '../../../lib/api';
import { useMe } from '../../../lib/use-me';

const BENCHES = ['NCLT Ahmedabad', 'NCLT Allahabad', 'NCLT Amaravati', 'NCLT Bengaluru', 'NCLT Chandigarh', 'NCLT Chennai', 'NCLT Cuttack', 'NCLT Guwahati', 'NCLT Hyderabad', 'NCLT Indore', 'NCLT Jaipur', 'NCLT Kochi', 'NCLT Kolkata', 'NCLT Mumbai', 'NCLT New Delhi'];
const ROLES: { key: string; label: string; kinds?: string[]; sections?: string[] }[] = [
  { key: 'CORPORATE_DEBTOR', label: 'We are the corporate debtor' },
  { key: 'APPLICANT_FC', label: 'We are the financial creditor who filed it', sections: ['7'] },
  { key: 'APPLICANT_OC', label: 'We are the operational creditor who filed it', sections: ['9'] },
  { key: 'COUNSEL_DEBTOR', label: 'Counsel for the corporate debtor', kinds: ['LAW_FIRM'] },
  { key: 'COUNSEL_APPLICANT', label: 'Counsel for the applicant', kinds: ['LAW_FIRM'] },
  { key: 'OBSERVER_FC', label: 'A financial creditor following it' },
  { key: 'PROPOSED_IRP', label: 'Our professional is the proposed IRP', kinds: ['IP_PRACTICE'] },
];

/** Follow a petition before the NCLT: records it (or finds it, if someone already follows it) and opens your organisation's private matter. */
export default function FollowPetition() {
  const { me } = useMe();
  const router = useRouter();
  const [f, setF] = useState({ orgId: '', role: '', bench: 'NCLT Hyderabad', cpNumber: '', section: '7', applicantName: '', debtorName: '', debtorCin: '', filedOn: '', clientName: '' });
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => { if (me?.organisations.length && !f.orgId) setF((x) => ({ ...x, orgId: me.organisations[0].id })); }, [me, f.orgId]);
  const kind = me?.organisations.find((o) => o.id === f.orgId)?.kind ?? '';
  // A law firm picks the client from its client list (or types a new one).
  const [clients, setClients] = useState<string[]>([]);
  useEffect(() => { if (kind === 'LAW_FIRM') api<{ clients: { name: string; ended: boolean }[] }>('/firm/clients').then((r) => setClients(r.clients.filter((c) => !c.ended).map((c) => c.name))).catch(() => undefined); }, [kind]);
  const roles = useMemo(() => ROLES.filter((r) => (!r.kinds || r.kinds.includes(kind)) && (!r.sections || r.sections.includes(f.section))), [kind, f.section]);
  useEffect(() => { if (!roles.some((r) => r.key === f.role)) setF((x) => ({ ...x, role: roles[0]?.key ?? '' })); }, [roles, f.role]);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null); setFe({}); setBusy(true);
    try {
      const r = await post<{ matterId: string }>('/petitions', { orgId: f.orgId, role: f.role, bench: f.bench, cpNumber: f.cpNumber, section: f.section, applicantName: f.applicantName, debtorName: f.debtorName, debtorCin: f.debtorCin || null, filedOn: f.filedOn || null, clientName: f.clientName || null });
      router.push(`/petitions/${r.matterId}`);
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); } finally { setBusy(false); }
  };

  return (
    <>
      <TopBar me={me} />
      <main className="wrap" style={{ maxWidth: 860 }}>
        <div className="page-head"><div><div className="note"><Link href="/">Home</Link> › Follow a petition</div><h1 className="co-name">Follow a petition</h1><div className="co-meta">A petition before the NCLT that is not yet admitted. Your notes, checklist and facts are seen only by your organisation; hearings and orders you record are shared with everyone who follows the same petition.</div></div></div>
        <ErrorBanner message={error} />
        {me && me.organisations.length === 0 && <div className="banner error">You need to belong to an organisation to follow a petition.</div>}
        <form className="form-grid" onSubmit={submit}>
          {me && me.organisations.length > 1 && <Field id="org" label="For" wide><select id="org" value={f.orgId} onChange={set('orgId')}>{me.organisations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
          <Field id="bench" label="Bench" error={fe.bench}><input id="bench" list="benches" value={f.bench} onChange={set('bench')} /><datalist id="benches">{BENCHES.map((b) => <option key={b} value={b} />)}</datalist></Field>
          <Field id="cp" label="Petition number (as on the cause list)" error={fe.cpNumber}><input id="cp" value={f.cpNumber} onChange={set('cpNumber')} placeholder="CP (IB) No. 321/7/HDB/2026" /></Field>
          <Field id="sec" label="Filed under" error={fe.section}><select id="sec" value={f.section} onChange={set('section')}><option value="7">Section 7 — financial creditor</option><option value="9">Section 9 — operational creditor</option><option value="10">Section 10 — corporate applicant</option><option value="95">Section 95 — personal guarantor</option></select></Field>
          <Field id="role" label="You are" error={fe.role}><select id="role" value={f.role} onChange={set('role')}>{roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
          <Field id="app" label="Applicant" error={fe.applicantName}><input id="app" value={f.applicantName} onChange={set('applicantName')} /></Field>
          <Field id="cd" label="Corporate debtor" error={fe.debtorName}><input id="cd" value={f.debtorName} onChange={set('debtorName')} /></Field>
          <Field id="cin" label="CIN (if known)" error={fe.debtorCin}><input id="cin" value={f.debtorCin} onChange={set('debtorCin')} /></Field>
          <Field id="filed" label="Filed on (if known)" error={fe.filedOn}><input id="filed" type="date" value={f.filedOn} onChange={set('filedOn')} /></Field>
          {(f.role.startsWith('COUNSEL') || f.role === 'OBSERVER_FC') && <Field id="client" label={f.role.startsWith('COUNSEL') ? 'Client' : 'Whose exposure (if not yours)'} error={fe.clientName} wide><input id="client" list="clients" value={f.clientName} onChange={set('clientName')} /><datalist id="clients">{clients.map((c) => <option key={c} value={c} />)}</datalist></Field>}
          <div className="form-actions"><button className="btn primary" type="submit" disabled={busy || !f.orgId || !f.role}>{busy ? 'Saving…' : 'Follow this petition'}</button></div>
        </form>
      </main>
    </>
  );
}
