'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { PETITION_STATUS } from '../../../components/PetitionsHome';
import { Chip, ErrorBanner, Field, onDate, TopBar, useToast } from '../../../components/ui';
import { api, errorMessage, post } from '../../../lib/api';
import { useMe } from '../../../lib/use-me';

interface Signal { key: string; label: string; state: 'OK' | 'WARN' | 'BAR' | 'INFO'; date?: string; note: string }
interface Order { id: string; forumLabel: string; orderDate: string; subject: string; remarks: string | null; issuesVerified: boolean; headnote: string | null }
interface Matter {
  id: string; role: string; roleLabel: string; side: 'APPLICANT' | 'RESPONDENT' | 'OBSERVER'; clientName: string | null; org: string | null; orgKind: string | null;
  petition: { id: string; bench: string; cpNumber: string; section: string; sectionLabel: string; applicantName: string; debtorName: string; debtorCin: string | null; filedOn: string | null; status: string; admittedOn: string | null; caseId: string | null };
  nextHearing: string | null;
  events: { id: string; kind: string; on: string; title: string; details: string | null; setsStatus: string | null; nextHearing: string | null; sourceUrl: string | null; recordedBy: string }[];
  facts: { defaultDate?: string | null; demandNoticeServedOn?: string | null; disputeNoticeOn?: string | null; amountInDefault?: string | null };
  signals: Signal[];
  checklist: { key: string; label: string; help: string; ref?: string; done: boolean; note: string | null; at: string | null }[];
  items: { id: string; kind: 'NOTE' | 'TASK' | 'DEADLINE'; title: string; body: string | null; dueOn: string | null; done: boolean; by: string }[];
  issues: string[]; allIssues: { key: string; label: string; stage: string }[];
  caseLaw: { key: string; label: string; sections: string[]; orders: Order[]; total: number }[];
  admissionMeans: string[]; note: string;
  viaSeat?: boolean; canAddAdvocate?: boolean; seats?: { id: string; advocate: string; email: string | null; firm: string | null; addedAt: string; billable: boolean }[];
}

type Tab = 'overview' | 'checklist' | 'hearings' | 'notes' | 'caselaw';
/** Screens per subscriber: the same five places, named for what each side does there. */
const SCREENS: Record<string, { tabs: Tab[]; labels: Partial<Record<Tab, string>> }> = {
  CORPORATE_DEBTOR: { tabs: ['overview', 'checklist', 'hearings', 'notes', 'caselaw'], labels: { overview: 'Where it stands', checklist: 'Defences', hearings: 'Hearings and orders', notes: 'Notes and deadlines', caselaw: 'Case law' } },
  COUNSEL_DEBTOR: { tabs: ['hearings', 'overview', 'checklist', 'notes', 'caselaw'], labels: { overview: 'Facts and limitation', checklist: 'Defences', hearings: 'Hearings and orders', notes: 'Brief notes and tasks', caselaw: 'Case law' } },
  COUNSEL_APPLICANT: { tabs: ['hearings', 'overview', 'checklist', 'notes', 'caselaw'], labels: { overview: 'Facts and limitation', checklist: 'Filing checklist', hearings: 'Hearings and orders', notes: 'Brief notes and tasks', caselaw: 'Case law' } },
  APPLICANT_FC: { tabs: ['overview', 'checklist', 'hearings', 'notes', 'caselaw'], labels: { overview: 'Where it stands', checklist: 'Filing checklist', hearings: 'Hearings and orders', notes: 'Notes and deadlines', caselaw: 'Case law' } },
  APPLICANT_OC: { tabs: ['overview', 'checklist', 'hearings', 'notes', 'caselaw'], labels: { overview: 'Where it stands', checklist: 'Filing checklist', hearings: 'Hearings and orders', notes: 'Notes and deadlines', caselaw: 'Case law' } },
  OBSERVER_FC: { tabs: ['overview', 'hearings', 'checklist', 'notes'], labels: { overview: 'Where it stands', checklist: 'What to do', hearings: 'Hearings and orders', notes: 'Notes' } },
  PROPOSED_IRP: { tabs: ['overview', 'checklist', 'hearings', 'notes'], labels: { overview: 'Where it stands', checklist: 'Readiness', hearings: 'Hearings and orders', notes: 'Notes' } },
};
const SIGNAL_CHIP: Record<string, string> = { OK: 'APPROVED', WARN: 'PROPOSED', BAR: 'late', INFO: 'info' };

export default function MatterPage() {
  const { matterId } = useParams<{ matterId: string }>();
  const { me } = useMe();
  const toast = useToast();
  const [m, setM] = useState<Matter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const load = useCallback(() => { api<Matter>(`/petitions/matters/${matterId}`).then((x) => { setM(x); setTab((t) => t ?? (SCREENS[x.role]?.tabs[0] ?? 'overview')); }).catch((e) => setError(errorMessage(e))); }, [matterId]);
  useEffect(load, [load]);
  const call = async (path: string, body: unknown, done?: string) => { setError(null); try { await post(`/petitions/matters/${matterId}${path}`, body); if (done) toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); return false; } };

  if (!m) return <><TopBar me={me} /><main className="wrap"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</main></>;
  const screen = SCREENS[m.role] ?? SCREENS.OBSERVER_FC;
  const p = m.petition;
  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <div className="page-head">
          <div>
            <div className="note"><Link href="/">Home</Link> › {p.cpNumber}</div>
            <h1 className="co-name">{p.applicantName} v. {p.debtorName}</h1>
            <div className="co-meta mono">{p.cpNumber} · {p.bench} · {p.sectionLabel}{p.filedOn ? ` · filed ${onDate(p.filedOn)}` : ''}</div>
          </div>
          <div className="card" style={{ minWidth: 220 }}>
            <div className="small">STATUS</div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{PETITION_STATUS[p.status] ?? p.status}</div>
            <div className="small">{p.status === 'ADMITTED' && p.admittedOn ? `Admitted on ${onDate(p.admittedOn)}` : m.nextHearing ? `Next hearing ${onDate(m.nextHearing)}` : 'No hearing date recorded'}</div>
          </div>
        </div>
        <div className="banner ok"><div>You follow this as <b>{m.roleLabel}</b>{m.clientName ? ` for ${m.clientName}` : ''}{m.org ? ` (${m.org})` : ''}. {m.note}</div></div>
        <ErrorBanner message={error} />
        {m.canAddAdvocate && <Advocates m={m} call={call} />}
        <nav className="tabs" aria-label="Matter sections" style={{ margin: '10px 0' }}>{screen.tabs.map((t) => <button key={t} aria-selected={tab === t} onClick={() => setTab(t)}>{screen.labels[t] ?? t}</button>)}</nav>

        {tab === 'overview' && <Overview m={m} call={call} />}
        {tab === 'checklist' && <Checklist m={m} call={call} title={screen.labels.checklist ?? 'Checklist'} />}
        {tab === 'hearings' && <Hearings m={m} call={call} />}
        {tab === 'notes' && <Notes m={m} call={call} />}
        {tab === 'caselaw' && <CaseLaw m={m} call={call} />}
      </main>
    </>
  );
}

type Call = (path: string, body: unknown, done?: string) => Promise<boolean>;

function Overview({ m, call }: { m: Matter; call: Call }) {
  const [f, setF] = useState({ defaultDate: m.facts.defaultDate ?? '', demandNoticeServedOn: m.facts.demandNoticeServedOn ?? '', disputeNoticeOn: m.facts.disputeNoticeOn ?? '', amountInDefault: m.facts.amountInDefault ?? '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = (e: FormEvent) => { e.preventDefault(); void call('/facts', { defaultDate: f.defaultDate || null, demandNoticeServedOn: f.demandNoticeServedOn || null, disputeNoticeOn: f.disputeNoticeOn || null, amountInDefault: f.amountInDefault || null }, 'Facts saved (seen only by your organisation).'); };
  const p = m.petition;
  const openCaseHref = `/cases/new?${new URLSearchParams({ fromMatter: m.id, debtorName: p.debtorName, ...(p.debtorCin ? { cin: p.debtorCin } : {}), ...(p.admittedOn ? { commencementDate: p.admittedOn } : {}), provenance: `Admission order in ${p.cpNumber}, ${p.bench}`, authorityNote: `Appointed IRP by the admission order in ${p.cpNumber}` })}`;
  return (
    <>
      {m.role === 'PROPOSED_IRP' && p.status === 'ADMITTED' && (
        <section className="view card">{p.caseId ? <>The CIRP case is open. <Link className="btn primary" href={`/cases/${p.caseId}`}>Go to the case</Link></> : <>The petition is recorded as admitted{p.admittedOn ? ` on ${onDate(p.admittedOn)}` : ''}. <Link className="btn primary" href={openCaseHref}>Open the CIRP case</Link> <span className="note">The details are filled in from this petition.</span></>}</section>
      )}
      <section className="view">
        <h2 className="title">What the dates say</h2>
        <p className="note">From the facts your organisation records below. Rules are a draft for review and a pointer only; acknowledgements and part-payments are not counted.</p>
        {m.signals.length === 0 ? <div className="empty">Record the date of default (and for a s.9 petition the demand notice and any dispute) to see limitation and the other checks.</div> : (
          <div className="list">{m.signals.map((s) => (
            <div key={s.key} className="list-row"><div><b>{s.label}</b>{s.date ? <span className="small"> · {onDate(s.date)}</span> : null}<div className="small">{s.note}</div></div><span className={`chip ${SIGNAL_CHIP[s.state]}`}>{s.state === 'BAR' ? 'problem' : s.state === 'WARN' ? 'check' : s.state === 'OK' ? 'fine' : 'note'}</span></div>
          ))}</div>
        )}
      </section>
      <section className="view">
        <h2 className="title">Facts as your side records them</h2>
        <form className="form-grid" onSubmit={save}>
          <Field id="dod" label="Date of default"><input id="dod" type="date" value={f.defaultDate} onChange={set('defaultDate')} /></Field>
          <Field id="amt" label="Amount in default (₹)"><input id="amt" value={f.amountInDefault} onChange={set('amountInDefault')} placeholder="4,80,00,000" /></Field>
          {p.section === '9' && <Field id="dn" label="Demand notice delivered on"><input id="dn" type="date" value={f.demandNoticeServedOn} onChange={set('demandNoticeServedOn')} /></Field>}
          {p.section === '9' && <Field id="dsp" label="Dispute first raised on"><input id="dsp" type="date" value={f.disputeNoticeOn} onChange={set('disputeNoticeOn')} /></Field>}
          <div className="form-actions"><button className="btn primary" type="submit">Save facts</button></div>
        </form>
      </section>
      <section className="view">
        <h2 className="title">If the petition is admitted</h2>
        <ul>{m.admissionMeans.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
    </>
  );
}

function Checklist({ m, call, title }: { m: Matter; call: Call; title: string }) {
  const done = m.checklist.filter((c) => c.done).length;
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">{title}</h2><span className="note">{done} of {m.checklist.length} done</span></div>
      <div className="list">{m.checklist.map((c) => (
        <div key={c.key} className="list-row" style={{ alignItems: 'flex-start' }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={c.done} onChange={(e) => void call('/checklist', { key: c.key, done: e.target.checked, note: c.note })} style={{ marginTop: 4 }} />
            <span><b>{c.label}</b>{c.ref ? <span className="small"> · {c.ref}</span> : null}<div className="small">{c.help}</div>{c.done && c.at ? <div className="small">Done {onDate(c.at.slice(0, 10))}</div> : null}</span>
          </label>
        </div>
      ))}</div>
    </section>
  );
}

function Hearings({ m, call }: { m: Matter; call: Call }) {
  const blank = { kind: 'HEARING', eventOn: new Date().toISOString().slice(0, 10), title: '', details: '', setsStatus: '', nextHearing: '', sourceUrl: '' };
  const [f, setF] = useState<typeof blank | null>(null);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => (x ? { ...x, [k]: e.target.value } : x));
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!f) return;
    if (await call('/events', { kind: f.kind, eventOn: f.eventOn, title: f.title, details: f.details || null, setsStatus: f.setsStatus || null, nextHearing: f.nextHearing || null, sourceUrl: f.sourceUrl || null }, 'Added to the public timeline.')) setF(null);
  };
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">Hearings and orders</h2><button className="btn primary" onClick={() => setF(blank)}>Add a hearing or order</button></div>
      <p className="note">This timeline is the public record of the petition and is shared with everyone who follows it. Entries cannot be changed; add a new one to correct.</p>
      {f && (
        <form className="form-grid card" onSubmit={save} style={{ marginBottom: 12 }}>
          <Field id="k" label="What"><select id="k" value={f.kind} onChange={set('kind')}><option value="HEARING">Hearing</option><option value="ORDER">Order</option><option value="FILED">Filing</option><option value="NOTE">Other</option></select></Field>
          <Field id="on" label="On"><input id="on" type="date" value={f.eventOn} onChange={set('eventOn')} /></Field>
          <Field id="t" label="What happened" wide><input id="t" value={f.title} onChange={set('title')} placeholder={f.kind === 'ORDER' ? 'Petition admitted; IRP appointed' : 'Notice issued; reply in two weeks'} /></Field>
          <Field id="nh" label="Next hearing"><input id="nh" type="date" value={f.nextHearing} onChange={set('nextHearing')} /></Field>
          <Field id="st" label="Status after this"><select id="st" value={f.setsStatus} onChange={set('setsStatus')}><option value="">No change</option>{f.kind === 'HEARING' ? <><option value="NOTICE_ISSUED">Notice issued</option><option value="RESERVED">Orders reserved</option></> : f.kind === 'ORDER' ? Object.entries(PETITION_STATUS).filter(([k]) => k !== 'FILED').map(([k, v]) => <option key={k} value={k}>{v}</option>) : null}</select></Field>
          <Field id="d" label="Details" wide><textarea id="d" rows={2} value={f.details} onChange={set('details')} style={{ width: '100%' }} /></Field>
          <Field id="u" label="Link to the order (NCLT site)" wide><input id="u" value={f.sourceUrl} onChange={set('sourceUrl')} placeholder="https://nclt.gov.in/…" /></Field>
          <div className="form-actions"><button className="btn primary" type="submit">Add</button><button className="btn" type="button" onClick={() => setF(null)}>Cancel</button></div>
        </form>
      )}
      {m.events.length === 0 ? <div className="empty">Nothing recorded yet.</div> : (
        <div className="list">{m.events.map((e) => (
          <div key={e.id} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="small">{onDate(e.on)}</span><Chip state="info">{e.kind === 'HEARING' ? 'Hearing' : e.kind === 'ORDER' ? 'Order' : e.kind === 'FILED' ? 'Filing' : 'Note'}</Chip><b>{e.title}</b>
              {e.setsStatus && <span className="chip APPROVED">{PETITION_STATUS[e.setsStatus]}</span>}
            </div>
            {e.details && <div className="small">{e.details}</div>}
            <div className="small">{e.nextHearing ? `Next hearing ${onDate(e.nextHearing)} · ` : ''}recorded by {e.recordedBy}{e.sourceUrl ? <> · <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer">order</a></> : null}</div>
          </div>
        ))}</div>
      )}
    </section>
  );
}

function Notes({ m, call }: { m: Matter; call: Call }) {
  const blank = { kind: 'TASK' as 'NOTE' | 'TASK' | 'DEADLINE', title: '', body: '', dueOn: '' };
  const [f, setF] = useState<typeof blank | null>(null);
  const save = async (e: FormEvent) => { e.preventDefault(); if (!f) return; if (await call('/items', { kind: f.kind, title: f.title, body: f.body || null, dueOn: f.dueOn || null }, 'Saved.')) setF(null); };
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">Notes, tasks and deadlines</h2><button className="btn primary" onClick={() => setF(blank)}>Add</button></div>
      <p className="note">Seen only by your organisation.</p>
      {f && (
        <form className="form-grid card" onSubmit={save} style={{ marginBottom: 12 }}>
          <Field id="k" label="Kind"><select id="k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}><option value="TASK">Task</option><option value="DEADLINE">Deadline</option><option value="NOTE">Note</option></select></Field>
          {f.kind !== 'NOTE' && <Field id="due" label={f.kind === 'DEADLINE' ? 'Date' : 'Due (optional)'}><input id="due" type="date" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} /></Field>}
          <Field id="t" label="Title" wide><input id="t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field id="b" label="Details" wide><textarea id="b" rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} style={{ width: '100%' }} /></Field>
          <div className="form-actions"><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setF(null)}>Cancel</button></div>
        </form>
      )}
      {m.items.length === 0 ? <div className="empty">Nothing yet.</div> : (
        <div className="list">{m.items.map((i) => (
          <div key={i.id} className="list-row" style={{ alignItems: 'flex-start', opacity: i.done ? 0.6 : 1 }}>
            <div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{i.kind !== 'NOTE' && <input type="checkbox" checked={i.done} onChange={(e) => void call(`/items/${i.id}`, { done: e.target.checked })} />}<Chip state="info">{i.kind === 'TASK' ? 'Task' : i.kind === 'DEADLINE' ? 'Deadline' : 'Note'}</Chip><b>{i.title}</b>{i.dueOn && <span className="small">· {onDate(i.dueOn)}</span>}</div>
              {i.body && <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{i.body}</div>}
              <div className="small">by {i.by}</div>
            </div>
          </div>
        ))}</div>
      )}
    </section>
  );
}

function CaseLaw({ m, call }: { m: Matter; call: Call }) {
  const [picking, setPicking] = useState<string[] | null>(null);
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">Case law</h2><button className="btn primary" onClick={() => setPicking(m.issues)}>Points of law</button></div>
      <p className="note">Orders matched to the points of law your side marks as live. Unconfirmed tags were suggested from the order&apos;s words: read the order before relying on it.</p>
      {picking && (
        <div className="card" style={{ marginBottom: 12 }}>
          <div style={{ columns: 2, columnGap: 18 }}>{m.allIssues.map((i) => (
            <label key={i.key} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', breakInside: 'avoid', marginBottom: 4 }}><input type="checkbox" checked={picking.includes(i.key)} onChange={(e) => setPicking(e.target.checked ? [...picking, i.key] : picking.filter((k) => k !== i.key))} /><span>{i.label}</span></label>
          ))}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button className="btn primary" onClick={() => void call('/issues', { issues: picking }, 'Points of law saved.').then((ok) => ok && setPicking(null))}>Save</button><button className="btn" onClick={() => setPicking(null)}>Cancel</button></div>
        </div>
      )}
      {m.caseLaw.length === 0 && !picking && <div className="empty">No points of law marked yet.</div>}
      {m.caseLaw.map((g) => (
        <div key={g.key} className="card" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><h3 style={{ margin: 0 }}>{g.label}</h3><span className="note">{g.sections.length ? `s. ${g.sections.join(', ')} · ` : ''}{g.total.toLocaleString('en-IN')} order(s)</span></div>
          {g.orders.length === 0 ? <p className="note">No orders tagged with this point yet; tags appear as the library reads each order.</p> : (
            <div className="list">{g.orders.map((o) => (
              <div key={o.id} className="list-row" style={{ display: 'block' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Chip state="info">{o.forumLabel}</Chip><span className="small">{onDate(o.orderDate)}</span><b>{o.subject.replace(/^in the matter of\s+/i, '')}</b>{o.remarks && <span className="small">{o.remarks}</span>}<span className={`chip ${o.issuesVerified ? 'APPROVED' : 'PROPOSED'}`}>{o.issuesVerified ? 'confirmed' : 'suggested'}</span></div>
                {o.headnote && <div className="small">{o.headnote}</div>}
                <div style={{ marginTop: 4 }}><a className="small" href={`/caselaw/view/${o.id}`} target="_blank" rel="noopener noreferrer">Open the order</a></div>
              </div>
            ))}</div>
          )}
        </div>
      ))}
    </section>
  );
}

/** Advocates added to this file (each an extra seat on the subscription). */
function Advocates({ m, call }: { m: Matter; call: Call }) {
  const [f, setF] = useState<{ email: string; name: string } | null>(null);
  const seats = m.seats ?? [];
  return (
    <div className="note" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
      <b>Advocates on this file:</b>
      {seats.length === 0 ? <span>none</span> : seats.map((x) => (
        <span key={x.id} className="chip info">{x.advocate}{x.firm ? ` · ${x.firm}` : ''} <button className="linkbtn" onClick={() => void call(`/advocates/${x.id}/remove`, {}, 'Advocate removed from this file.')}>remove</button></span>
      ))}
      {!f && <button className="btn" onClick={() => setF({ email: '', name: '' })}>Add advocate</button>}
      {f && (
        <form style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); void call('/advocates', { email: f.email, ...(f.name ? { name: f.name } : {}) }, 'Advocate added. Their firm can now work in this file.').then((ok) => ok && setF(null)); }}>
          <input placeholder="Advocate's email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <input placeholder="Name (if new to the portal)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <button className="btn primary" type="submit">Add</button><button className="btn" type="button" onClick={() => setF(null)}>Cancel</button>
          <span className="small">Each advocate added is an additional seat on your subscription.</span>
        </form>
      )}
    </div>
  );
}

