'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Chip, ErrorBanner, Field, onDate, TopBar, useToast, when } from '../../components/ui';
import { api, errorMessage, post } from '../../lib/api';
import { useMe } from '../../lib/use-me';

interface ForumStatus { forum: string; label: string; indexed: number; oldest: string | null; newest: string | null; nextPage: number; complete: boolean; lastRunAt: string | null; lastRunPages: number; lastRunNew: number; lastError: string | null }
interface Status { forums: ForumStatus[]; background: { forum: string; batches: number; added: number; startedAt: string; stopping: boolean }[]; fetchOn: boolean; intervalSeconds: number; pagesPerRunMax: number; note: string }
interface Row { id: string; forum: string; forumLabel: string; orderDate: string; subject: string; parties: string | null; caseNo: string | null; remarks: string | null; sections: string[]; pdfUrl: string | null; pdfSizeKb: number | null; stored: boolean; hasText: boolean; needsOcr: boolean; issues: { key: string; label: string }[]; issuesVerified: boolean; headnote: string | null; tags: string[]; starred: boolean; snippet: string | null; keySections?: { section: string; title: string | null }[] }
interface Result { total: number; page: number; pageSize: number; fullText: boolean; rows: Row[] }
interface IssueDef { key: string; label: string; stage: string; sections: string[] }
interface LibForum { forum: string; label: string; withPdf: number; kept: number; textRead: number; needsOcr: number; failed: number; verified: number; gb: number }
interface Library { forums: LibForum[]; running: { forums: string[]; startedAt: string; kept: number; read: number; failed: number; gb: number; current: string | null; lastError: string | null; stopping: boolean } | null; lastRun: { finishedAt: string; kept: number; failed: number; gb: number; reason: string } | null; freeGb: number | null; minFreeGb: number; textReader: boolean; defaultOrder: string[]; note: string }

/** Search snippets mark matches with [[ ]]; shown highlighted. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/\[\[|\]\]/);
  return <div className="note" style={{ marginTop: 4, fontStyle: 'italic' }}>…{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}…</div>;
}

/**
 * The practice's case-law library: IBBI's published orders since 2016, indexed a few pages at a
 * time, searched here; PDFs opened on demand; the practice's own headnotes and tags.
 */
export default function CaseLawPage() {
  const { me } = useMe();
  const toast = useToast();
  const practice = me?.organisations.some((o) => o.kind === 'IP_PRACTICE') ?? false;
  const admin = practice && (me?.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') ?? false);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ q: '', forum: '', from: '', to: '', remarks: '', section: '', starred: false, issue: '', inText: false, verified: false, mentions: false });
  const [issues, setIssues] = useState<IssueDef[]>([]);
  const [lib, setLib] = useState<Library | null>(null);
  const [tagging, setTagging] = useState<{ id: string; keys: string[] } | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [noting, setNoting] = useState<{ id: string; headnote: string; tags: string } | null>(null);
  const [showIndex, setShowIndex] = useState(false);
  const [pages, setPages] = useState(5);

  const loadStatus = useCallback(() => { api<Status>('/caselaw/status').then(setStatus).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(loadStatus, [loadStatus]);
  useEffect(() => { const p = new URLSearchParams(window.location.search); const i = p.get('issue'); if (i) setF((x) => ({ ...x, issue: i })); }, []);
  const loadLib = useCallback(() => { api<Library>('/caselaw/library').then(setLib).catch(() => undefined); }, []);
  const [secList, setSecList] = useState<{ section: string; title: string }[]>([]);
  useEffect(() => { loadLib(); api<{ issues: IssueDef[] }>('/caselaw/issues').then((r) => setIssues(r.issues)).catch(() => undefined); api<{ sections: { section: string; title: string }[] }>('/caselaw/sections').then((r) => setSecList(r.sections)).catch(() => undefined); }, [loadLib]);
  useEffect(() => { if (!lib?.running) return; const t = setInterval(loadLib, 15_000); return () => clearInterval(t); }, [lib?.running, loadLib]);
  useEffect(() => { if (!status?.background.length) return; const t = setInterval(loadStatus, 20_000); return () => clearInterval(t); }, [status?.background.length, loadStatus]);
  const search = useCallback(async (p = 1) => {
    setError(null);
    const qs = new URLSearchParams({ ...(f.q ? { q: f.q } : {}), ...(f.forum ? { forum: f.forum } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}), ...(f.remarks ? { remarks: f.remarks } : {}), ...(f.section ? { section: f.section } : {}), ...(f.starred ? { starred: '1' } : {}), ...(f.issue ? { issue: f.issue } : {}), ...(f.inText ? { inText: '1' } : {}), ...(f.verified ? { verified: '1' } : {}), ...(f.mentions ? { mentions: '1' } : {}), page: String(p) });
    try { setRes(await api<Result>(`/caselaw?${qs}`)); setPage(p); } catch (e) { setError(errorMessage(e)); }
  }, [f]);
  useEffect(() => { void search(1); }, [search]);

  const runIndex = async (forum: string) => {
    setBusy(forum); setError(null);
    try { const r = await post<{ pagesRead: number; added: number; complete: boolean; lastError: string | null }>('/caselaw/import', { forum, pages }); toast(`${forum}: read ${r.pagesRead} page(s), ${r.added} new order(s)${r.complete ? '; list complete' : ''}${r.lastError ? `; stopped: ${r.lastError}` : ''}.`); loadStatus(); void search(page); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  const saveNote = async (e: FormEvent) => {
    e.preventDefault(); if (!noting) return;
    try { await post(`/caselaw/${noting.id}/note`, { headnote: noting.headnote || null, tags: noting.tags.split(',').map((t) => t.trim()).filter(Boolean) }); toast('Saved.'); setNoting(null); void search(page); } catch (err) { setError(errorMessage(err)); }
  };
  const saveIssues = async (verified: boolean) => {
    if (!tagging) return;
    try { await post(`/caselaw/${tagging.id}/issues`, { issues: tagging.keys, verified }); toast(verified ? 'Points of law confirmed.' : 'Saved as unverified.'); setTagging(null); void search(page); } catch (e) { setError(errorMessage(e)); }
  };
  const libStart = async () => { try { await post('/caselaw/library/start', {}); toast('Filling the library in the background: Supreme Court, NCLAT, High Courts, then NCLT.'); loadLib(); } catch (e) { setError(errorMessage(e)); } };
  const libStop = async () => { try { await post('/caselaw/library/stop', {}); toast('Will stop after the current file.'); loadLib(); } catch (e) { setError(errorMessage(e)); } };
  const star = async (r: Row) => { try { await post(`/caselaw/${r.id}/note`, { starred: !r.starred }); void search(page); } catch (e) { setError(errorMessage(e)); } };

  const totalIndexed = status?.forums.reduce((n, x) => n + x.indexed, 0) ?? 0;
  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head">
          <div><div className="note"><Link href="/">Home</Link> › Case law</div><h1 className="co-name">Case law</h1><div className="co-meta">Orders under the Code published by IBBI — Supreme Court, High Courts, NCLAT, NCLT and others — {totalIndexed.toLocaleString('en-IN')} indexed so far.</div></div>
          <div style={{ display: 'flex', gap: 8 }}><Link className="btn" href="/">Home</Link>{admin && <button className="btn" onClick={() => setShowIndex(!showIndex)}>{showIndex ? 'Hide indexing and library' : 'Indexing and library'}</button>}</div>
        </div>
        <ErrorBanner message={error} />

        {showIndex && status && (
          <section className="view card" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}>Indexing IBBI&apos;s order lists</h3>
            <div className="note">{status.note} One request every {status.intervalSeconds} s; a run reads at most {status.pagesPerRunMax} pages (about 20 orders a page) and resumes where it stopped. {status.fetchOn ? '' : 'IBBI fetching is switched off on this server (IBBI_FETCH=off).'}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0' }}><label>Pages per run <input type="number" min={1} max={status.pagesPerRunMax} value={pages} onChange={(e) => setPages(Number(e.target.value))} style={{ width: 70, marginLeft: 6 }} /></label></div>
            <div className="list">{status.forums.map((s) => (
              <div key={s.forum} className="list-row" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <b style={{ minWidth: 120 }}>{s.label}</b>
                <span className="note">{s.indexed.toLocaleString('en-IN')} orders{s.oldest ? ` · ${onDate(s.oldest)} – ${onDate(s.newest!)}` : ''}{s.complete ? ' · list complete; runs now check for new orders' : ` · next page ${s.nextPage}`}</span>
                {s.lastRunAt && <span className="note">last run {when(s.lastRunAt)}: {s.lastRunPages} pages, {s.lastRunNew} new{s.lastError ? ` — ${s.lastError}` : ''}</span>}
                <button className="btn" disabled={busy !== null || !status.fetchOn || status.background.some((b) => b.forum === s.forum)} onClick={() => void runIndex(s.forum)}>{busy === s.forum ? 'Reading…' : s.complete ? 'Check for new' : 'Read next pages'}</button>
                {!s.complete && !status.background.some((b) => b.forum === s.forum) && <button className="btn primary" disabled={!status.fetchOn} onClick={() => void (async () => { try { await post('/caselaw/import/background', { forum: s.forum }); toast(`Reading ${s.label} in the background until the list is complete.`); loadStatus(); } catch (e) { setError(errorMessage(e)); } })()}>Keep reading to the end</button>}
                {status.background.filter((b) => b.forum === s.forum).map((b) => <span key={b.forum} className="note">reading in the background since {when(b.startedAt)}: {b.batches} batch(es), {b.added} new {b.stopping ? '· stopping' : <button className="linkbtn" onClick={() => void (async () => { try { await post('/caselaw/import/stop', { forum: s.forum }); toast('Will stop after the current batch.'); loadStatus(); } catch (e) { setError(errorMessage(e)); } })()}>stop</button>}</span>)}
              </div>
            ))}</div>
          </section>
        )}

        {showIndex && lib && (
          <section className="view card" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}>Library: full PDFs and their text</h3>
            <div className="note">{lib.note} Free space on the library disk: {lib.freeGb === null ? 'not known' : `${lib.freeGb} GB`} (stops below {lib.minFreeGb} GB).{lib.textReader ? '' : ' The PDF text reader is not installed yet; PDFs are kept and their text is read once it is (run the start script).'}</div>
            <table className="grid" style={{ margin: '8px 0' }}><thead><tr><th>Forum</th><th>Orders with a PDF</th><th>Kept</th><th>Text read</th><th>Scanned (needs OCR)</th><th>Could not fetch</th><th>Verified tags</th><th>GB</th></tr></thead>
              <tbody>{lib.forums.filter((x) => x.withPdf > 0).map((x) => <tr key={x.forum}><td>{x.label}</td><td>{x.withPdf.toLocaleString('en-IN')}</td><td>{x.kept.toLocaleString('en-IN')}</td><td>{x.textRead.toLocaleString('en-IN')}</td><td>{x.needsOcr.toLocaleString('en-IN')}</td><td>{x.failed.toLocaleString('en-IN')}</td><td>{x.verified.toLocaleString('en-IN')}</td><td>{x.gb}</td></tr>)}</tbody></table>
            {lib.running
              ? <div className="note">Running since {when(lib.running.startedAt)}: {lib.running.kept} kept ({lib.running.gb} GB), {lib.running.read} read, {lib.running.failed} failed. Now: {lib.running.current ?? '…'}{lib.running.lastError ? ` · last problem: ${lib.running.lastError}` : ''} {lib.running.stopping ? '· stopping' : <button className="btn" onClick={() => void libStop()}>Stop</button>}</div>
              : <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn primary" onClick={() => void libStart()}>Fill the library</button>{lib.lastRun && <span className="note">Last run ended {when(lib.lastRun.finishedAt)}: {lib.lastRun.kept} kept, {lib.lastRun.failed} failed — {lib.lastRun.reason}</span>}</div>}
          </section>
        )}

        <section className="view">
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void search(1); }}>
            <Field id="q" label={f.inText ? 'Words inside the orders (use "quotes" for a phrase, - to exclude)' : 'Search (parties, case number, headnote, tag)'} wide><input id="q" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={f.inText ? 'e.g. "pre-existing dispute" demand notice' : 'e.g. Essar Steel, 12A, limitation, related party'} /></Field>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.inText} onChange={(e) => setF({ ...f, inText: e.target.checked })} /> Search inside the orders&apos; text</label>
            <Field id="issue" label="Point of law"><select id="issue" value={f.issue} onChange={(e) => setF({ ...f, issue: e.target.value })}><option value="">Any</option>{issues.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</select></Field>
            <Field id="forum" label="Forum"><select id="forum" value={f.forum} onChange={(e) => setF({ ...f, forum: e.target.value })}><option value="">All</option>{status?.forums.map((s) => <option key={s.forum} value={s.forum}>{s.label}</option>)}</select></Field>
            <Field id="section" label="Section of the Code"><input id="section" list="ibc-sections" value={f.section} onChange={(e) => setF({ ...f, section: e.target.value.split(' ')[0] })} placeholder="7, 9, 12A, 29A" /><datalist id="ibc-sections">{secList.map((x) => <option key={x.section} value={x.section}>{x.title}</option>)}</datalist><label className="note" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}><input type="checkbox" checked={f.mentions} onChange={(e) => setF({ ...f, mentions: e.target.checked })} /> also orders that only mention it</label></Field>
            <Field id="remarks" label="Remark (Allowed, Dismissed, Stay…)"><input id="remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
            <Field id="from" label="From"><input id="from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
            <Field id="to" label="To"><input id="to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.starred} onChange={(e) => setF({ ...f, starred: e.target.checked })} /> Starred only</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.verified} onChange={(e) => setF({ ...f, verified: e.target.checked })} /> Verified points of law only</label>
            <div className="form-actions"><button className="btn primary" type="submit">Search</button></div>
          </form>

          {res && (
            <>
              <div className="note" style={{ margin: '10px 0' }}>{res.total.toLocaleString('en-IN')} order(s){res.total > res.pageSize ? ` · page ${res.page} of ${Math.ceil(res.total / res.pageSize)}` : ''}{res.total === 0 && totalIndexed === 0 ? ' — nothing indexed yet; an administrator starts indexing from the button above.' : ''}</div>
              <div className="list">{res.rows.map((r) => (
                <div key={r.id} className="list-row" style={{ display: 'block' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="linkbtn" onClick={() => void star(r)} aria-label={r.starred ? 'Unstar' : 'Star'} title={r.starred ? 'Starred' : 'Star this order'}>{r.starred ? '★' : '☆'}</button>
                    <Chip state="info">{r.forumLabel}</Chip><span className="note">{onDate(r.orderDate)}</span>
                    <b>{r.parties ?? r.subject}</b>{r.caseNo && <span className="mono note">{r.caseNo}</span>}
                    {r.remarks && <Chip state={/allow|set aside/i.test(r.remarks) ? 'APPROVED' : /dismiss|withdrawn/i.test(r.remarks) ? 'SUPERSEDED' : 'PROPOSED'}>{r.remarks}</Chip>}
                    {r.keySections && r.keySections.length > 0
                      ? r.keySections.map((k) => <span key={k.section} className="chip APPROVED" title={k.title ?? undefined}>s. {k.section}{k.title ? ` – ${k.title}` : ''}</span>)
                      : r.sections.map((s) => <span key={s} className="chip SUPERSEDED">s. {s}</span>)}
                    {r.tags.map((t) => <span key={t} className="chip info">{t}</span>)}
                    {r.needsOcr && <span className="chip PROPOSED" title="Scanned order: its text needs OCR">scanned</span>}
                  </div>
                  {r.issues.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{r.issues.map((i) => <span key={i.key} className={`chip ${r.issuesVerified ? 'APPROVED' : 'PROPOSED'}`} title={r.issuesVerified ? 'Confirmed by the practice' : 'Suggested from the order\'s words; not yet confirmed'}>{i.label}{r.issuesVerified ? '' : ' ?'}</span>)}</div>}
                  {r.snippet && <Snippet text={r.snippet} />}
                  {r.headnote && <div className="note" style={{ marginTop: 4 }}>{r.headnote}</div>}
                  <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                    {r.pdfUrl ? <a className="btn" href={`/caselaw/view/${r.id}`} target="_blank" rel="noopener noreferrer">Read the order</a> : <span className="note">No PDF on IBBI</span>}
                    {r.pdfUrl && <a className="small" href={r.pdfUrl} target="_blank" rel="noopener noreferrer">on IBBI</a>}
                    {practice && <button className="linkbtn" onClick={() => setNoting({ id: r.id, headnote: r.headnote ?? '', tags: r.tags.join(', ') })}>{r.headnote || r.tags.length ? 'Edit headnote / tags' : 'Add headnote / tags'}</button>}
                    <button className="linkbtn" onClick={() => setTagging({ id: r.id, keys: r.issues.map((i) => i.key) })}>{r.issuesVerified ? 'Edit points of law' : 'Confirm points of law'}</button>
                  </div>
                  {tagging?.id === r.id && (
                    <div className="form" style={{ marginTop: 6 }}>
                      <div className="note">Tick the points of law this order actually decides. Read the order first.</div>
                      <div style={{ columns: 2, columnGap: 18, margin: '6px 0' }}>{issues.map((i) => (
                        <label key={i.key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', breakInside: 'avoid', marginBottom: 4 }}>
                          <input type="checkbox" checked={tagging.keys.includes(i.key)} onChange={(e) => setTagging({ ...tagging, keys: e.target.checked ? [...tagging.keys, i.key] : tagging.keys.filter((k) => k !== i.key) })} />
                          <span>{i.label}</span>
                        </label>
                      ))}</div>
                      <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" onClick={() => void saveIssues(true)}>Confirm</button><button className="btn" onClick={() => void saveIssues(false)}>Save as unverified</button><button className="btn" onClick={() => setTagging(null)}>Cancel</button></div>
                    </div>
                  )}
                  {noting?.id === r.id && (
                    <form onSubmit={saveNote} className="form">
                      <Field id="hn" label="Headnote (the practice's reading of the order)" wide><textarea id="hn" rows={3} value={noting.headnote} onChange={(e) => setNoting({ ...noting, headnote: e.target.value })} style={{ width: '100%' }} /></Field>
                      <Field id="tg" label="Tags (comma-separated)" wide><input id="tg" value={noting.tags} onChange={(e) => setNoting({ ...noting, tags: e.target.value })} placeholder="limitation, 12A, related party, pufe, valuation" /></Field>
                      <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setNoting(null)}>Cancel</button></div>
                    </form>
                  )}
                </div>
              ))}</div>
              {res.total > res.pageSize && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><button className="btn" disabled={res.page <= 1} onClick={() => void search(res.page - 1)}>Previous</button><button className="btn" disabled={res.page * res.pageSize >= res.total} onClick={() => void search(res.page + 1)}>Next</button></div>}
            </>
          )}
        </section>
      </main>
    </>
  );
}
