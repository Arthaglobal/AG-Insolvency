'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { CaseOverview } from '../../lib/types';
import { Chip, ErrorBanner, useToast } from '../ui';

interface Rights { maker: string[]; checker: string[]; download: boolean }
interface Member { assignmentId: string; userId: string; name: string; email: string; capacity: string; appointed: boolean; duty: string | null; title: string | null; customised: boolean; rights: Rights; isMe: boolean }
interface Team {
  practice: string; rpMayCheck: boolean; areas: { area: string; label: string; checkable: boolean }[]; members: Member[];
  available: { userId: string; name: string; email: string; duty: string; title: string | null }[]; gaps: { area: string; label: string }[];
}

const DUTY: Record<string, string> = { MAKER: 'Maker seat', CHECKER: 'Checker seat', BOTH: 'Maker and checker seat', NONE: 'View-only seat' };

/**
 * Case team set-up (AGCSCM's maker/checker pattern): the appointed professional picks people from the
 * practice and ticks, area by area, who prepares and who checks. The professional approves and never
 * prepares CoC papers or accounts.
 */
export function TeamTab({ api, data }: { api: CaseApi; data: CaseOverview }) {
  const toast = useToast();
  const [t, setT] = useState<Team | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [reason, setReason] = useState('');
  const editable = ['IRP', 'RP', 'LIQUIDATOR'].includes(data.actingAs.capacity) && data.case.status === 'ACTIVE';

  const load = useCallback(() => { api.get<Team>('/team').then(setT).catch((e) => setError(errorMessage(e))); }, [api]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); try { await fn(); toast(done); load(); } catch (e) { setError(errorMessage(e)); } };

  const toggle = (m: Member, kind: 'maker' | 'checker', area: string) => {
    const next: Rights = { ...m.rights, [kind]: m.rights[kind].includes(area) ? m.rights[kind].filter((a) => a !== area) : [...m.rights[kind], area] };
    void run(() => api.put(`/team/${m.assignmentId}/rights`, next), 'Rights updated.');
  };

  if (!t) return <section className="view"><ErrorBanner message={error} />{!error && <p className="note">Loading…</p>}</section>;
  return (
    <section className="view">
      <ErrorBanner message={error} />
      <div className="view-head"><h2 className="title">Case team</h2><span className="note">{t.practice}</span></div>
      <div className="note">A <b>maker</b> prepares; a <b>checker</b> (someone else) checks; the appointed professional <b>approves</b>. Rights here never go beyond a person&apos;s seat in the practice, which the practice&apos;s administrator sets under Practice staff.</div>
      {t.gaps.length > 0 && <div className="banner warn">Nobody else checks: {t.gaps.map((g) => g.label).join('; ')}. Entries prepared there cannot be sent for checking until someone has checker rights in that area.</div>}

      <div className="cards" style={{ marginTop: 12 }}>
        {t.members.map((m) => (
          <div key={m.assignmentId} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <div><h4>{m.name}{m.isMe ? ' (you)' : ''}</h4><div className="note">{m.email}{m.title ? ` · ${m.title}` : ''}</div></div>
              <Chip state={m.appointed ? 'ACTIVE' : 'info'}>{m.appointed ? m.capacity : DUTY[m.duty ?? ''] ?? 'Team member'}</Chip>
            </div>
            {m.appointed ? (
              <div className="note">Approves the creditor register, notices, minutes, forms and costs. Prepares only case set-up items.{t.rpMayCheck ? ' May also check on this case (one-person setting).' : ''}</div>
            ) : (
              <div className="rights-grid">
                <span className="hd">Area</span><span className="hd">Makes</span><span className="hd">Checks</span>
                {t.areas.map((a) => (
                  <RightsRow key={a.area} a={a} m={m} editable={editable} onToggle={toggle} />
                ))}
              </div>
            )}
            {!m.appointed && editable && <div><button className="btn danger" onClick={() => void run(() => api.post(`/team/${m.assignmentId}/remove`), 'Removed from the case team.')}>Remove from case</button></div>}
          </div>
        ))}
      </div>

      {editable && (
        <div className="card" style={{ marginTop: 14 }}>
          <h4>Add someone from the practice</h4>
          {t.available.length === 0 ? <div className="note">Everyone on the practice&apos;s staff is already on this case. New staff are added by the practice&apos;s administrator.</div> : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose…</option>{t.available.map((p) => <option key={p.userId} value={p.userId}>{p.name} — {DUTY[p.duty]}{p.title ? `, ${p.title}` : ''}</option>)}</select>
              <button className="btn primary" disabled={!pick} onClick={() => void run(() => api.post('/team', { userId: pick }).then(() => setPick('')), 'Added to the case team. Set their rights above.')}>Add to case</button>
            </div>
          )}
          <h4 style={{ marginTop: 10 }}>One-person setting</h4>
          <div className="note">Off by default. When on, you may also check entries on this case before approving them (for a practice with nobody else to check). Every change is recorded in the audit trail with your reason.</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" style={{ minWidth: 260 }} />
            <button className="btn" disabled={reason.trim().length < 3} onClick={() => void run(() => api.post('/team/one-person', { rpMayCheck: !t.rpMayCheck, reason }).then(() => setReason('')), t.rpMayCheck ? 'One-person setting turned off.' : 'One-person setting turned on.')}>{t.rpMayCheck ? 'Turn off' : 'Turn on'}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function RightsRow({ a, m, editable, onToggle }: { a: { area: string; label: string; checkable: boolean }; m: Member; editable: boolean; onToggle: (m: Member, kind: 'maker' | 'checker', area: string) => void }) {
  const canMake = m.duty !== 'CHECKER' && m.duty !== 'NONE';
  const canCheck = a.checkable && m.duty !== 'MAKER' && m.duty !== 'NONE';
  return (
    <>
      <span>{a.label}</span>
      <input type="checkbox" aria-label={`${m.name} makes ${a.label}`} checked={m.rights.maker.includes(a.area)} disabled={!editable || !canMake} onChange={() => onToggle(m, 'maker', a.area)} />
      {a.checkable ? <input type="checkbox" aria-label={`${m.name} checks ${a.label}`} checked={m.rights.checker.includes(a.area)} disabled={!editable || !canCheck} onChange={() => onToggle(m, 'checker', a.area)} /> : <span className="note">—</span>}
    </>
  );
}
