'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chip, Drawer, ErrorBanner, Field, onDate, TopBar, useToast, when } from '../../components/ui';
import { api, errorMessage, post } from '../../lib/api';
import { useMe } from '../../lib/use-me';

interface Instrument { key: string; kind: string; shortTitle: string; authority: string; provisions: number; texts: number; confirmed: number }
interface Source { id: string; title: string; sourceUrl: string; listedOn: string | null; asAmendedUpto: string | null }
interface Text { id: string; inForceFrom: string; inForceTo: string | null; heading: string | null; body: string; omitted: boolean; basis: string; status: string; note: string | null; wef: string[]; confirmedBy: string | null; confirmedAt: string | null; source: Source | null; sourceSha256: string | null }
interface Provision { id: string; ref: string; kind: string; heading: string | null; texts: Text[] }
interface Detail { instrument: { key: string; kind: string; shortTitle: string; authority: string }; amendments: { id: string; title: string; listedOn: string | null; sourceUrl: string; docKind: string }[]; provisions: Provision[] }

const REVIEWER = "Reviewer's note: ";
const label = (p: Provision) => (p.kind === 'FORM' ? p.ref : p.kind === 'SECTION' ? `Section ${p.ref}` : p.kind === 'RULE' ? `Rule ${p.ref}` : `Regulation ${p.ref}`);
const inForce = (t: Text, d: string) => t.inForceFrom <= d && (t.inForceTo === null || d < t.inForceTo);

/**
 * Word-by-word comparison with the period before, so the reviewer sees what changed. Words are
 * compared without the PDF's stray spaces inside them ("no tice") showing as changes where the
 * whole run matches.
 */
function diffWords(before: string, after: string): { word: string; kind: 'same' | 'added' | 'removed' }[] {
  const a = before.split(/\s+/).filter(Boolean), b = after.split(/\s+/).filter(Boolean);
  if (a.length * b.length > 12_000_000) return b.map((word) => ({ word, kind: 'same' }));
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { word: string; kind: 'same' | 'added' | 'removed' }[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ word: b[j], kind: 'same' }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ word: a[i++], kind: 'removed' });
    else out.push({ word: b[j++], kind: 'added' });
  }
  while (i < n) out.push({ word: a[i++], kind: 'removed' });
  while (j < m) out.push({ word: b[j++], kind: 'added' });
  return out;
}

function Words({ text, previous, showChanges }: { text: Text; previous: Text | null; showChanges: boolean }) {
  const parts = useMemo(() => (showChanges && previous ? diffWords(previous.body, text.body) : null), [showChanges, previous, text.body]);
  const box: React.CSSProperties = { whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.55, maxHeight: 420, overflow: 'auto', padding: '10px 12px', border: '1px solid var(--rule)', borderRadius: 6, background: 'var(--paper)', margin: 0 };
  if (!parts) return <pre style={box}>{text.body}</pre>;
  const changed = parts.filter((p) => p.kind !== 'same').length;
  return (
    <>
      <div className="note">{changed ? `${changed} word(s) differ from the period before: added words are underlined in green, removed ones struck through in red. Many differences are only the PDF's spacing; the amendment footnotes say what the law changed.` : 'Same words as the period before.'}</div>
      <div style={{ ...box, whiteSpace: 'normal' }}>{parts.map((p, k) => (
        p.kind === 'same' ? <span key={k}>{p.word} </span>
          : p.kind === 'added' ? <ins key={k} style={{ background: 'var(--good-soft)', color: 'var(--good)' }}>{p.word} </ins>
            : <del key={k} style={{ background: 'var(--bad-soft)', color: 'var(--bad)' }}>{p.word} </del>
      ))}</div>
    </>
  );
}

/**
 * The law library's confirmation screen (AGI-045). Each provision's words were read by code from
 * IBBI's PDFs, one text for each period between amendments. The practice's administrator checks
 * the words and the in-force dates against the amending Act and its commencement notification,
 * corrects them where needed, and confirms. Others in the practice can read, and look up a
 * provision as it stood on a date.
 */
export default function LawPage() {
  const { me } = useMe();
  const toast = useToast();
  const admin = me?.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') ?? false;
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<{ instruments: Instrument[]; note: string } | null>(null);
  const [key, setKey] = useState<string>('ibc-2016');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [asOn, setAsOn] = useState('');
  const [changes, setChanges] = useState(true);
  const [startEdit, setStartEdit] = useState<{ id: string; date: string } | null>(null);
  const [wordsEdit, setWordsEdit] = useState<{ id: string; heading: string; body: string; reason: string } | null>(null);
  const [noteEdit, setNoteEdit] = useState<{ id: string; note: string } | null>(null);

  const loadList = useCallback(() => { api<{ instruments: Instrument[]; note: string }>('/law/instruments').then(setList).catch((e) => setError(errorMessage(e))); }, []);
  const loadDetail = useCallback(() => {
    api<Detail>(`/law/instruments/${encodeURIComponent(key)}`).then((d) => { setDetail(d); setSelected((s) => (s && d.provisions.some((p) => p.id === s) ? s : d.provisions[0]?.id ?? null)); }).catch((e) => setError(errorMessage(e)));
  }, [key]);
  useEffect(() => { loadList(); const k = new URLSearchParams(window.location.search).get('law'); if (k) setKey(k); }, [loadList]);
  useEffect(loadDetail, [loadDetail]);
  const reload = () => { loadDetail(); loadList(); };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setError(null);
    try { await fn(); toast(done); reload(); return true; } catch (e) { setError(errorMessage(e)); return false; }
  };
  const prov = detail?.provisions.find((p) => p.id === selected) ?? null;
  const counts = (p: Provision) => ({ n: p.texts.length, c: p.texts.filter((t) => t.status === 'CONFIRMED').length });

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head">
          <div>
            <div className="note"><Link href="/">Home</Link> › <Link href="/caselaw">Case law</Link> › The law</div>
            <h1 className="co-name">The law, as it stood on each date</h1>
            <div className="co-meta">The Code and the rules, read from IBBI&apos;s Legal Framework PDFs: one text for each period between amendments. Unconfirmed until checked.</div>
          </div>
        </div>
        <ErrorBanner message={error} />
        {list && <div className="note" style={{ marginBottom: 10 }}>{list.note}{admin ? '' : ' Only the practice’s administrator can confirm or correct.'}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {list?.instruments.map((i) => (
            <button key={i.key} className="chipbtn" aria-pressed={i.key === key} onClick={() => { setKey(i.key); setSelected(null); }}>
              {i.shortTitle} · {i.confirmed}/{i.texts} confirmed
            </button>
          ))}
          {list && list.instruments.length === 0 && <span className="note">No provisions have been read yet (pnpm law:texts -- --provisions).</span>}
        </div>

        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
          <Field id="ason" label="Show the text in force on"><input id="ason" type="date" value={asOn} onChange={(e) => setAsOn(e.target.value)} /></Field>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 8 }}><input type="checkbox" checked={changes} onChange={(e) => setChanges(e.target.checked)} /> Show changes from the period before</label>
        </div>

        {detail && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: 14, alignItems: 'start' }}>
            <nav className="list" aria-label="Provisions">
              {detail.provisions.map((p) => {
                const { n, c } = counts(p);
                const now = asOn ? p.texts.find((t) => inForce(t, asOn)) : null;
                return (
                  <button key={p.id} className="list-row" onClick={() => setSelected(p.id)} style={{ textAlign: 'left', cursor: 'pointer', display: 'block', borderColor: p.id === selected ? 'var(--accent)' : undefined, boxShadow: p.id === selected ? '0 0 0 1px var(--accent) inset' : undefined }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{label(p)}</b><Chip state={c === n ? 'APPROVED' : 'PENDING'}>{c}/{n}</Chip></div>
                    <div className="note">{p.heading}</div>
                    {asOn && <div className="note">{now ? `in force: from ${onDate(now.inForceFrom)}` : 'no text recorded for that date'}</div>}
                  </button>
                );
              })}
            </nav>

            <section>
              {prov && (
                <>
                  <h2 style={{ marginTop: 0 }}>{detail.instrument.shortTitle} — {label(prov)}{prov.heading ? `: ${prov.heading}` : ''}</h2>
                  {prov.texts.map((t, i) => {
                    const prev = i > 0 ? prov.texts[i - 1] : null;
                    const current = asOn ? inForce(t, asOn) : false;
                    const reviewer = t.note?.split('\n').find((l) => l.startsWith(REVIEWER))?.slice(REVIEWER.length) ?? '';
                    const other = t.note?.split('\n').filter((l) => !l.startsWith(REVIEWER)) ?? [];
                    const confirmed = t.status === 'CONFIRMED';
                    return (
                      <article key={t.id} className="card" style={{ marginBottom: 12, borderColor: current ? 'var(--accent)' : undefined, boxShadow: current ? '0 0 0 1px var(--accent) inset' : undefined }}>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <h4>In force from {onDate(t.inForceFrom)} {t.inForceTo ? `to ${onDate(t.inForceTo)} (not including)` : 'until now'}</h4>
                          <Chip state={confirmed ? 'APPROVED' : 'PENDING'}>{confirmed ? 'confirmed' : 'unconfirmed'}</Chip>
                          {current && <Chip state="info">in force on {onDate(asOn)}</Chip>}
                          {t.omitted && <Chip state="DRAFT">omitted</Chip>}
                        </div>
                        <div className="note">
                          Read from {t.source ? <a href={t.source.sourceUrl} target="_blank" rel="noreferrer">{t.source.title}</a> : 'an unknown source'}
                          {t.basis === 'CONSOLIDATION' ? '. The start date is the date of the consolidation in which these words first appear, not yet the date they came into force.' : t.basis === 'ORIGINAL' ? ' (as made).' : '.'}
                          {t.sourceSha256 && <> File SHA-256 <span className="mono">{t.sourceSha256.slice(0, 12)}…</span>.</>}
                          {confirmed && <> Confirmed by {t.confirmedBy ?? 'someone'} on {when(t.confirmedAt)}.</>}
                        </div>
                        {t.heading && t.heading !== prov.heading && <div className="note">Heading in this period: <b>{t.heading}</b></div>}
                        <Words text={t} previous={prev} showChanges={changes} />
                        {other.length > 0 && (
                          <details>
                            <summary className="note">Footnotes and notes from the PDF{t.wef.length ? ` · w.e.f. dates: ${t.wef.map((d) => onDate(d)).join(', ')}` : ''}</summary>
                            <ul className="note">{other.flatMap((l) => l.replace(/^Amendment footnotes in this version: /, '').split(' | ')).map((l, k) => <li key={k}>{l}</li>)}</ul>
                          </details>
                        )}
                        {reviewer && <div className="note"><b>Reviewer&apos;s note:</b> {reviewer}</div>}
                        {admin && (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            {confirmed
                              ? <button className="btn" onClick={() => void act(() => post(`/law/texts/${t.id}/confirm`, { confirmed: false }), 'Reopened.')}>Reopen</button>
                              : <button className="btn primary" onClick={() => void act(() => post(`/law/texts/${t.id}/confirm`, { confirmed: true }), 'Confirmed: words and dates checked.')}>Confirm words and dates</button>}
                            {!confirmed && <button className="btn" onClick={() => setStartEdit({ id: t.id, date: t.inForceFrom })}>Correct the start date</button>}
                            {!confirmed && t.wef.filter((d) => d !== t.inForceFrom && (!prev || d > prev.inForceFrom) && (!t.inForceTo || d < t.inForceTo)).map((d) => (
                              <button key={d} className="btn" title="Take the w.e.f. date from the amendment footnote as the start of this period" onClick={() => void act(() => post(`/law/texts/${t.id}/start`, { inForceFrom: d }), `Start moved to ${onDate(d)}.`)}>Start on {onDate(d)} (w.e.f.)</button>
                            ))}
                            {!confirmed && prev && prev.inForceTo === t.inForceFrom && prev.status !== 'CONFIRMED' && (
                              <button className="btn" title="Use when this period and the one before hold the same law and differ only in how the PDFs printed it" onClick={() => { if (window.confirm(`Merge this period into the one before it? The earlier words are kept and run on ${t.inForceTo ? `to ${onDate(t.inForceTo)}` : 'until now'}; this period's words are removed (kept in the audit trail).`)) void act(() => post(`/law/texts/${t.id}/merge`, {}), 'Merged into the period before.'); }}>Same law as the period before: merge</button>
                            )}
                            {!confirmed && <button className="btn" onClick={() => setWordsEdit({ id: t.id, heading: t.heading ?? '', body: t.body, reason: '' })}>Correct the words</button>}
                            <button className="btn" onClick={() => setNoteEdit({ id: t.id, note: reviewer })}>{reviewer ? 'Edit note' : 'Add a note'}</button>
                          </div>
                        )}
                        {admin && startEdit?.id === t.id && (
                          <form style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); void act(() => post(`/law/texts/${t.id}/start`, { inForceFrom: startEdit.date }), `Start moved to ${onDate(startEdit.date)}.`).then((ok) => ok && setStartEdit(null)); }}>
                            <Field id={`start-${t.id}`} label={prev ? 'Starts on (the period before then ends on the same day)' : 'Starts on'}><input id={`start-${t.id}`} type="date" value={startEdit.date} onChange={(e) => setStartEdit({ ...startEdit, date: e.target.value })} /></Field>
                            <button className="btn primary" type="submit">Save</button>
                            <button className="btn" type="button" onClick={() => setStartEdit(null)}>Cancel</button>
                          </form>
                        )}
                      </article>
                    );
                  })}
                </>
              )}

              {detail.amendments.length > 0 && (
                <details className="card">
                  <summary><b>Amending Acts, Ordinances and corrigenda held for this law ({detail.amendments.length})</b></summary>
                  <div className="note">Check in-force dates against these and their commencement notifications.</div>
                  <ul>{detail.amendments.map((a) => <li key={a.id}><a href={a.sourceUrl} target="_blank" rel="noreferrer">{a.title}</a> <span className="note">· {onDate(a.listedOn)}</span></li>)}</ul>
                </details>
              )}
            </section>
          </div>
        )}

        {wordsEdit && (
          <Drawer title="Correct the words" kicker="Only what the PDF reading got wrong" onClose={() => setWordsEdit(null)}>
            <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void act(() => post(`/law/texts/${wordsEdit.id}/words`, { heading: wordsEdit.heading || null, body: wordsEdit.body, reason: wordsEdit.reason }), 'Words corrected; the earlier reading is kept in the audit trail.').then((ok) => ok && setWordsEdit(null)); }}>
              <Field id="w-heading" label="Heading" wide><input id="w-heading" value={wordsEdit.heading} onChange={(e) => setWordsEdit({ ...wordsEdit, heading: e.target.value })} /></Field>
              <Field id="w-body" label="Words" wide><textarea id="w-body" rows={18} value={wordsEdit.body} onChange={(e) => setWordsEdit({ ...wordsEdit, body: e.target.value })} /></Field>
              <Field id="w-reason" label="Why (recorded)" wide><input id="w-reason" required minLength={3} value={wordsEdit.reason} onChange={(e) => setWordsEdit({ ...wordsEdit, reason: e.target.value })} placeholder="e.g. joined words split by the PDF; removed a footnote line" /></Field>
              <div className="form-actions"><button className="btn primary" type="submit">Save the correction</button><button className="btn" type="button" onClick={() => setWordsEdit(null)}>Cancel</button></div>
            </form>
          </Drawer>
        )}
        {noteEdit && (
          <Drawer title="Reviewer's note" onClose={() => setNoteEdit(null)}>
            <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void act(() => post(`/law/texts/${noteEdit.id}/note`, { note: noteEdit.note || null }), 'Note saved.').then((ok) => ok && setNoteEdit(null)); }}>
              <Field id="n-note" label="Note" wide><textarea id="n-note" rows={4} value={noteEdit.note} onChange={(e) => setNoteEdit({ ...noteEdit, note: e.target.value })} placeholder="e.g. Same words as the period before; the PDFs differ only in spacing. Inserted by Act 1 of 2020 w.e.f. 28-12-2019." /></Field>
              <div className="form-actions"><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setNoteEdit(null)}>Cancel</button></div>
            </form>
          </Drawer>
        )}
      </main>
    </>
  );
}
