'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview, IbbiView } from '../../lib/types';
import { ErrorBanner, onDate, useToast, when } from '../ui';

/** IBBI's public page for the corporate debtor, and attaching its PDFs to the case as IBBI copies. */
export function IbbiTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const canFetch = data.actingAs.capabilities.includes('IBBI_FETCH') && data.case.status === 'ACTIVE';
  const [view, setView] = useState<IbbiView | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<{ key: string; label: string; fetchedAt: string; cached: boolean; documents: { text: string; url: string; dated: string | null; context: string | null }[]; warnings: string[] } | null>(null);

  const browse = async (key: string) => {
    setBusy(`sec:${key}`); setError(null);
    try { setSection(await api.post(`/ibbi/sections/${key}`)); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };

  const load = useCallback(() => { api.get<IbbiView | null>('/ibbi').then(setView).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);

  const refresh = async () => {
    setBusy('refresh'); setError(null);
    try { setView(await api.post<IbbiView>('/ibbi/refresh')); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  const attach = async (url: string, title: string, section?: string) => {
    setBusy(url); setError(null);
    try {
      const r = await api.post<{ alreadyAttached?: boolean }>('/ibbi/attach', { url, title, section });
      toast(r.alreadyAttached ? 'Already attached to the case.' : 'Attached to the case as an IBBI copy (see Documents).');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 className="title">IBBI</h2>
        {canFetch && <button className="btn" onClick={() => void refresh()} disabled={busy !== null || !data.case.debtorCin}>{busy === 'refresh' ? 'Reading IBBI…' : 'Read IBBI page again'}</button>}
      </div>
      {!data.case.debtorCin && <div className="empty">Add the corporate debtor&apos;s CIN on the Overview tab to use IBBI.</div>}
      {view === undefined ? <p className="note">Loading…</p> : view === null ? (
        data.case.debtorCin && <div className="empty">IBBI has not been read for this case yet.{canFetch ? ' Use "Read IBBI page again".' : ''}</div>
      ) : (
        <div className="card">
          <div className="disclaimer">{view.disclaimer}</div>
          <dl className="kv">
            <dt>Page</dt><dd><a href={view.url} target="_blank" rel="noopener noreferrer">{view.url}</a></dd>
            <dt>Read</dt><dd>{when(view.fetchedAt)}</dd>
            <dt>Company on IBBI</dt><dd>{view.result.debtorName ?? '—'} <span className="mono small">{view.result.cin ?? ''}</span></dd>
            <dt>Sections</dt><dd>{view.sections.length ? view.sections.map((s) => <span key={s.key} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginRight: 12 }}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>{canFetch && <button className="linkbtn" disabled={busy !== null} onClick={() => void browse(s.key)}>{busy === `sec:${s.key}` ? 'reading…' : 'browse'}</button>}</span>) : '—'}</dd>
          </dl>
          {view.result.warnings.map((w) => <div key={w} className="small" style={{ color: 'var(--warn)' }}>• {w}</div>)}
          {section && (
            <div className="card" style={{ marginTop: 12 }}>
              <div className="view-head"><h4>{section.label} on IBBI</h4><span className="small">read {when(section.fetchedAt)}{section.cached ? ' (kept from a few minutes ago)' : ''}</span></div>
              {section.warnings.map((w) => <div key={w} className="small" style={{ color: 'var(--warn)' }}>• {w}</div>)}
              {section.documents.length > 0 && (
                <div className="list">{section.documents.map((d) => (
                  <div key={d.url} className="list-row" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>{d.context ?? d.text}</span>{d.dated && <span className="small">{onDate(d.dated)}</span>}
                    <a className="small" href={d.url} target="_blank" rel="noopener noreferrer">open on IBBI</a>
                    {canFetch && <button className="btn" disabled={busy !== null} onClick={() => void attach(d.url, `${d.context ?? d.text}${d.dated ? ` (${onDate(d.dated)})` : ''} (IBBI)`, section.key)}>{busy === d.url ? 'Attaching…' : 'Attach to case'}</button>}
                  </div>
                ))}</div>
              )}
            </div>
          )}

          <h3>Claims lists</h3>
          {view.result.claims.length === 0 ? <div className="small">None listed on IBBI.</div> : (
            <div className="list">
              {view.result.claims.map((c) => (
                <div key={c.version} className="list-row">
                  <span>Version {c.version} · as on {onDate(c.asOn)} · {c.professional}</span>
                  {c.viewUrl && canFetch && <button className="btn" disabled={busy !== null} onClick={() => void attach(c.viewUrl!, `Claims list v${c.version} as on ${c.asOn} (IBBI)`, 'CLAIMS')}>{busy === c.viewUrl ? 'Attaching…' : 'Attach to case'}</button>}
                </div>
              ))}
            </div>
          )}

          <h3>Other documents on the page</h3>
          {view.result.documents.length === 0 ? <div className="small">No PDF links found on the page. Open the sections above on IBBI to find the public announcement and other notices.</div> : (
            <div className="list">
              {view.result.documents.filter((d) => !view.result.claims.some((c) => c.viewUrl === d.url)).map((d) => (
                <div key={d.url} className="list-row">
                  <a href={d.url} target="_blank" rel="noopener noreferrer">{d.text}</a>
                  {canFetch && <button className="btn" disabled={busy !== null} onClick={() => void attach(d.url, d.text)}>{busy === d.url ? 'Attaching…' : 'Attach to case'}</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
