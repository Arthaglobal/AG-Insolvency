'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { datesIn } from '../../lib/format';
import { ErrorBanner, onDate, useToast } from '../ui';

interface OrderRow { on: string; summary: string; lastDay: string; condonableTo: string; daysLeft: number; state: string }
interface Row {
  id: string; forum: string; bench: string | null; docketRaw: string; kind: string; filedOn: string | null; filedBy: string | null; respondents: { id: string; name: string; namesMe: boolean }[];
  namesMe: boolean; prayer: string | null; reliefLabels: string[]; statusLabel: string; status: string; nextHearingOn: string | null; nextItemNo: string | null; hearingFrom: string | null; replyDueOn: string | null; orderDates: OrderRow[];
}
interface Alert { kind: string; proceedingId: string; seq: number; on: string; title: string; text: string; dueOn: string | null; daysLeft: number | null; namesMe: boolean; urgent: boolean; acknowledgedAt: string | null }
interface Data { today: string; director: string; rows: Row[]; alerts: Alert[]; note: string }

const left = (n: number | null) => (n === null ? '' : n > 0 ? `${n} days left` : n === 0 ? 'today' : `${-n} days ago`);

/**
 * NCLT listing and IAs for a suspended director: alerts first (an IA that names them, orders with the
 * s.61 appeal dates, reply dates, hearings within 14 days), then the register of every proceeding.
 */
export function NcltTab({ api }: { api: CaseApi }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const load = useCallback(() => { api.get<Data>('/director/nclt').then(setD).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const ack = async (a: Alert) => {
    try { await api.post('/director/nclt/alerts/acknowledge', { kind: a.kind, proceedingId: a.proceedingId, seq: a.seq }); toast('Acknowledged.'); load(); } catch (e) { setError(errorMessage(e)); }
  };

  if (!d) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  const open = d.alerts.filter((a) => !a.acknowledgedAt);
  const alerts = showAll ? d.alerts : open;
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <h2 style={{ marginTop: 0 }}>NCLT listing and applications</h2>
      <p className="note">{d.note}</p>

      <div className="view-head"><h3>Alerts{open.length ? ` (${open.length} new)` : ''}</h3><button className="linkbtn" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show new only' : `Show all (${d.alerts.length})`}</button></div>
      {alerts.length === 0 ? <div className="empty">No new alerts.</div> : (
        <div className="list">{alerts.map((a) => (
          <div key={`${a.kind}|${a.proceedingId}|${a.seq}`} className={`list-row${a.urgent ? ' alert' : ''}`} style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {a.namesMe && <span className="chip REJECTED">Names you</span>}
              <b>{datesIn(a.title)}</b>
              {a.dueOn && <span className={`chip ${a.urgent ? 'late' : 'info'}`}>{onDate(a.dueOn)} · {left(a.daysLeft)}</span>}
            </div>
            <div className="small">{datesIn(a.text)}</div>
            {a.acknowledgedAt ? <div className="small">Acknowledged {onDate(a.acknowledgedAt)}</div> : <button className="linkbtn" onClick={() => ack(a)}>Acknowledge</button>}
          </div>
        ))}</div>
      )}

      <h3>Register</h3>
      {d.rows.length === 0 ? <div className="empty">No proceedings recorded yet.</div> : (
        <div className="list">{d.rows.map((r) => (
          <div key={r.id} className="card" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <b>{r.kind}</b><span className="mono">{r.docketRaw}</span><span className="small">{r.forum.replace('_', ' ')}{r.bench ? `, ${r.bench}` : ''}</span>
              <span className={`chip ${['PENDING', 'RESERVED'].includes(r.status) ? 'PENDING' : 'APPROVED'}`}>{r.statusLabel}</span>
              {r.namesMe && <span className="chip REJECTED">Names you</span>}
            </div>
            <div className="small">
              {r.filedOn ? `Filed ${onDate(r.filedOn)}` : 'Filing date not recorded'}{r.filedBy ? ` by ${r.filedBy}` : ''}
              {r.respondents.length ? <> · against {r.respondents.map((x, i) => <span key={x.id}>{i ? ', ' : ''}{x.namesMe ? <b>{x.name} (you)</b> : x.name}</span>)}</> : null}
            </div>
            {r.reliefLabels.length > 0 && <div className="small">Relief under {r.reliefLabels.join('; ')}</div>}
            {r.prayer && <div className="small">Prayer: {r.prayer}</div>}
            <div className="small">
              Next date: {r.nextHearingOn ? `${onDate(r.nextHearingOn)}${r.nextItemNo ? `, item ${r.nextItemNo}` : ''}${r.hearingFrom === 'calendar' ? ' (from the calendar)' : ''}` : 'not recorded'}
              {r.replyDueOn ? ` · reply due ${onDate(r.replyDueOn)}` : ''}
            </div>
            {r.orderDates.map((o, i) => (
              <div key={i} className="small" style={{ marginTop: 4 }}>Order of {onDate(o.on)}: {o.summary} <span className={`chip ${o.state === 'OPEN' ? 'info' : 'DRAFT'}`}>Appeal by {onDate(o.lastDay)} ({o.state === 'OPEN' ? left(o.daysLeft) : o.state === 'CONDONATION_ONLY' ? `only with condonation, to ${onDate(o.condonableTo)}` : 'time passed'})</span></div>
            ))}
          </div>
        ))}</div>
      )}
    </section>
  );
}
