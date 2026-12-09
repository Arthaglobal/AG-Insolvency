'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { AUDIENCE_LABEL, CalendarItem, CaseOverview, EVENT_TYPE_LABEL } from '../../lib/types';
import { Chip, Drawer, ErrorBanner, Field, useToast, when } from '../ui';

/** datetime-local value (IST) → ISO with +05:30. */
const istIso = (local: string) => (local ? `${local}:00+05:30` : '');

/** SC-04: CoC meetings, hearings and deadlines with verification state; rescheduling keeps history. */
export function CalendarTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const caps = data.actingAs.capabilities;
  const active = data.case.status === 'ACTIVE';
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [verifying, setVerifying] = useState<CalendarItem | null>(null);
  const [moving, setMoving] = useState<CalendarItem | null>(null);
  const blank = { type: 'COC_MEETING', title: '', startsAt: '', endsAt: '', audience: 'PARTICIPANTS', partyId: '', proceedingId: '', officialUrl: '', providerUrl: '', itemNo: '', source: '' };
  const [f, setF] = useState(blank);
  const [v, setV] = useState({ to: 'VERIFIED', source: '', officialUrl: '' });
  const [m, setM] = useState({ startsAt: '', endsAt: '', officialUrl: '', providerUrl: '', itemNo: '', source: '' });

  const load = useCallback(() => {
    api.get<CalendarItem[]>(`/calendar${history ? '?history=1' : ''}`).then(setItems).catch((e) => setError(errorMessage(e)));
  }, [api, history]);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null); setFe({});
    try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError) setFe(e.fieldErrors()); return false; }
  };
  const orNull = (s: string) => s || null;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.post('/calendar', {
      type: f.type, title: f.title, startsAt: istIso(f.startsAt), endsAt: f.endsAt ? istIso(f.endsAt) : null, audience: f.audience,
      partyId: orNull(f.partyId), proceedingId: orNull(f.proceedingId), officialUrl: orNull(f.officialUrl), providerUrl: orNull(f.providerUrl), itemNo: orNull(f.itemNo), source: orNull(f.source),
    }), 'Event added. It shows as "not yet verified" until someone checks it.');
    if (ok) { setAdding(false); setF(blank); }
  };

  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head">
        <h2 className="title">Calendar</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label className="small"><input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /> Show rescheduled</label>
          {caps.includes('CALENDAR_EDIT') && active && <button className="btn primary" onClick={() => setAdding(true)}>Add event</button>}
        </div>
      </div>
      {items === null ? <p className="note">Loading…</p> : items.length === 0 ? <div className="empty">No events.</div> : (
        <div className="list">
          {items.map((x) => (
            <div key={x.id} className="list-row">
              <div>
                <div><b>{x.title}</b> <span className="small">· {EVENT_TYPE_LABEL[x.type]}{x.itemNo ? ` · item ${x.itemNo}` : ''} · {AUDIENCE_LABEL[x.audience]}</span></div>
                <div className="small">{when(x.startsAt)}{x.proceeding ? ` · ${x.proceeding.forum} ${x.proceeding.bench ?? ''} ${x.proceeding.docketRaw}` : ''}{x.source ? ` · source: ${x.source}` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Chip state={x.state}>{x.stateLabel}</Chip>
                {x.join.kind === 'OPEN'
                  ? <a className="btn" href={x.join.url} target="_blank" rel="noopener noreferrer" title="Opens the link only; it does not record attendance.">{x.join.official ? 'Open official link' : 'Join meeting'}</a>
                  : <span className="small">{x.join.reason}</span>}
                {active && caps.includes('HEARING_VERIFY') && !['CANCELLED', 'SUPERSEDED'].includes(x.state) && <button className="linkbtn" onClick={() => { setVerifying(x); setV({ to: 'VERIFIED', source: '', officialUrl: x.officialUrl ?? '' }); }}>Verify</button>}
                {active && caps.includes('CALENDAR_EDIT') && !['CANCELLED', 'SUPERSEDED'].includes(x.state) && (
                  <>
                    <button className="linkbtn" onClick={() => { setMoving(x); setM({ startsAt: '', endsAt: '', officialUrl: x.officialUrl ?? '', providerUrl: '', itemNo: x.itemNo ?? '', source: '' }); }}>Reschedule</button>
                    <button className="linkbtn" onClick={() => { const reason = window.prompt('Why is this event cancelled?'); if (reason) void run(() => api.post(`/calendar/${x.id}/cancel`, { reason }), 'Event cancelled.'); }}>Cancel</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <Drawer title="Add an event" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="form-grid">
            <Field id="et" label="Type"><select id="et" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(EVENT_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field id="en" label="Title" error={fe.title}><input id="en" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="es" label="Starts (IST)" error={fe.startsAt}><input id="es" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
            <Field id="ee" label="Ends (IST, optional)"><input id="ee" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
            <Field id="ea" label="Who sees it"><select id="ea" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>{Object.entries(AUDIENCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {f.audience === 'PARTY' && <Field id="ep" label="Party"><select id="ep" value={f.partyId} onChange={(e) => setF({ ...f, partyId: e.target.value })}><option value="">Choose…</option>{data.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
            {f.type === 'TRIBUNAL_HEARING' && (
              <>
                <Field id="epr" label="Proceeding"><select id="epr" value={f.proceedingId} onChange={(e) => setF({ ...f, proceedingId: e.target.value })}><option value="">—</option>{data.proceedings.map((p) => <option key={p.id} value={p.id}>{p.forum} {p.docketRaw}</option>)}</select></Field>
                <Field id="ei" label="Item number"><input id="ei" value={f.itemNo} onChange={(e) => setF({ ...f, itemNo: e.target.value })} /></Field>
                <Field id="eo" label="Official link (tribunal website)"><input id="eo" value={f.officialUrl} onChange={(e) => setF({ ...f, officialUrl: e.target.value })} placeholder="https://nclt.gov.in/…" /></Field>
              </>
            )}
            {f.type !== 'TRIBUNAL_HEARING' && <Field id="ev" label="Meeting link (Zoom, Teams…)"><input id="ev" value={f.providerUrl} onChange={(e) => setF({ ...f, providerUrl: e.target.value })} /></Field>}
            <Field id="esrc" label="Source (cause list, notice…)"><input id="esrc" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
            <div className="note">A link that works does not mean notice has been given. Events show as &quot;not yet verified&quot; until checked.</div>
            <div className="form-actions"><button className="btn primary">Add</button></div>
          </form>
        </Drawer>
      )}

      {verifying && (
        <Drawer title="Verify the event" kicker={verifying.title} onClose={() => setVerifying(null)}>
          <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post(`/calendar/${verifying.id}/verify`, { to: v.to, source: v.source, officialUrl: v.officialUrl || null }), 'Verification recorded.')) setVerifying(null); }}>
            <Field id="vt" label="Outcome"><select id="vt" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })}><option value="VERIFIED">Verified</option><option value="LINK_UNAVAILABLE">Verified – link not yet available</option><option value="PHYSICAL_ONLY">Verified – in person only</option></select></Field>
            <Field id="vs" label="Checked against (e.g. cause list of 10-12-2026)" error={fe.source}><input id="vs" value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} /></Field>
            {verifying.type === 'TRIBUNAL_HEARING' && <Field id="vo" label="Official link"><input id="vo" value={v.officialUrl} onChange={(e) => setV({ ...v, officialUrl: e.target.value })} /></Field>}
            <div className="form-actions"><button className="btn primary">Record</button></div>
          </form>
        </Drawer>
      )}

      {moving && (
        <Drawer title="Reschedule" kicker={moving.title} onClose={() => setMoving(null)}>
          <form className="form-grid" onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api.post(`/calendar/${moving.id}/reschedule`, { startsAt: istIso(m.startsAt), endsAt: m.endsAt ? istIso(m.endsAt) : null, officialUrl: m.officialUrl || null, providerUrl: m.providerUrl || null, itemNo: m.itemNo || null, source: m.source }), 'Rescheduled. The earlier date is kept in the history.')) setMoving(null);
          }}>
            <Field id="ms" label="New start (IST)" error={fe.startsAt}><input id="ms" type="datetime-local" value={m.startsAt} onChange={(e) => setM({ ...m, startsAt: e.target.value })} /></Field>
            <Field id="me" label="New end (optional)"><input id="me" type="datetime-local" value={m.endsAt} onChange={(e) => setM({ ...m, endsAt: e.target.value })} /></Field>
            {moving.type === 'TRIBUNAL_HEARING'
              ? <><Field id="mo" label="Official link"><input id="mo" value={m.officialUrl} onChange={(e) => setM({ ...m, officialUrl: e.target.value })} /></Field><Field id="mi" label="Item number"><input id="mi" value={m.itemNo} onChange={(e) => setM({ ...m, itemNo: e.target.value })} /></Field></>
              : <Field id="mp" label="Meeting link"><input id="mp" value={m.providerUrl} onChange={(e) => setM({ ...m, providerUrl: e.target.value })} /></Field>}
            <Field id="msrc" label="Source of the change" error={fe.source}><input id="msrc" value={m.source} onChange={(e) => setM({ ...m, source: e.target.value })} /></Field>
            <div className="form-actions"><button className="btn primary">Reschedule</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
