'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { ErrorBanner, Field, useToast, when } from '../ui';
import { LodgedView, VIEW_STATUS } from './ComplianceTab';
import { DirectorRecords } from './DirectorRecords';
import { MarketingRounds } from './MarketingTab';

/** Views and objections lodged by directors for the minutes; the RP records whether each is minuted. */
function LodgedViews({ api, canDecide }: { api: CaseApi; canDecide: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<LodgedView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ id: string; status: string; minutesVersionId: string; note: string } | null>(null);
  const load = useCallback(() => { api.get<LodgedView[]>('/director-views').then(setRows).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const decide = async () => {
    if (!deciding) return; setError(null);
    try { await api.post(`/director-views/${deciding.id}/decide`, { status: deciding.status, minutesVersionId: deciding.minutesVersionId || null, note: deciding.note || null }); toast('Recorded. The director sees it.'); setDeciding(null); load(); } catch (e) { setError(errorMessage(e)); }
  };
  return (
    <div className="card">
      <h3 className="title">Views lodged for the minutes</h3>
      <ErrorBanner message={error} />
      {!rows ? <p className="note">Loading…</p> : rows.length === 0 ? <div className="empty">No director has lodged a view.</div> : (
        <div className="list">{rows.map((v) => (
          <div key={v.id} className="list-row" style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><b>{v.director}</b><span>{v.meeting}{v.agendaSeq ? `, item ${v.agendaSeq}` : ''}</span><span className={`chip ${VIEW_STATUS[v.status]?.[1]}`}>{VIEW_STATUS[v.status]?.[0]}</span><span className="small">{when(v.lodgedAt)}</span></div>
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{v.body}</div>
            {v.status !== 'LODGED' ? <div className="small">{v.minutesVersion ? `Minutes version ${v.minutesVersion}. ` : ''}{v.rpNote}</div> : canDecide && (
              deciding?.id === v.id ? (
                <div className="form" style={{ marginTop: 6 }}>
                  <Field id={`ds-${v.id}`} label="Is it in the minutes?"><select id={`ds-${v.id}`} value={deciding.status} onChange={(e) => setDeciding({ ...deciding, status: e.target.value })}><option value="MINUTED">Yes, recorded</option><option value="NOT_MINUTED">No</option></select></Field>
                  {deciding.status === 'MINUTED' && <Field id={`dv-${v.id}`} label="Minutes version"><select id={`dv-${v.id}`} value={deciding.minutesVersionId} onChange={(e) => setDeciding({ ...deciding, minutesVersionId: e.target.value })}><option value="">— choose —</option>{v.minutes.map((m) => <option key={m.id} value={m.id}>Version {m.versionNo} ({m.status.toLowerCase()})</option>)}</select></Field>}
                  <Field id={`dn-${v.id}`} label={deciding.status === 'MINUTED' ? 'Where (item, paragraph)' : 'Why not'}><input id={`dn-${v.id}`} value={deciding.note} onChange={(e) => setDeciding({ ...deciding, note: e.target.value })} /></Field>
                  <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" onClick={decide}>Record</button><button className="btn" onClick={() => setDeciding(null)}>Cancel</button></div>
                </div>
              ) : <button className="linkbtn" onClick={() => setDeciding({ id: v.id, status: 'MINUTED', minutesVersionId: '', note: '' })}>Record whether it is minuted</button>
            )}
          </div>
        ))}</div>
      )}
    </div>
  );
}

/**
 * The team's side of the suspended directors' view: what directors have lodged, and what the team
 * records for them to see (marketing milestones, hand-over acknowledgements, queries).
 */
export function DirectorsTeamTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const canDecide = data.actingAs.isAppointed || (data.actingAs.capacity === 'COORDINATOR' && (data.actingAs.rights?.maker ?? []).includes('MINUTES'));
  const canKeep = data.actingAs.isAppointed || (data.actingAs.rights?.maker ?? []).includes('CASE');
  return (
    <section className="view">
      <h2 style={{ marginTop: 0 }}>Suspended directors</h2>
      <p className="note">What directors lodge with you, and what they see of the process. Directors never see valuations, plan contents or bid terms (reg. 35(2)).</p>
      <DirectorRecords api={api} canEdit={canKeep && data.case.status === 'ACTIVE'} />
      <LodgedViews api={api} canDecide={canDecide} />
      <MarketingRounds api={api} canEdit={canKeep && data.case.status === 'ACTIVE'} />
    </section>
  );
}
