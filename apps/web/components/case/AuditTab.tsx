'use client';

import { useEffect, useState } from 'react';
import { errorMessage } from '../../lib/api';
import { CaseApi } from '../../lib/case-api';
import { ErrorBanner, when } from '../ui';

interface Audit {
  chain: { ok: true; count: number } | { ok: false; brokenAtSeq: number; reason: string };
  events: { seq: number; at: string; actor: string | null; capacity: string | null; action: string; entityType: string; details: unknown; hash: string }[];
}

/** The case's audit trail, with a check that nothing in it has been changed or removed. */
export function AuditTab({ api }: { api: CaseApi }) {
  const [a, setA] = useState<Audit | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.get<Audit>('/audit').then(setA).catch((e) => setError(errorMessage(e))); }, [api]);
  return (
    <section className="view">
      <ErrorBanner message={error} />
      {a && (
        <>
          <div className={`integrity${a.chain.ok ? '' : ' fail'}`}>
            {a.chain.ok ? `Audit trail intact: ${a.chain.count} entries, each linked to the one before.` : `Audit trail broken at entry ${a.chain.brokenAtSeq}: ${a.chain.reason}`}
          </div>
          <div className="table-wrap">
            <table className="reg">
              <thead><tr><th>#</th><th>When</th><th>Who</th><th>As</th><th>What</th><th>Details</th><th>Hash</th></tr></thead>
              <tbody>
                {a.events.map((e) => (
                  <tr key={e.seq}>
                    <td className="num">{e.seq}</td><td>{when(e.at)}</td><td>{e.actor ?? '—'}</td><td>{e.capacity ?? '—'}</td>
                    <td>{e.action.replace(/_/g, ' ').toLowerCase()}</td>
                    <td className="small mono" style={{ maxWidth: 380, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(e.details)}</td>
                    <td className="mono small" title={e.hash}>{e.hash.slice(0, 10)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
