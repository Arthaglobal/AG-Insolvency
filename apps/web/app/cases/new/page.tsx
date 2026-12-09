'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ErrorBanner, Field, onDate, TopBar } from '../../../components/ui';
import { api, ApiError, errorMessage, post } from '../../../lib/api';
import { IbbiView, ROUTE_LABEL } from '../../../lib/types';
import { useMe } from '../../../lib/use-me';

/**
 * SC-02 case setup. Step 1: enter the CIN and read IBBI's CIRP Corner page for it (debtor name,
 * professional, claims list versions). Step 2: confirm the details and open the case.
 */
export default function NewCasePage() {
  const router = useRouter();
  const { me } = useMe();
  const adminOrgs = me?.organisations.filter((o) => o.isAdmin && o.kind === 'IP_PRACTICE') ?? [];
  const [cin, setCin] = useState('');
  const [lookup, setLookup] = useState<IbbiView | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ ownerOrgId: '', debtorName: '', internalRef: '', route: 'CIRP', commencementDate: '', provenance: '', myCapacity: 'RP', authorityNote: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    if (adminOrgs.length && !f.ownerOrgId) setF((x) => ({ ...x, ownerOrgId: adminOrgs[0].id }));
  }, [adminOrgs, f.ownerOrgId]);

  // Opened from an admitted petition (pre-admission matter): the details come with the link.
  const [fromMatter, setFromMatter] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get('fromMatter')) return;
    setFromMatter(q.get('fromMatter'));
    if (q.get('cin')) setCin(q.get('cin')!);
    setF((x) => ({ ...x, debtorName: q.get('debtorName') ?? x.debtorName, commencementDate: q.get('commencementDate') ?? x.commencementDate, provenance: q.get('provenance') ?? x.provenance, myCapacity: 'IRP', authorityNote: q.get('authorityNote') ?? x.authorityNote }));
  }, []);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLooking(true);
    try {
      const r = await api<IbbiView>(`/ibbi/cirp-corner?cin=${encodeURIComponent(cin.trim())}`);
      setLookup(r);
      if (r.result.debtorName) setF((x) => ({ ...x, debtorName: x.debtorName || r.result.debtorName!, provenance: x.provenance || `IBBI CIRP Corner page, read ${onDate(r.fetchedAt)}` }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLooking(false);
    }
  };

  const open = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setBusy(true);
    try {
      const r = await post<{ caseId: string; assignmentId: string }>('/cases', {
        ...f,
        debtorCin: cin.trim() || null,
        commencementDate: f.commencementDate || null,
        provenance: f.provenance || null,
        ibbiLookupId: lookup?.lookupId ?? null,
      });
      if (fromMatter) await post(`/petitions/matters/${fromMatter}/link-case`, { caseId: r.caseId }).catch(() => undefined);
      router.push(`/cases/${r.caseId}?as=${r.assignmentId}`);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors());
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TopBar me={me} />
      <main className="wrap" style={{ maxWidth: 860 }}>
        <div className="page-head"><div><h1 className="co-name">Open a case</h1><div className="co-meta">Start with the corporate debtor&apos;s CIN. AG Insolvency reads IBBI&apos;s public page for it.</div></div></div>
        <ErrorBanner message={error} />
        {me && adminOrgs.length === 0 && <div className="banner error">Only your organisation&apos;s administrators can open a case.</div>}

        <section className="view">
          <h2 className="title">1. Look up the company on IBBI</h2>
          <form onSubmit={find} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <Field id="cin" label="CIN of the corporate debtor"><input id="cin" className="mono" value={cin} onChange={(e) => setCin(e.target.value.toUpperCase())} placeholder="U17111TG2010PTC012345" maxLength={21} style={{ minWidth: 260 }} /></Field>
            <button className="btn" disabled={looking || cin.trim().length !== 21}>{looking ? 'Reading IBBI…' : 'Look up on IBBI'}</button>
            <button type="button" className="linkbtn" onClick={() => setLookup(null)}>Skip – enter details by hand</button>
          </form>
          {lookup && (
            <div className="card">
              <div className="disclaimer">{lookup.disclaimer}</div>
              <dl className="kv">
                <dt>Read from</dt><dd><a href={lookup.url} target="_blank" rel="noopener noreferrer">{lookup.url}</a> · {onDate(lookup.fetchedAt)}{lookup.cached ? ' (recent copy)' : ''}</dd>
                <dt>Company</dt><dd>{lookup.result.debtorName ?? '—'} <span className="mono small">{lookup.result.cin ?? ''}</span></dd>
                <dt>Professional</dt><dd>{lookup.result.claims[0]?.professional ?? '—'}</dd>
                <dt>Claims list</dt><dd>{lookup.result.claims.length ? lookup.result.claims.map((c) => `Version ${c.version} (as on ${onDate(c.asOn)})`).join(', ') : 'None listed'}</dd>
                <dt>On IBBI</dt><dd>{lookup.sections.length ? lookup.sections.map((s) => <a key={s.key} href={s.url} target="_blank" rel="noopener noreferrer" style={{ marginRight: 10 }}>{s.label}</a>) : '—'}</dd>
              </dl>
              {lookup.result.warnings.map((w) => <div key={w} className="small" style={{ color: 'var(--warn)' }}>• {w}</div>)}
              <div className="small">After the case is opened, attach the public announcement, claims lists and other IBBI documents from the case&apos;s IBBI tab.</div>
            </div>
          )}
        </section>

        <section className="view">
          <h2 className="title">2. Confirm and open</h2>
          <form onSubmit={open} className="grid2">
            <Field id="org" label="Organisation" error={fieldErrors.ownerOrgId}>
              <select id="org" value={f.ownerOrgId} onChange={set('ownerOrgId')}>{adminOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            </Field>
            <Field id="ref" label="Your internal reference" error={fieldErrors.internalRef}><input id="ref" value={f.internalRef} onChange={set('internalRef')} placeholder="VRC/CIRP/2026/07" /></Field>
            <Field id="name" label="Corporate debtor's name" error={fieldErrors.debtorName} wide><input id="name" value={f.debtorName} onChange={set('debtorName')} /></Field>
            <Field id="route" label="Process" error={fieldErrors.route}>
              <select id="route" value={f.route} onChange={set('route')}>{Object.entries(ROUTE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </Field>
            <Field id="icd" label="Commencement date (from the order)" error={fieldErrors.commencementDate}><input id="icd" type="date" value={f.commencementDate} onChange={set('commencementDate')} /></Field>
            <Field id="cap" label="You will act as" error={fieldErrors.myCapacity}>
              <select id="cap" value={f.myCapacity} onChange={set('myCapacity')}>
                <option value="IRP">Interim Resolution Professional</option><option value="RP">Resolution Professional</option>
                <option value="LIQUIDATOR">Liquidator</option><option value="COORDINATOR">Case coordinator</option>
              </select>
            </Field>
            <Field id="auth" label="Your authority (e.g. NCLT order dated …)" error={fieldErrors.authorityNote}><input id="auth" value={f.authorityNote} onChange={set('authorityNote')} /></Field>
            <Field id="prov" label="Where these details come from" error={fieldErrors.provenance} wide><input id="prov" value={f.provenance} onChange={set('provenance')} /></Field>
            <div className="form-actions" style={{ gridColumn: '1 / -1' }}>
              <button className="btn primary" disabled={busy || !adminOrgs.length}>{busy ? 'Opening…' : 'Open the case'}</button>
            </div>
          </form>
        </section>
      </main>
    </>
  );
}
