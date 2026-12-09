'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Chip, Drawer, ErrorBanner, Field, TopBar, useToast, when } from '../../../../../components/ui';
import { ApiError, errorMessage } from '../../../../../lib/api';
import { caseApi } from '../../../../../lib/case-api';
import { CaseOverview, DocItem } from '../../../../../lib/types';
import { useMe } from '../../../../../lib/use-me';

interface Item { id: string; seq: number; title: string; wording: string; resolutionClass: string | null; templateKey?: string | null }
interface Tpl { key: string; group: string; title: string; cls: string | null; basis: string; explanatory: string; documents: string[]; advice: { pros: string[]; cons: string[]; questions: string[] }; params?: { key: string; label: string }[]; text?: string }
interface Dispatch { id: string; partyRef: string; email: string; status: string; receipt: string | null; error: string | null }
interface Notice {
  id: string; versionNo: number; status: string; packHash: string; registerVersionId: string; rulePackId: string; rulePackVersion: number;
  items: { seq: number; title: string; wording: string; resolutionClass: string | null }[];
  papers: { documentId: string; title: string; versionNo: number; sha256: string }[];
  recipients: { partyRef?: string; partyName: string; email?: string; category?: string }[];
  noticeCheck: { kind: string; ok: boolean; explanation: string; asOf: string };
  approvedAt: string | null; issuedAt: string | null; createdById: string; checkedById: string | null; dispatches?: Dispatch[];
}
interface Interval { id: string; entitlementId: string; attendeeName: string; joinedAt: string; leftAt: string | null }
interface Resolution { id: string; agendaItemId: string; wording: string; resolutionClass: string; opensAt: string; closesAt: string; status: string; outcome: { outcome: string; explanation: string } | null }
interface Detail {
  meeting: { id: string; seq: number; title: string; scheduledAt: string; mode: string; venue: string | null; providerUrl: string | null; status: string; shortNoticeApproval: string | null; version: number };
  items: Item[]; notices: Notice[]; attendance: Interval[]; attendanceWarnings: string[]; resolutions: Resolution[];
  rulePack: { id: string; version: number; status: string; thresholds: { key: string; label: string; percent: string; comparison: string }[]; quorum: string; noticeDays: number } | null;
  rulePackNote: string | null;
}
interface Ent { id: string; partyRef: string; partyName: string; category: string; email: string; votingShare: string; votes: boolean }
interface Tally { outcome: string; for: string; against: string; abstained: string; notVoted: string; denominator: string; threshold: string; explanation: string; rejected: { ballotId: string; reason: string }[]; review: string[] }
interface ResView { resolution: { id: string; wording: string; resolutionClass: string; opensAt: string; closesAt: string; status: string; rulePack: string }; tally: Tally | null; confirmed: unknown; ballots: { id: string; entitlementId: string; party?: string; choice: string; castAt: string; source: string; evidence: string | null; replacesId: string | null }[]; myEntitlements: { id: string; partyName: string; votingShare: string; votes: boolean }[]; voters?: { id: string; partyName: string; votingShare: string }[] }

const SECTIONS = [['overview', 'Overview'], ['agenda', 'Agenda'], ['notice', 'Notice and papers'], ['attendance', 'Attendance'], ['voting', 'Voting'], ['minutes', 'Minutes']] as const;
const istIso = (local: string) => (local ? `${local}:00+05:30` : '');
const nowLocal = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 16);
const key = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** SC-05 meeting console. */
function Console() {
  const { caseId, meetingId } = useParams<{ caseId: string; meetingId: string }>();
  const params = useSearchParams();
  const as = params.get('as');
  const api = useMemo(() => caseApi(caseId, as), [caseId, as]);
  const { me } = useMe();
  const toast = useToast();
  const [section, setSection] = useState<string>('overview');
  const [c, setC] = useState<CaseOverview | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [ents, setEnts] = useState<Ent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.get<CaseOverview>().then(setC).catch((e) => setError(errorMessage(e)));
    api.get<Detail>(`/meetings/${meetingId}`).then(setD).catch((e) => setError(errorMessage(e)));
    api.get<Ent[]>(`/meetings/${meetingId}/entitlements`).then(setEnts).catch(() => setEnts([]));
  }, [api, meetingId]);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null);
    try { await fn(); toast(done); load(); return true; } catch (e) { setError(errorMessage(e) + (e instanceof ApiError && e.findings.length ? ` ${e.findings.map((f) => f.message).join(' ')}` : '')); return false; }
  };

  const caps = c?.actingAs.capabilities ?? [];
  const prepare = caps.includes('COC_PREPARE');
  const approve = caps.includes('COC_APPROVE');
  const checks = c?.actingAs.rights.checker ?? [];
  const back = `/cases/${caseId}?tab=coc${as ? `&as=${as}` : ''}`;

  return (
    <>
      <TopBar me={me} />
      <main className="wrap">
        <p className="small"><Link href={back}>← {c?.case.debtorName ?? 'Case'} · CoC</Link></p>
        <ErrorBanner message={error} />
        {d && (
          <>
            <div className="page-head">
              <div>
                <h1 className="co-name">{d.meeting.title}</h1>
                <div className="co-meta">Meeting {d.meeting.seq} · {when(d.meeting.scheduledAt)} · {d.meeting.mode.toLowerCase().replace('_', ' ')}{d.meeting.venue ? ` · ${d.meeting.venue}` : ''}</div>
              </div>
              <Chip state={d.meeting.status === 'HELD' ? 'VERIFIED' : d.meeting.status === 'CANCELLED' ? 'CANCELLED' : 'PROPOSED'}>{d.meeting.status.toLowerCase().replace(/_/g, ' ')}</Chip>
            </div>
            {d.rulePackNote && <div className="disclaimer">{d.rulePackNote}</div>}
            <nav className="tabs">{SECTIONS.map(([k, l]) => <button key={k} aria-selected={section === k} onClick={() => setSection(k)}>{l}</button>)}</nav>
            {section === 'overview' && <Overview d={d} prepare={prepare} approve={approve} run={run} api={api} meetingId={meetingId} />}
            {section === 'agenda' && <Agenda d={d} prepare={prepare} run={run} api={api} meetingId={meetingId} />}
            {section === 'notice' && <NoticeSection d={d} prepare={prepare} approve={approve} check={checks.includes('MEETINGS')} run={run} api={api} meetingId={meetingId} myId={me?.id ?? ''} />}
            {section === 'attendance' && <Attendance d={d} ents={ents} prepare={prepare} run={run} api={api} meetingId={meetingId} />}
            {section === 'voting' && <Voting d={d} ents={ents} prepare={prepare} approve={approve} run={run} api={api} meetingId={meetingId} />}
            {section === 'minutes' && <Minutes d={d} prepare={prepare} approve={approve} check={checks.includes('MINUTES')} run={run} api={api} meetingId={meetingId} myId={me?.id ?? ''} />}
          </>
        )}
      </main>
    </>
  );
}

type Run = (fn: () => Promise<unknown>, done: string) => Promise<boolean>;
type Api = ReturnType<typeof caseApi>;

function Overview({ d, prepare, approve, run, api, meetingId }: { d: Detail; prepare: boolean; approve: boolean; run: Run; api: Api; meetingId: string }) {
  const m = d.meeting;
  const issued = d.notices.find((n) => n.status === 'ISSUED');
  const [shortNote, setShortNote] = useState(m.shortNoticeApproval ?? '');
  const move = (to: string, needReason = false) => {
    const reason = needReason ? window.prompt('Reason:') : null;
    if (needReason && !reason) return;
    void run(() => api.post(`/meetings/${meetingId}/status`, { to, reason }), `Meeting ${to.toLowerCase().replace('_', ' ')}.`);
  };
  return (
    <section className="view">
      <div className="card">
        <dl className="kv">
          <dt>When</dt><dd>{when(m.scheduledAt)}</dd>
          <dt>How</dt><dd>{m.mode.toLowerCase().replace('_', ' ')}{m.venue ? ` · ${m.venue}` : ''}</dd>
          <dt>Video link</dt><dd>{m.providerUrl ? <a href={m.providerUrl} target="_blank" rel="noopener noreferrer">{m.providerUrl}</a> : '—'} <span className="small">(opening it does not record attendance)</span></dd>
          <dt>Notice</dt><dd>{issued ? `Version ${issued.versionNo} issued ${when(issued.issuedAt)}` : 'Not issued'}</dd>
          <dt>Rule pack</dt><dd>{d.rulePack ? `${d.rulePack.id} v${d.rulePack.version} (${d.rulePack.status.toLowerCase()}) · quorum ${d.rulePack.quorum}% · notice ${d.rulePack.noticeDays} clear days` : '—'}</dd>
          <dt>Short notice</dt><dd>{m.shortNoticeApproval ?? 'Not relied on'}</dd>
        </dl>
      </div>
      {approve && ['DRAFT', 'IN_REVIEW', 'APPROVED_FOR_NOTICE'].includes(m.status) && (
        <div className="card">
          <h3 style={{ margin: 0 }}>Approval for shorter notice (if relied on)</h3>
          <div className="small">Record who approved, when and how. The notice check uses this only within the rule pack&apos;s short-notice allowance.</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <input style={{ flex: 1 }} value={shortNote} onChange={(e) => setShortNote(e.target.value)} placeholder="e.g. Approved by members holding … on … by email (copies on file)" />
            <button className="btn" onClick={() => void run(() => api.patch(`/meetings/${meetingId}`, { shortNoticeApproval: shortNote || null }, m.version), 'Saved.')}>Save</button>
          </div>
        </div>
      )}
      <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {prepare && m.status === 'ISSUED' && <button className="btn primary" onClick={() => move('IN_SESSION')}>Start the sitting</button>}
        {approve && m.status === 'IN_SESSION' && <button className="btn good" onClick={() => move('HELD')}>Conclude the meeting</button>}
        {approve && ['ISSUED', 'IN_SESSION'].includes(m.status) && <button className="btn" onClick={() => move('ADJOURNED', true)}>Adjourn</button>}
        {approve && ['DRAFT', 'IN_REVIEW', 'APPROVED_FOR_NOTICE', 'ISSUED'].includes(m.status) && <button className="btn danger" onClick={() => move('CANCELLED', true)}>Cancel the meeting</button>}
      </div>
      <div className="note">Ending the video call does not end the meeting: only &quot;Conclude the meeting&quot; does.</div>
    </section>
  );
}

function Agenda({ d, prepare, run, api, meetingId }: { d: Detail; prepare: boolean; run: Run; api: Api; meetingId: string }) {
  const [adding, setAdding] = useState<Item | 'new' | null>(null);
  const [f, setF] = useState({ title: '', wording: '', resolutionClass: '', templateKey: '' });
  const [bank, setBank] = useState<Tpl[]>([]);
  useEffect(() => { api.get<{ templates: Tpl[] }>('/coc/resolution-bank').then((r) => setBank(r.templates)).catch(() => setBank([])); }, [api]);
  const tpl = (key: string | null | undefined) => bank.find((t) => t.key === key) ?? null;
  const editable = prepare && ['DRAFT', 'IN_REVIEW', 'APPROVED_FOR_NOTICE', 'ISSUED'].includes(d.meeting.status);
  const open = (i: Item | 'new') => { setAdding(i); setF(i === 'new' ? { title: '', wording: '', resolutionClass: '', templateKey: '' } : { title: i.title, wording: i.wording, resolutionClass: i.resolutionClass ?? '', templateKey: i.templateKey ?? '' }); };
  // Starting from the bank: title, class and wording with the particulars still to be filled shown as [labels].
  const applyTemplate = (key: string) => {
    const t = tpl(key);
    if (!t) { setF({ ...f, templateKey: '' }); return; }
    const wording = (t.text ?? '').replace(/\{\{(\w+)\}\}/g, (_, k: string) => `[${t.params?.find((x) => x.key === k)?.label ?? k}]`);
    setF({ title: t.title, wording, resolutionClass: t.cls ?? '', templateKey: t.key });
  };
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">Agenda</h2>{editable && <button className="btn primary" onClick={() => open('new')}>Add item</button>}</div>
      {d.meeting.status === 'ISSUED' && editable && <div className="note">The notice has been issued. Changing an item needs a new notice version, approved and issued again (recirculation).</div>}
      {d.items.length === 0 ? <div className="empty">No items yet.</div> : (
        <div className="list">{d.items.map((i) => (
          <div key={i.id} className="list-row">
            <div><b>{i.seq}. {i.title}</b><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{i.wording}</div>
              {tpl(i.templateKey) && (prepare ? (
                <details className="small"><summary>From the resolution bank ({tpl(i.templateKey)!.basis}): documents to place before the CoC</summary><ul>{tpl(i.templateKey)!.documents.map((x) => <li key={x}>{x}</li>)}</ul><div>{tpl(i.templateKey)!.explanatory}</div></details>
              ) : (
                <details className="small" open><summary><b>Before you vote</b> ({tpl(i.templateKey)!.basis})</summary>
                  <div>{tpl(i.templateKey)!.explanatory}</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 6 }}>
                    <div><b>In favour</b><ul>{tpl(i.templateKey)!.advice.pros.map((x) => <li key={x}>{x}</li>)}</ul></div>
                    <div><b>Be careful about</b><ul>{tpl(i.templateKey)!.advice.cons.map((x) => <li key={x}>{x}</li>)}</ul></div>
                    <div><b>Questions to raise at the meeting</b><ul>{tpl(i.templateKey)!.advice.questions.map((x) => <li key={x}>{x}</li>)}</ul></div>
                  </div>
                  <div>Papers to expect: {tpl(i.templateKey)!.documents.join('; ')}. General points to weigh, not advice on how to vote.</div>
                </details>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="chip info">{i.resolutionClass ? `Vote: ${d.rulePack?.thresholds.find((t) => t.key === i.resolutionClass)?.label ?? i.resolutionClass}` : 'For discussion'}</span>
              {editable && <button className="linkbtn" onClick={() => open(i)}>Edit</button>}
            </div>
          </div>
        ))}</div>
      )}
      {adding && (
        <Drawer title={adding === 'new' ? 'Add an agenda item' : `Edit item ${adding.seq}`} onClose={() => setAdding(null)}>
          <form className="form-grid" onSubmit={async (e) => {
            e.preventDefault();
            const body = { title: f.title, wording: f.wording, resolutionClass: f.resolutionClass || null, templateKey: f.templateKey || null };
            const ok = await run(() => (adding === 'new' ? api.post(`/meetings/${meetingId}/items`, body) : api.post(`/meetings/${meetingId}/items/${adding.id}/edit`, body)), adding === 'new' ? 'Item added.' : 'Item changed. Prepare the notice again.');
            if (ok) setAdding(null);
          }}>
            {bank.some((t) => t.text) && <Field id="tk" label="Start from the resolution bank"><select id="tk" value={f.templateKey} onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">— none (write your own) —</option>
              {[...new Set(bank.map((t) => t.group))].map((g) => <optgroup key={g} label={g}>{bank.filter((t) => t.group === g).map((t) => <option key={t.key} value={t.key}>{t.title} ({t.basis})</option>)}</optgroup>)}
            </select></Field>}
            <Field id="it" label="Title"><input id="it" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="iw" label="Proposed resolution or matter"><textarea id="iw" rows={6} value={f.wording} onChange={(e) => setF({ ...f, wording: e.target.value })} /></Field>
            <Field id="ic" label="Put to vote as"><select id="ic" value={f.resolutionClass} onChange={(e) => setF({ ...f, resolutionClass: e.target.value })}>
              <option value="">Not put to vote (for discussion or noting)</option>
              {d.rulePack?.thresholds.map((t) => <option key={t.key} value={t.key}>{t.label} – {t.comparison === 'AT_LEAST' ? 'at least' : 'more than'} {t.percent}%</option>)}
            </select></Field>
            <div className="form-actions"><button className="btn primary">Save</button></div>
          </form>
        </Drawer>
      )}
    </section>
  );
}

function NoticeSection({ d, prepare, approve, check, run, api, meetingId, myId }: { d: Detail; prepare: boolean; approve: boolean; check: boolean; run: Run; api: Api; meetingId: string; myId: string }) {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [building, setBuilding] = useState(false);
  useEffect(() => { if (prepare) api.get<DocItem[]>('/documents').then((x) => setDocs(x.filter((doc) => doc.audience === 'PARTICIPANTS' && doc.latest?.scanVerdict === 'CLEAN'))).catch(() => setDocs([])); }, [api, prepare]);
  const current = d.notices.find((n) => n.status === 'DRAFT' || n.status === 'APPROVED');
  const issued = d.notices.find((n) => n.status === 'ISSUED');
  const record = (dispatch: Dispatch, status: string) => {
    const note = window.prompt(status === 'FAILED' ? 'Why did delivery fail?' : status === 'DELIVERED_MANUALLY' ? 'How was it delivered? (e.g. emailed from the RP office on … message id …)' : 'Provider message id (optional):');
    if ((status !== 'SENT') && !note) return;
    void run(() => api.post(`/meetings/${meetingId}/dispatches/${dispatch.id}`, { status, receipt: status === 'FAILED' ? null : note || null, error: status === 'FAILED' ? note : null }), 'Delivery recorded.');
  };
  return (
    <section className="view">
      <div className="view-head">
        <h2 className="title">Notice and papers</h2>
        {prepare && ['DRAFT', 'IN_REVIEW', 'ISSUED'].includes(d.meeting.status) && <button className="btn primary" onClick={() => setBuilding(true)}>{issued ? 'Prepare a new notice version' : 'Prepare the notice'}</button>}
      </div>
      {d.notices.length === 0 && <div className="empty">No notice prepared yet. The notice pins the agenda wording, the papers (by hash), the recipients from the approved creditor register and the rule pack, under one hash.</div>}
      {d.notices.map((n) => (
        <div key={n.id} className="card">
          <div className="view-head">
            <div><b>Notice version {n.versionNo}</b> <span className="small mono" title={n.packHash}>· pack {n.packHash.slice(0, 16)}…</span></div>
            <Chip state={n.status === 'ISSUED' ? 'VERIFIED' : n.status === 'SUPERSEDED' ? 'SUPERSEDED' : 'PROPOSED'}>{n.status.toLowerCase()}</Chip>
          </div>
          {n.noticeCheck && <div className={`integrity${n.noticeCheck.ok ? '' : ' fail'}`}>{n.noticeCheck.explanation} <span className="small">(checked {when(n.noticeCheck.asOf)})</span></div>}
          <ol>{n.items.map((i) => <li key={i.seq}><b>{i.title}</b>{i.resolutionClass ? ` – for vote (${i.resolutionClass})` : ''}</li>)}</ol>
          <div className="small">Papers: {n.papers.length ? n.papers.map((p) => `${p.title} (v${p.versionNo}, ${p.sha256.slice(0, 8)}…)`).join('; ') : 'none'}</div>
          <div className="small">Recipients ({n.recipients.length}): {n.recipients.map((r) => r.partyName).join(', ')}</div>
          <div className="actions" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {n.status === 'DRAFT' && !n.checkedById && <span className="chip PREPARED">awaiting check</span>}
            {n.status === 'DRAFT' && n.checkedById && <span className="chip CHECKED">checked · awaiting the RP&apos;s approval</span>}
            {check && n.status === 'DRAFT' && !n.checkedById && n.createdById !== myId && <button className="btn" onClick={() => void run(() => api.post(`/meetings/${meetingId}/notice-versions/${n.id}/check`), 'Notice checked. The appointed professional can now approve it.')}>Check this notice</button>}
            {approve && n.status === 'DRAFT' && n.checkedById && n.createdById !== myId && <button className="btn good" onClick={() => void run(() => api.post(`/meetings/${meetingId}/notice-versions/${n.id}/approve`), 'Notice approved.')}>Approve this notice</button>}
            {(approve || check) && n.status === 'DRAFT' && n.createdById === myId && <span className="small">You prepared this version; someone else must check and approve it.</span>}
            {prepare && n.status === 'APPROVED' && <button className="btn primary" onClick={() => void run(() => api.post(`/meetings/${meetingId}/notice-versions/${n.id}/issue`), 'Notice issued. Record each delivery below.')}>Issue the notice</button>}
            {prepare && n.status === 'ISSUED' && (n.dispatches ?? []).some((x) => x.status === 'INTENDED') && <button className="btn primary" onClick={() => void run(async () => { const r = await api.post<{ sent: number; failed: { email: string; error?: string }[]; note: string | null }>(`/meetings/${meetingId}/notice-versions/${n.id}/send`); if (r.failed.length) throw new Error(`${r.sent} sent, ${r.failed.length} failed: ${r.failed.map((f) => `${f.email} (${f.error})`).join('; ')}`); }, 'Notice emailed to every recipient still pending. See the delivery records below.')}>Send by email</button>}
          </div>
          {n.dispatches && n.dispatches.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table className="reg">
                <thead><tr><th>Recipient</th><th>Delivery</th><th>Evidence</th><th></th></tr></thead>
                <tbody>{n.dispatches.map((x) => (
                  <tr key={x.id}>
                    <td>{x.partyRef} · {x.email}</td>
                    <td><Chip state={x.status === 'INTENDED' ? 'PROPOSED' : x.status === 'FAILED' ? 'FAILED' : 'VERIFIED'}>{x.status.toLowerCase().replace('_', ' ')}</Chip></td>
                    <td className="small">{x.receipt ?? x.error ?? '—'}</td>
                    <td>{prepare && n.status === 'ISSUED' && x.status !== 'DELIVERED_MANUALLY' && (
                      <><button className="linkbtn" onClick={() => record(x, 'DELIVERED_MANUALLY')}>Delivered</button> <button className="linkbtn" onClick={() => record(x, 'FAILED')}>Failed</button></>
                    )}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {current === undefined && issued && <div className="note">To change anything after issue, edit the meeting or agenda, then prepare, approve and issue a new version.</div>}
      {building && (
        <Drawer title="Prepare the notice" onClose={() => setBuilding(false)}>
          <div className="form-grid">
            <div className="note">Uses the current agenda and the approved creditor register. Choose the papers to send (only documents shared with everyone on the case that passed the malware scan).</div>
            {docs.length === 0 ? <div className="small">No papers available.</div> : docs.map((doc) => (
              <label key={doc.id} className="small" style={{ display: 'flex', gap: 6 }}>
                <input type="checkbox" checked={chosen.includes(doc.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, doc.id] : chosen.filter((x) => x !== doc.id))} /> {doc.title}
              </label>
            ))}
            <div className="form-actions"><button className="btn primary" onClick={async () => { if (await run(() => api.post(`/meetings/${meetingId}/notice-versions`, { documentIds: chosen }), 'Notice prepared for approval.')) setBuilding(false); }}>Prepare</button></div>
          </div>
        </Drawer>
      )}
    </section>
  );
}

function Attendance({ d, ents, prepare, run, api, meetingId }: { d: Detail; ents: Ent[]; prepare: boolean; run: Run; api: Api; meetingId: string }) {
  const [q, setQ] = useState<{ ok: boolean; explanation: string; presentNames: string[] } | null>(null);
  const [f, setF] = useState({ entitlementId: '', attendeeName: '', joinedAt: nowLocal() });
  const quorum = useCallback(() => { api.get<{ ok: boolean; explanation: string; presentNames: string[] }>(`/meetings/${meetingId}/quorum`).then(setQ).catch(() => setQ(null)); }, [api, meetingId]);
  useEffect(() => { if (prepare && d.notices.some((n) => n.status === 'ISSUED')) quorum(); }, [prepare, d, quorum]);
  if (!prepare) return <section className="view"><div className="empty">Attendance is recorded by the RP&apos;s team.</div></section>;
  const name = (id: string) => ents.find((e) => e.id === id)?.partyName ?? id;
  const open = ['ISSUED', 'IN_SESSION', 'HELD'].includes(d.meeting.status);
  return (
    <section className="view">
      {q && <div className={`integrity${q.ok ? '' : ' fail'}`}>Now: {q.explanation} {q.presentNames.length ? `Present: ${q.presentNames.join(', ')}.` : ''} <button className="linkbtn" onClick={quorum}>Recheck</button></div>}
      {d.attendanceWarnings.length > 0 && <div className="banner error">Overlapping attendance for {d.attendanceWarnings.map(name).join(', ')}: check for a duplicate record.</div>}
      {open && (
        <form className="grid2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post(`/meetings/${meetingId}/attendance`, { entitlementId: f.entitlementId, attendeeName: f.attendeeName, joinedAt: istIso(f.joinedAt) }), 'Attendance recorded.')) { setF({ ...f, attendeeName: '' }); quorum(); } }}>
          <Field id="ae" label="Attending for"><select id="ae" value={f.entitlementId} onChange={(e) => setF({ ...f, entitlementId: e.target.value })}><option value="">Choose…</option>{ents.map((x) => <option key={x.id} value={x.id}>{x.partyName} ({x.votes ? `${x.votingShare}%` : 'no vote'})</option>)}</select></Field>
          <Field id="an" label="Name of the person attending"><input id="an" value={f.attendeeName} onChange={(e) => setF({ ...f, attendeeName: e.target.value })} /></Field>
          <Field id="aj" label="Joined at (IST)"><input id="aj" type="datetime-local" value={f.joinedAt} onChange={(e) => setF({ ...f, joinedAt: e.target.value })} /></Field>
          <div className="form-actions"><button className="btn primary">Record</button></div>
        </form>
      )}
      <div className="note">If someone drops off and rejoins, record their leaving, then record a new joining: it stays one attendee.</div>
      <div className="list">{d.attendance.map((a) => (
        <div key={a.id} className="list-row">
          <span><b>{a.attendeeName}</b> <span className="small">for {name(a.entitlementId)}</span></span>
          <span className="small">{when(a.joinedAt)} – {a.leftAt ? when(a.leftAt) : <>present {open && <button className="linkbtn" onClick={() => void run(() => api.post(`/meetings/${meetingId}/attendance/${a.id}/leave`, { leftAt: istIso(nowLocal()) }), 'Leaving recorded.').then(quorum)}>Record leaving now</button>}</>}</span>
        </div>
      ))}</div>
    </section>
  );
}

function Voting({ d, ents, prepare, approve, run, api, meetingId }: { d: Detail; ents: Ent[]; prepare: boolean; approve: boolean; run: Run; api: Api; meetingId: string }) {
  const issued = d.notices.find((n) => n.status === 'ISSUED');
  const forVote = d.items.filter((i) => issued?.items.some((n) => n.seq === i.seq && n.resolutionClass));
  const [opening, setOpening] = useState<Item | null>(null);
  const [win, setWin] = useState({ opensAt: nowLocal(), closesAt: '' });
  const [views, setViews] = useState<Record<string, ResView>>({});
  const loadViews = useCallback(() => {
    for (const r of d.resolutions) api.get<ResView>(`/resolutions/${r.id}`).then((v) => setViews((x) => ({ ...x, [r.id]: v }))).catch(() => undefined);
  }, [api, d.resolutions]);
  useEffect(loadViews, [loadViews]);

  const cast = async (rid: string, entitlementId: string, choice: string, replacesId: string | null, recorded: boolean) => {
    let evidence: string | undefined;
    let castAt: string | undefined;
    if (recorded) {
      evidence = window.prompt('Evidence of this vote (e.g. email from … received at …):') ?? undefined;
      if (!evidence) return;
      const t = window.prompt('When was it cast? (IST, as YYYY-MM-DDTHH:MM)', nowLocal());
      if (!t) return;
      castAt = istIso(t);
    }
    if (await run(() => api.post(`/resolutions/${rid}/ballots`, { entitlementId, choice, replacesId, idempotencyKey: key(), evidence, castAt }), 'Vote recorded.')) loadViews();
  };

  return (
    <section className="view">
      {!issued && <div className="empty">Voting opens after the notice is issued.</div>}
      {prepare && issued && forVote.filter((i) => !d.resolutions.some((r) => r.agendaItemId === i.id)).map((i) => (
        <div key={i.id} className="list-row"><span>Item {i.seq}: {i.title}</span><button className="btn" onClick={() => setOpening(i)}>Put to vote</button></div>
      ))}
      {d.resolutions.map((r) => {
        const v = views[r.id];
        const voteOpen = Date.now() >= new Date(r.opensAt).getTime() && Date.now() <= new Date(r.closesAt).getTime() && r.status !== 'CONFIRMED';
        return (
          <div key={r.id} className="card">
            <div className="view-head"><b>{d.items.find((i) => i.id === r.agendaItemId)?.title}</b><Chip state={r.status === 'CONFIRMED' ? 'VERIFIED' : 'PROPOSED'}>{r.status.toLowerCase()}</Chip></div>
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{r.wording}</div>
            <div className="small">Voting window: {when(r.opensAt)} – {when(r.closesAt)} · {v?.resolution.rulePack}</div>
            {v?.tally && (
              <div className={`integrity${v.tally.outcome === 'PASSED' ? '' : ' fail'}`}>
                For {v.tally.for}% · Against {v.tally.against}% · Abstained {v.tally.abstained}% · Not voted {v.tally.notVoted}% (of {v.tally.denominator}%). {v.tally.explanation}
                {v.tally.rejected.length > 0 && <div className="small">Not counted: {v.tally.rejected.map((x) => x.reason).join('; ')}</div>}
              </div>
            )}
            {v?.myEntitlements.filter((e) => e.votes).map((e) => {
              const mine = v.ballots.filter((b) => b.entitlementId === e.id).at(-1);
              return (
                <div key={e.id} className="list-row">
                  <span>Your vote for {e.partyName} ({e.votingShare}%): <b>{mine ? mine.choice.toLowerCase() : 'not cast'}</b></span>
                  {voteOpen && <span style={{ display: 'flex', gap: 6 }}>{['FOR', 'AGAINST', 'ABSTAIN'].map((ch) => <button key={ch} className="btn" onClick={() => void cast(r.id, e.id, ch, mine?.id ?? null, false)}>{mine ? `Change to ${ch.toLowerCase()}` : ch.toLowerCase()}</button>)}</span>}
                </div>
              );
            })}
            {prepare && v?.voters && (
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table className="reg">
                  <thead><tr><th>Creditor</th><th>Share</th><th>Vote</th><th>How</th><th>Record a vote received</th></tr></thead>
                  <tbody>{v.voters.map((e) => {
                    const b = v.ballots.filter((x) => x.entitlementId === e.id).at(-1);
                    return (
                      <tr key={e.id}>
                        <td>{e.partyName}</td><td className="num">{e.votingShare}%</td><td>{b ? b.choice.toLowerCase() : '—'}</td>
                        <td className="small">{b ? `${b.source.toLowerCase()} ${when(b.castAt)}${b.evidence ? ` · ${b.evidence}` : ''}` : ''}</td>
                        <td>{r.status !== 'CONFIRMED' && ['FOR', 'AGAINST', 'ABSTAIN'].map((ch) => <button key={ch} className="linkbtn" onClick={() => void cast(r.id, e.id, ch, b?.id ?? null, true)}>{ch.toLowerCase()}</button>)}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
            {approve && r.status !== 'CONFIRMED' && Date.now() > new Date(r.closesAt).getTime() && <div className="form-actions"><button className="btn good" onClick={() => void run(() => api.post(`/resolutions/${r.id}/confirm`), 'Outcome confirmed.')}>Confirm the outcome</button></div>}
            {r.outcome && <div className="small">Confirmed: {r.outcome.outcome.toLowerCase().replace('_', ' ')}.</div>}
            {r.status === 'CONFIRMED' && prepare && <button className="linkbtn" onClick={() => {
              const title = window.prompt('Action that follows from this decision:'); if (!title) return;
              const ownerName = window.prompt('Who owns it?'); if (!ownerName) return;
              const dueOn = window.prompt('Due on (YYYY-MM-DD):'); if (!dueOn) return;
              void run(() => api.post('/actions', { sourceType: 'RESOLUTION', sourceId: r.id, title, ownerName, dueOn, evidenceRequired: true }), 'Action assigned (see the Actions tab).');
            }}>Add an action from this decision</button>}
          </div>
        );
      })}
      {opening && (
        <Drawer title={`Put item ${opening.seq} to vote`} onClose={() => setOpening(null)}>
          <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post(`/meetings/${meetingId}/resolutions`, { agendaItemId: opening.id, opensAt: istIso(win.opensAt), closesAt: istIso(win.closesAt) }), 'Voting opened.')) setOpening(null); }}>
            <div className="note">The wording is taken from the issued notice; the register and threshold are pinned now.</div>
            <Field id="vo" label="Voting opens (IST)"><input id="vo" type="datetime-local" value={win.opensAt} onChange={(e) => setWin({ ...win, opensAt: e.target.value })} /></Field>
            <Field id="vc" label="Voting closes (IST)"><input id="vc" type="datetime-local" value={win.closesAt} onChange={(e) => setWin({ ...win, closesAt: e.target.value })} /></Field>
            <div className="form-actions"><button className="btn primary">Open voting</button></div>
          </form>
        </Drawer>
      )}
      {ents.length === 0 && issued && <div className="note">No register entries visible.</div>}
    </section>
  );
}

interface MinutesV { id: string; versionNo: number; status: string; body: string; bodyHash: string | null; supersedesId: string | null; correctionReason: string | null; preparedById: string; reviewedById: string | null; circulatedAt: string | null; authenticatedAt: string | null; authenticationEvidence: string | null; lockedAt: string | null }

function Minutes({ d, prepare, approve, check, run, api, meetingId, myId }: { d: Detail; prepare: boolean; approve: boolean; check: boolean; run: Run; api: Api; meetingId: string; myId: string }) {
  const [versions, setVersions] = useState<MinutesV[] | null>(null);
  const [text, setText] = useState('');
  const load = useCallback(() => { api.get<MinutesV[]>(`/meetings/${meetingId}/minutes`).then((v) => { setVersions(v); const draft = v.find((x) => x.status === 'DRAFT'); if (draft) setText(draft.body); }).catch(() => setVersions([])); }, [api, meetingId]);
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>, done: string) => { if (await run(fn, done)) load(); };
  const live = versions?.find((v) => v.status !== 'SUPERSEDED');
  const canStart = prepare && ['HELD', 'ADJOURNED', 'IN_SESSION'].includes(d.meeting.status) && (!live || ['AUTHENTICATED', 'LOCKED'].includes(live.status));
  return (
    <section className="view">
      <div className="view-head">
        <h2 className="title">Minutes</h2>
        {canStart && <button className="btn primary" onClick={() => { if (live) { const reason = window.prompt('Reason for the correction:'); if (reason) void act(() => api.post(`/meetings/${meetingId}/minutes`, { correctionReason: reason }), 'Correction version started.'); } else void act(() => api.post(`/meetings/${meetingId}/minutes`, {}), 'Draft prepared from the meeting record.'); }}>{live ? 'Start a correction' : 'Prepare the draft'}</button>}
      </div>
      {versions === null ? <p className="note">Loading…</p> : versions.length === 0 ? <div className="empty">No minutes yet. The draft is built from the attendance, the issued agenda and the confirmed outcomes; then edit it into a fair record.</div> : versions.map((v) => (
        <div key={v.id} className="card">
          <div className="view-head"><b>Version {v.versionNo}{v.supersedesId ? ' (correction)' : ''}</b><Chip state={v.status === 'LOCKED' || v.status === 'AUTHENTICATED' ? 'VERIFIED' : v.status === 'SUPERSEDED' ? 'SUPERSEDED' : 'PROPOSED'}>{v.status.toLowerCase().replace('_', ' ')}</Chip></div>
          {v.correctionReason && <div className="small">Correction reason: {v.correctionReason}</div>}
          {v.bodyHash && <div className="small mono" title={v.bodyHash}>text hash {v.bodyHash.slice(0, 16)}…</div>}
          {v.authenticationEvidence && <div className="small">Authenticated {when(v.authenticatedAt)}: {v.authenticationEvidence}</div>}
          {v.status === 'DRAFT' && prepare
            ? <textarea rows={18} style={{ width: '100%', fontFamily: 'var(--f-mono)', fontSize: 12.5 }} value={text} onChange={(e) => setText(e.target.value)} />
            : <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12.5 }}>{v.body}</pre>}
          <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {v.status === 'DRAFT' && prepare && <button className="btn" onClick={() => void act(() => api.post(`/minutes/${v.id}/edit`, { body: text }), 'Draft saved.')}>Save draft</button>}
            {v.status === 'DRAFT' && prepare && <button className="btn primary" onClick={() => void act(() => api.post(`/minutes/${v.id}/status`, { to: 'IN_REVIEW' }), 'Sent for review.')}>Send for review</button>}
            {v.status === 'IN_REVIEW' && prepare && <button className="btn" onClick={() => void act(() => api.post(`/minutes/${v.id}/status`, { to: 'DRAFT' }), 'Back to draft.')}>Back to draft</button>}
            {v.status === 'IN_REVIEW' && !v.reviewedById && <span className="chip PREPARED">awaiting check</span>}
            {v.status === 'IN_REVIEW' && v.reviewedById && <span className="chip CHECKED">checked · awaiting the RP&apos;s approval</span>}
            {v.status === 'IN_REVIEW' && check && !v.reviewedById && v.preparedById !== myId && <button className="btn" onClick={() => void act(() => api.post(`/minutes/${v.id}/check`), 'Minutes checked. The appointed professional can now approve circulation.')}>Check</button>}
            {v.status === 'IN_REVIEW' && approve && v.reviewedById && v.preparedById !== myId && <button className="btn good" onClick={() => void act(() => api.post(`/minutes/${v.id}/status`, { to: 'CIRCULATED' }), 'Circulated to the committee.')}>Approve and circulate</button>}
            {v.status === 'CIRCULATED' && approve && <button className="btn good" onClick={() => { const evidence = window.prompt('How were the minutes authenticated? (e.g. signed by the chair on …)'); if (evidence) void act(() => api.post(`/minutes/${v.id}/status`, { to: 'AUTHENTICATED', evidence }), 'Authenticated.'); }}>Record authentication</button>}
            {v.status === 'AUTHENTICATED' && approve && <button className="btn" onClick={() => void act(() => api.post(`/minutes/${v.id}/status`, { to: 'LOCKED' }), 'Locked.')}>Lock</button>}
          </div>
        </div>
      ))}
    </section>
  );
}

export default function Page() {
  return <Suspense fallback={<p className="note wrap">Loading…</p>}><Console /></Suspense>;
}
