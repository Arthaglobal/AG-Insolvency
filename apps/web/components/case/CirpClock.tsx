'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { Drawer, ErrorBanner, Field, onDate, useToast } from '../ui';

interface Clock { label: string; startsOn: string; endsOn: string; days: number; orderRef: string | null }
interface Timeline {
  available: boolean; reason?: string; today?: string; commencement?: string; clocks?: Clock[]; excludedDays?: number; endsOn?: string; outerLimitOn?: string;
  daysLeft?: number; dayNo?: number; totalDays?: number; warnings?: string[]; current?: Clock & { index: number; daysLeft: number };
  entries: { id: string; kind: string; days: number; orderRef: string; orderDate: string }[];
}

/**
 * The CIRP clock in the top-right corner of the case: days left of the current period (180 days, or the
 * extension in force). Each extension ordered by the Adjudicating Authority opens a new clock; the earlier
 * ones stay underneath. Everyone on the case sees it; the team records orders.
 */
export function CirpClock({ api, canEdit }: { api: CaseApi; canEdit: boolean }) {
  const toast = useToast();
  const [t, setT] = useState<Timeline | null>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [f, setF] = useState({ kind: 'EXTENSION', days: '90', orderRef: '', orderDate: '' });

  const load = useCallback(() => { api.get<Timeline>('/timeline').then(setT).catch(() => setT(null)); }, [api]);
  useEffect(load, [load]);

  if (!t) return null;
  if (!t.available) {
    return <div className="clock clock-off" title={t.reason}><span className="clock-label">CIRP clock</span><span className="clock-sub">{t.reason}</span></div>;
  }
  const cur = t.current!;
  const tone = cur.daysLeft < 0 ? 'over' : cur.daysLeft <= 15 ? 'urgent' : cur.daysLeft <= 45 ? 'warn' : 'ok';
  const pct = Math.max(0, Math.min(100, Math.round(((cur.days - Math.max(0, cur.daysLeft)) / cur.days) * 100)));

  const save = async (e: FormEvent) => {
    e.preventDefault(); setFe({}); setError(null);
    try {
      await api.post('/timeline', { kind: f.kind, days: Number(f.days), orderRef: f.orderRef, orderDate: f.orderDate });
      toast(f.kind === 'EXTENSION' ? 'Extension recorded. A new clock has started.' : 'Excluded period recorded.');
      setAdding(false); setF({ kind: 'EXTENSION', days: '90', orderRef: '', orderDate: '' }); load();
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFe(err.fieldErrors()); }
  };

  return (
    <>
      <button className={`clock ${tone}`} onClick={() => setOpen(true)} title="CIRP time line: click for the periods and orders" aria-label={`CIRP clock: ${cur.daysLeft} days left of ${cur.label}`}>
        <span className="clock-label">{cur.label}</span>
        <span className="clock-days"><b>{cur.daysLeft < 0 ? `${-cur.daysLeft}` : cur.daysLeft}</b> {cur.daysLeft < 0 ? 'days over' : cur.daysLeft === 1 ? 'day left' : 'days left'}</span>
        <span className="clock-bar"><span style={{ width: `${pct}%` }} /></span>
        <span className="clock-sub">Ends {onDate(cur.endsOn)}</span>
        {cur.index > 0 && <span className="clock-past">{t.clocks!.slice(0, cur.index).map((c) => <span key={c.label}>{c.label} · ended {onDate(c.endsOn)}</span>)}</span>}
        <span className="clock-sub">Day {Math.max(0, t.dayNo!)} of {t.totalDays} · outer limit 330 ({onDate(t.outerLimitOn!)})</span>
      </button>
      {open && (
        <Drawer title="CIRP time line" kicker={`Commenced ${onDate(t.commencement!)} · outer limit ${onDate(t.outerLimitOn!)}`} onClose={() => { setOpen(false); setAdding(false); }}>
          <ErrorBanner message={error} />
          {t.warnings!.map((w) => <div key={w} className="banner warn">{w}</div>)}
          <div className="clock-stack">
            {[...t.clocks!].reverse().map((c, i) => {
              const idx = t.clocks!.length - 1 - i;
              const isCur = idx === cur.index;
              return (
                <div key={c.label} className={`card clock-card ${isCur ? 'current' : idx < cur.index ? 'past' : 'future'}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><h4>{c.label}</h4>{isCur && <span className="chip info">running</span>}{idx < cur.index && <span className="chip SUPERSEDED">ended</span>}</div>
                  <div className="note">{onDate(c.startsOn)} → {onDate(c.endsOn)} · {c.days} days{c.orderRef ? <> · <span className="mono">{c.orderRef}</span></> : null}</div>
                  {isCur && <div className="note"><b>{cur.daysLeft}</b> days left as on {onDate(t.today!)}</div>}
                </div>
              );
            })}
          </div>
          {t.excludedDays! > 0 && <p className="note">Excluded by order: {t.excludedDays} days (the end date moves out by as much).</p>}
          <p className="note">180 days counted from the day after the commencement date (s.12; day 180 = ICD + 180), extendable once by up to 90 days on a 66% CoC decision, within an outer limit of 330 days (ICD + 330). Each extension starts a new clock; earlier ones stay, greyed. Excluded periods move the end dates out.</p>
          {canEdit && !adding && <button className="btn primary" onClick={() => setAdding(true)}>Record an order (extension or excluded period)</button>}
          {adding && (
            <form onSubmit={save} className="form">
              <Field id="kind" label="What the order does"><select id="kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="EXTENSION">Extends the CIRP (a new clock starts)</option><option value="EXCLUSION">Excludes a period (the end moves out)</option></select></Field>
              <Field id="days" label="Days" error={fe.days}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {['30', '60', '90'].map((d) => <button type="button" key={d} className="chipbtn" aria-pressed={f.days === d} onClick={() => setF({ ...f, days: d })}>{d}</button>)}
                  <input id="days" type="number" min={1} max={365} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} style={{ width: 90 }} />
                </div>
              </Field>
              <Field id="orderRef" label="Order (IA number, bench, date)" error={fe.orderRef} wide><input id="orderRef" value={f.orderRef} onChange={(e) => setF({ ...f, orderRef: e.target.value })} placeholder="IA No. …/2027 in CP (IB) …, NCLT Hyderabad, order dated …" /></Field>
              <Field id="orderDate" label="Date of the order" error={fe.orderDate}><input id="orderDate" type="date" value={f.orderDate} onChange={(e) => setF({ ...f, orderDate: e.target.value })} /></Field>
              <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="submit">Record</button><button className="btn" type="button" onClick={() => setAdding(false)}>Cancel</button></div>
            </form>
          )}
          {t.entries.length > 0 && (
            <>
              <h4 style={{ margin: '14px 0 6px' }}>Orders recorded</h4>
              <div className="list">{t.entries.map((e) => <div key={e.id} className="list-row"><span className="chip info">{e.kind === 'EXTENSION' ? 'Extension' : 'Excluded'}</span> {e.days} days · <span className="mono">{e.orderRef}</span> · {onDate(e.orderDate)}</div>)}</div>
            </>
          )}
        </Drawer>
      )}
    </>
  );
}
