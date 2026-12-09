'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBanner, Field, onDate, TopBar, useToast } from '../../../../components/ui';
import { ApiError, errorMessage } from '../../../../lib/api';
import { caseApi } from '../../../../lib/case-api';
import { useMe } from '../../../../lib/use-me';

interface Fld { key: string; label: string; kind?: string }
interface Ratios { fy: string; revenueGrowthPct: number | null; ebitdaMarginPct: number | null; patMarginPct: number | null; interestCover: number | null; debtToEquity: number | null; receivableDays: number | null; inventoryDays: number | null; payableDays: number | null; workingCapitalDays: number | null; relatedPartyPctOfRevenue: number | null }
interface Flag { code: string; severity: string; finding: string; lever: string }
interface Projection { rows: { weekStart: string; opening: string; inflow: string; outflow: string; closing: string; notes: string | null }[]; closing: string; lowest: string; lowestWeek: string | null; firstNegativeWeek: string | null; fundingGap: string }
interface Review { id: string; weekEnding: string; production: string | null; sales: string | null; cashPosition: string | null; headcount: number | null; issues: string | null; decisions: string | null; authorName: string }
interface Sect { body: string; table: { columns: string[]; rows: string[][] } | null; updatedAt: string | null }
interface Data {
  debtorName: string; commencement: string | null;
  financials: { fields: Fld[]; years: Record<string, string>[]; ratios: Ratios[]; flags: Flag[] };
  cashflow: { fields: Fld[]; openingCash: string | null; openingCashAsOn: string | null; weeks: Record<string, string | null>[]; projection: Projection | null; suggestedStart: string };
  reviews: Review[]; industry: Sect; diagnosis: Sect; canEdit: boolean; note: string;
}

const cr = (s: string | null | undefined) => (s === null || s === undefined ? '—' : `₹ ${(Number(s) / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} cr`);
const num = (n: number | null, suffix = '') => (n === null ? '—' : `${n.toLocaleString('en-IN')}${suffix}`);
const SECTIONS = ['financials', 'diagnosis', 'industry', 'cashflow', 'reviews'] as const;
const SECTION_LABEL: Record<(typeof SECTIONS)[number], string> = { financials: 'Five-year financials', diagnosis: 'Why the company is sick', industry: 'Industry review', cashflow: '13-week cash flow', reviews: 'Weekly operations review' };

function Operations() {
  const { caseId } = useParams<{ caseId: string }>();
  const params = useSearchParams();
  const as = params.get('as');
  const { me } = useMe();
  const toast = useToast();
  const api = useMemo(() => caseApi(caseId, as), [caseId, as]);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('financials');
  const [yearForm, setYearForm] = useState<Record<string, string> | null>(null);
  const [weekForm, setWeekForm] = useState<Record<string, string> | null>(null);
  const [opening, setOpening] = useState<{ openingCash: string; asOn: string } | null>(null);
  const [review, setReview] = useState<{ weekEnding: string; production: string; sales: string; cashPosition: string; headcount: string; issues: string; decisions: string } | null>(null);
  const [text, setText] = useState<{ key: 'INDUSTRY' | 'DIAGNOSIS'; body: string; table: { columns: string[]; rows: string[][] } | null } | null>(null);

  const load = useCallback(() => { api.get<Data>('/operations').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setFe({}); try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; } };
  const back = `/cases/${caseId}${as ? `?as=${as}` : ''}`;
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  if (!d) return <><TopBar me={me} /><main className="wrap"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}{error && <p><Link href={back}>Back to the case</Link></p>}</main></>;
  const f = d.financials; const c = d.cashflow;
  const blankYear = () => ({ fy: '', source: '', ...Object.fromEntries(f.fields.map((x) => [x.key, ''])) });
  const blankWeek = (ws: string) => ({ weekStart: ws, notes: '', ...Object.fromEntries(c.fields.map((x) => [x.key, '0'])) });

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <ErrorBanner message={error} />
        <div className="page-head">
          <div>
            <div className="note"><Link href="/">Home</Link> › <Link href={back}>{d.debtorName}</Link> › Operations</div>
            <h1 className="co-name">Operations of {d.debtorName}</h1>
            <div className="co-meta">The company as a going concern: where it stands, why it is sick, what the next 13 weeks look like.</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}><Link className="btn" href="/">Home</Link><Link className="btn" href={back}>Back to the case</Link></div>
        </div>
        <nav className="tabs" aria-label="Operations sections">{SECTIONS.map((k) => <button key={k} aria-selected={section === k} onClick={() => setSection(k)}>{SECTION_LABEL[k]}</button>)}</nav>
        <div className="note" style={{ margin: '8px 0' }}>{d.note}</div>

        {section === 'financials' && (
          <section className="view">
            <div className="view-head"><h2 className="title">Five-year financials</h2>{d.canEdit && <button className="btn primary" onClick={() => setYearForm(blankYear())}>Add or correct a year</button>}</div>
            {f.years.length === 0 ? <div className="empty">No financial years recorded. Enter the last five years from the audited statements or MCA filings (AOC‑4 / XBRL), or from AG Books.</div> : (
              <>
                <div style={{ overflowX: 'auto' }}><table className="grid"><thead><tr><th>₹ crore</th>{f.years.map((y) => <th key={y.fy}>{y.fy}</th>)}</tr></thead>
                  <tbody>{f.fields.map((x) => <tr key={x.key}><td>{x.label}</td>{f.years.map((y) => <td key={y.fy} className="num">{cr(y[x.key])}</td>)}</tr>)}
                    <tr><td className="note">Source</td>{f.years.map((y) => <td key={y.fy} className="note">{y.source ?? ''}</td>)}</tr></tbody></table></div>
                <h3 style={{ marginTop: 16 }}>Ratios</h3>
                <div style={{ overflowX: 'auto' }}><table className="grid"><thead><tr><th />{f.ratios.map((r) => <th key={r.fy}>{r.fy}</th>)}</tr></thead>
                  <tbody>
                    {([['Revenue growth', 'revenueGrowthPct', '%'], ['EBITDA margin', 'ebitdaMarginPct', '%'], ['PAT margin', 'patMarginPct', '%'], ['Interest cover (x)', 'interestCover', ''], ['Debt / equity (x)', 'debtToEquity', ''], ['Receivable days', 'receivableDays', ''], ['Inventory days', 'inventoryDays', ''], ['Payable days', 'payableDays', ''], ['Working-capital cycle (days)', 'workingCapitalDays', ''], ['Related-party outflow / revenue', 'relatedPartyPctOfRevenue', '%']] as const).map(([label, key, suf]) => (
                      <tr key={key}><td>{label}</td>{f.ratios.map((r) => <td key={r.fy} className="num">{num(r[key], suf)}</td>)}</tr>
                    ))}
                  </tbody></table></div>
                <h3 style={{ marginTop: 16 }}>What the numbers say</h3>
                {f.flags.length === 0 ? <div className="note">No warning pattern in the figures recorded. {f.years.length < 3 ? 'Add more years for the trends to show.' : ''}</div> : (
                  <div className="list">{f.flags.map((x) => <div key={x.code} className="list-row" style={{ display: 'block' }}><div><span className={`chip ${x.severity === 'HIGH' ? 'late' : 'info'}`}>{x.severity.toLowerCase()}</span> <b>{x.finding}</b></div><div className="note"><b>Lever:</b> {x.lever}</div></div>)}</div>
                )}
              </>
            )}
            {yearForm && (
              <form className="form card" style={{ marginTop: 12 }} onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api.post('/operations/years', { ...Object.fromEntries(Object.entries(yearForm).map(([k, v]) => [k, k === 'fy' || k === 'source' ? v : v || '0'])), source: yearForm.source || null }), 'Year saved.').then((ok) => ok && setYearForm(null)); }}>
                <Field id="fy" label="Financial year (YYYY-YY)" error={fe.fy}><input id="fy" value={yearForm.fy} onChange={(e) => setYearForm({ ...yearForm, fy: e.target.value })} placeholder="2025-26" /></Field>
                <Field id="src" label="Source"><input id="src" value={yearForm.source} onChange={(e) => setYearForm({ ...yearForm, source: e.target.value })} placeholder="Audited statements / AOC-4 / management accounts" /></Field>
                {f.fields.map((x) => <Field key={x.key} id={x.key} label={`${x.label} (₹)`} error={fe[x.key]}><input id={x.key} value={yearForm[x.key]} onChange={(e) => setYearForm({ ...yearForm, [x.key]: e.target.value })} placeholder="0" /></Field>)}
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setYearForm(null)}>Cancel</button></div>
              </form>
            )}
          </section>
        )}

        {(section === 'diagnosis' || section === 'industry') && (() => {
          const key = section === 'industry' ? 'INDUSTRY' : 'DIAGNOSIS'; const s = section === 'industry' ? d.industry : d.diagnosis;
          return (
            <section className="view">
              <div className="view-head"><h2 className="title">{SECTION_LABEL[section]}</h2>{d.canEdit && !text && <button className="btn" onClick={() => setText({ key, body: s.body, table: s.table ? { columns: [...s.table.columns], rows: s.table.rows.map((r) => [...r]) } : key === 'INDUSTRY' ? { columns: ['Company', 'Segment', 'Revenue (₹ cr)', 'EBITDA %', 'Status / outcome', 'Source'], rows: [] } : null })}>Edit</button>}</div>
              {section === 'diagnosis' && <div className="note">The RP&apos;s reading of the cause, signed with evidence. Start from the patterns under Five-year financials, the claims register, GST returns and the forensic review; name the two or three causes and the stabilisation levers they imply.</div>}
              {section === 'industry' && <div className="note">Peers and comparable CIRPs: who else is in this business, how they are doing, what resolution fetched for similar companies (IBBI publishes every CIRP&apos;s outcome by sector). This table is where VRC&apos;s own knowledge of the sector builds up case by case.</div>}
              {!text && (<div className="card">{s.body ? <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{s.body}</div> : <div className="empty">Nothing written yet.</div>}
                {s.table && <div style={{ overflowX: 'auto', marginTop: 8 }}><table className="grid"><thead><tr>{s.table.columns.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{s.table.rows.length === 0 ? <tr><td colSpan={s.table.columns.length} className="note">No rows yet.</td></tr> : s.table.rows.map((r, i) => <tr key={i}>{s.table!.columns.map((_, j) => <td key={j}>{r[j] ?? ''}</td>)}</tr>)}</tbody></table></div>}
                {s.updatedAt && <div className="note">Updated {onDate(s.updatedAt)}</div>}</div>)}
              {text && text.key === key && (
                <form className="form card" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api.post(`/operations/sections/${key}`, { body: text.body, table: text.table ? { ...text.table, rows: text.table.rows.filter((r) => r.some((x) => x.trim())) } : null }), 'Saved.').then((ok) => ok && setText(null)); }}>
                  <Field id="body" label="Text" wide><textarea id="body" rows={12} value={text.body} onChange={(e) => setText({ ...text, body: e.target.value })} style={{ width: '100%' }} /></Field>
                  {text.table && (<div><b>Table</b><div style={{ overflowX: 'auto' }}><table className="grid"><thead><tr>{text.table.columns.map((x) => <th key={x}>{x}</th>)}<th /></tr></thead><tbody>{text.table.rows.map((r, i) => <tr key={i}>{text.table!.columns.map((_, j) => <td key={j}><input value={r[j] ?? ''} onChange={(e) => { const rows = text.table!.rows.map((x) => [...x]); rows[i][j] = e.target.value; setText({ ...text, table: { ...text.table!, rows } }); }} style={{ width: '100%', minWidth: 90 }} /></td>)}<td><button type="button" className="linkbtn" onClick={() => setText({ ...text, table: { ...text.table!, rows: text.table!.rows.filter((_, x) => x !== i) } })}>remove</button></td></tr>)}</tbody></table></div><button type="button" className="btn" onClick={() => setText({ ...text, table: { ...text.table!, rows: [...text.table!.rows, text.table!.columns.map(() => '')] } })}>Add row</button></div>)}
                  <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setText(null)}>Cancel</button></div>
                </form>
              )}
            </section>
          );
        })()}

        {section === 'cashflow' && (
          <section className="view">
            <div className="view-head"><h2 className="title">13-week cash flow</h2><div style={{ display: 'flex', gap: 8 }}>{d.canEdit && <button className="btn" onClick={() => setOpening({ openingCash: c.openingCash ?? '', asOn: c.openingCashAsOn ?? today })}>Set opening cash</button>}{d.canEdit && <button className="btn primary" onClick={() => setWeekForm(blankWeek(c.weeks.length ? (() => { const last = new Date(`${c.weeks[c.weeks.length - 1].weekStart}T00:00:00Z`); last.setUTCDate(last.getUTCDate() + 7); return last.toISOString().slice(0, 10); })() : c.suggestedStart))}>Add a week</button>}</div></div>
            <div className="note">The standard stabilisation tool: receipts, must-pay outflows (wages, power, statutory, critical vendors) and the resulting funding gap, which sizes the interim finance to place before the CoC. Figures come from the CD&apos;s books (AG Books) and the operations team.</div>
            {opening && <form className="form card" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api.post('/operations/opening-cash', opening), 'Opening cash set.').then((ok) => ok && setOpening(null)); }}><Field id="oc" label="Opening cash and bank (₹)" error={fe.openingCash}><input id="oc" value={opening.openingCash} onChange={(e) => setOpening({ ...opening, openingCash: e.target.value })} /></Field><Field id="ocd" label="As on" error={fe.asOn}><input id="ocd" type="date" value={opening.asOn} onChange={(e) => setOpening({ ...opening, asOn: e.target.value })} /></Field><div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setOpening(null)}>Cancel</button></div></form>}
            {c.projection && (
              <div className="cards" style={{ margin: '10px 0' }}>
                <div className="card"><div className="note">Opening cash {c.openingCashAsOn ? `as on ${onDate(c.openingCashAsOn)}` : ''}</div><b style={{ fontSize: 20 }}>{cr(c.openingCash)}</b></div>
                <div className="card"><div className="note">Closing after {c.projection.rows.length} weeks</div><b style={{ fontSize: 20 }}>{cr(c.projection.closing)}</b></div>
                <div className={`card ${c.projection.firstNegativeWeek ? 'clock-card urgent' : ''}`}><div className="note">Funding gap</div><b style={{ fontSize: 20, color: c.projection.firstNegativeWeek ? 'var(--bad)' : 'inherit' }}>{cr(c.projection.fundingGap)}</b>{c.projection.firstNegativeWeek && <div className="note">cash turns negative in the week of {onDate(c.projection.firstNegativeWeek)}</div>}</div>
                <div className="card"><div className="note">Lowest balance</div><b style={{ fontSize: 20 }}>{cr(c.projection.lowest)}</b>{c.projection.lowestWeek && <div className="note">week of {onDate(c.projection.lowestWeek)}</div>}</div>
              </div>
            )}
            {c.weeks.length === 0 ? <div className="empty">No weeks entered yet.</div> : (
              <div style={{ overflowX: 'auto' }}><table className="grid"><thead><tr><th>Week of</th>{c.fields.map((x) => <th key={x.key}>{x.label}</th>)}<th>Closing</th><th /></tr></thead>
                <tbody>{c.weeks.map((w, i) => <tr key={w.weekStart ?? i}><td>{onDate(w.weekStart!)}</td>{c.fields.map((x) => <td key={x.key} className="num">{cr(w[x.key])}</td>)}<td className="num"><b>{c.projection ? cr(c.projection.rows[i]?.closing) : '—'}</b></td><td>{d.canEdit && <button className="linkbtn" onClick={() => setWeekForm({ ...blankWeek(w.weekStart!), ...Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v ?? ''])) })}>edit</button>}</td></tr>)}</tbody></table></div>
            )}
            {weekForm && (
              <form className="form card" style={{ marginTop: 12 }} onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api.post('/operations/weeks', { ...Object.fromEntries(Object.entries(weekForm).map(([k, v]) => [k, k === 'weekStart' ? v : k === 'notes' ? v || null : v || '0'])) }), 'Week saved.').then((ok) => ok && setWeekForm(null)); }}>
                <Field id="ws" label="Week starting (Monday)" error={fe.weekStart}><input id="ws" type="date" value={weekForm.weekStart} onChange={(e) => setWeekForm({ ...weekForm, weekStart: e.target.value })} /></Field>
                {c.fields.map((x) => <Field key={x.key} id={`w-${x.key}`} label={`${x.label} (₹) ${x.kind === 'IN' ? 'in' : 'out'}`} error={fe[x.key]}><input id={`w-${x.key}`} value={weekForm[x.key]} onChange={(e) => setWeekForm({ ...weekForm, [x.key]: e.target.value })} /></Field>)}
                <Field id="wn" label="Notes" wide><input id="wn" value={weekForm.notes} onChange={(e) => setWeekForm({ ...weekForm, notes: e.target.value })} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setWeekForm(null)}>Cancel</button></div>
              </form>
            )}
          </section>
        )}

        {section === 'reviews' && (
          <section className="view">
            <div className="view-head"><h2 className="title">Weekly operations review</h2>{d.canEdit && <button className="btn primary" onClick={() => setReview({ weekEnding: today, production: '', sales: '', cashPosition: '', headcount: '', issues: '', decisions: '' })}>Record this week</button>}</div>
            <div className="note">Production, sales, cash, headcount, issues and decisions, once a week. The CoC pack and the Action Taken Report draw on these.</div>
            {review && (
              <form className="form card" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api.post('/operations/reviews', { ...review, production: review.production || null, sales: review.sales || null, cashPosition: review.cashPosition || null, headcount: review.headcount ? Number(review.headcount) : null, issues: review.issues || null, decisions: review.decisions || null }), 'Review saved.').then((ok) => ok && setReview(null)); }}>
                <Field id="we" label="Week ending" error={fe.weekEnding}><input id="we" type="date" value={review.weekEnding} onChange={(e) => setReview({ ...review, weekEnding: e.target.value })} /></Field>
                <Field id="hc" label="Headcount"><input id="hc" type="number" value={review.headcount} onChange={(e) => setReview({ ...review, headcount: e.target.value })} /></Field>
                <Field id="pr" label="Production / service delivery" wide><input id="pr" value={review.production} onChange={(e) => setReview({ ...review, production: e.target.value })} /></Field>
                <Field id="sa" label="Sales and collections" wide><input id="sa" value={review.sales} onChange={(e) => setReview({ ...review, sales: e.target.value })} /></Field>
                <Field id="ca" label="Cash position" wide><input id="ca" value={review.cashPosition} onChange={(e) => setReview({ ...review, cashPosition: e.target.value })} /></Field>
                <Field id="is" label="Issues" wide><textarea id="is" rows={3} value={review.issues} onChange={(e) => setReview({ ...review, issues: e.target.value })} style={{ width: '100%' }} /></Field>
                <Field id="de" label="Decisions taken" wide><textarea id="de" rows={3} value={review.decisions} onChange={(e) => setReview({ ...review, decisions: e.target.value })} style={{ width: '100%' }} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setReview(null)}>Cancel</button></div>
              </form>
            )}
            {d.reviews.length === 0 ? <div className="empty">No reviews yet.</div> : (
              <div className="list">{d.reviews.map((r) => (
                <div key={r.id} className="list-row" style={{ display: 'block' }}>
                  <div><b>Week ending {onDate(r.weekEnding)}</b> <span className="note">· {r.authorName}{r.headcount !== null ? ` · headcount ${r.headcount}` : ''}</span></div>
                  {r.production && <div className="note"><b>Production:</b> {r.production}</div>}{r.sales && <div className="note"><b>Sales:</b> {r.sales}</div>}{r.cashPosition && <div className="note"><b>Cash:</b> {r.cashPosition}</div>}{r.issues && <div className="note"><b>Issues:</b> {r.issues}</div>}{r.decisions && <div className="note"><b>Decisions:</b> {r.decisions}</div>}
                </div>
              ))}</div>
            )}
          </section>
        )}
      </main>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="note wrap">Loading…</p>}><Operations /></Suspense>;
}
