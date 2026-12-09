'use client';

import { useEffect, useState } from 'react';
import { CaseApi } from '../../lib/case-api';
import { CalendarItem, CaseOverview } from '../../lib/types';
import { onDate } from '../ui';

interface Tile { key: string; title: string; line: string; count?: number | null; alert?: boolean }

/** A short landing page for a suspended director: a line of status and one tile per section. */
export function DirectorHome({ api, data, go, roomPending }: { api: CaseApi; data: CaseOverview; go: (tab: string) => void; roomPending: number }) {
  const [next, setNext] = useState<CalendarItem | null | undefined>(undefined);
  const [concerns, setConcerns] = useState<number | null>(null);
  useEffect(() => {
    api.get<CalendarItem[]>('/calendar').then((items) => setNext(items.filter((i) => new Date(i.startsAt).getTime() >= Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null)).catch(() => setNext(null));
    api.get<{ transactions: unknown[] }>('/director').then((d) => setConcerns(d.transactions.length)).catch(() => setConcerns(null));
  }, [api]);

  const tiles: Tile[] = [
    { key: 'position', title: 'My position', line: 'Your rights, risks and defence; transactions the RP has raised with you; your private notes.', count: concerns, alert: !!concerns },
    { key: 'coc', title: 'CoC meetings', line: 'Notices, agenda and minutes of the meetings you attend.' },
    { key: 'calendar', title: 'Hearings and dates', line: next ? `Next: ${next.title} on ${onDate(next.startsAt)}` : 'NCLT hearings and other dates in the process.' },
    { key: 'process', title: 'Progress', line: 'Where the process stands: claims, resolution plans, timelines.' },
    { key: 'documents', title: 'Documents', line: roomPending > 0 ? `${roomPending} shared with you for review in the directors' room.` : "Case papers, and the directors' room to share with other directors and advocates.", count: roomPending || null, alert: roomPending > 0 },
    { key: 'directory', title: 'Contacts', line: 'RP and office, directors, creditors and advocates; your own details.' },
  ];
  return (
    <section className="view dir-home">
      <p className="dir-status">
        {data.actingAs.party ?? 'Suspended director'} · {data.case.status === 'ACTIVE' ? 'CIRP in progress' : `Case ${data.case.status.toLowerCase()}`}
        {data.case.processDay !== null ? ` · day ${data.case.processDay}` : ''}
      </p>
      <div className="tile-grid">
        {tiles.map((t) => (
          <button key={t.key} className={`tile${t.alert ? ' alert' : ''}`} onClick={() => go(t.key)}>
            <span className="tile-title">{t.title}{t.count ? <span className="badge">{t.count}</span> : null}</span>
            <span className="tile-line">{t.line}</span>
          </button>
        ))}
      </div>
      <p className="note">More: <button className="linkbtn" onClick={() => go('overview')}>Case details</button> · <button className="linkbtn" onClick={() => go('corporate')}>The company</button> · <button className="linkbtn" onClick={() => go('people')}>Who is who</button></p>
    </section>
  );
}
