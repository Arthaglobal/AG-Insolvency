'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorBanner, onDate, TopBar } from '../../../components/ui';
import { errorMessage, post } from '../../../lib/api';
import { useMe } from '../../../lib/use-me';

interface Preview { debtorName: string; ownerOrg: string; capacity: string; label: string; invitedBy: string | null; expiresAt: string; needsApproval: boolean }

/** Accepting an invitation: only the person it was sent to, once, before it expires. */
export default function InvitationPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { me, loading } = useMe();
  const [p, setP] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me) post<Preview>('/invitations/preview', { token }).then(setP).catch((e) => setError(errorMessage(e)));
  }, [me, token]);

  const accept = async () => {
    setBusy(true); setError(null);
    try {
      const r = await post<{ caseId: string; assignmentId: string; state: string }>('/invitations/accept', { token });
      if (r.state === 'ACTIVE') router.push(`/cases/${r.caseId}?as=${r.assignmentId}`);
      else setError('Accepted. The appointed professional must approve your access before you can open the case.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <TopBar me={me} />
      <main className="wrap" style={{ maxWidth: 560 }}>
        <div className="page-head"><div><h1 className="co-name">Invitation to a case</h1></div></div>
        {loading ? <p className="note">Checking your sign-in…</p> : !me ? (
          <div className="banner info">Sign in first with the email this invitation was sent to, then open the link again. <Link href="/">Sign in</Link></div>
        ) : (
          <>
            <ErrorBanner message={error} />
            {p && (
              <div className="card">
                <dl className="kv">
                  <dt>Case</dt><dd>{p.debtorName}</dd>
                  <dt>Handled by</dt><dd>{p.ownerOrg}</dd>
                  <dt>You will act as</dt><dd>{p.label}</dd>
                  <dt>Invited by</dt><dd>{p.invitedBy ?? '—'}</dd>
                  <dt>Valid until</dt><dd>{onDate(p.expiresAt)}</dd>
                </dl>
                {p.needsApproval && <div className="note">After you accept, the appointed professional approves your access.</div>}
                <div className="form-actions"><button className="btn primary" onClick={() => void accept()} disabled={busy}>{busy ? 'Accepting…' : 'Accept'}</button></div>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
