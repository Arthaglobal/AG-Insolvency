'use client';

import { FormEvent, useState } from 'react';
import { Field } from './ui';

type Step = 'password' | 'new-password' | 'code' | 'forgot' | 'reset';

/**
 * Sign-in: the email is the user name, with the password. The first time, the temporary password
 * from the invitation is replaced with one of the person's own. Someone who has set up an
 * authenticator is asked for its code. (An OTP step will be added later.)
 */
export function SignIn({ quick = [] }: { quick?: { label: string; email: string }[] }) {
  const [step, setStep] = useState<Step>('password');
  const [asBusy, setAsBusy] = useState<string | null>(null);
  // On a developer's PC only: one click as a test account (Admin, Maker, Checker …).
  const signInAs = async (u: { label: string; email: string }) => {
    setError(null);
    setAsBusy(u.email);
    try {
      const res = await fetch('/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step: 'as', email: u.email }) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) { setError(r.message ?? 'Sign-in did not complete. Try again.'); return; }
      window.location.assign('/');
    } catch { setError('Sign-in did not complete. Try again.'); } finally { setAsBusy(null); }
  };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if ((step === 'new-password' || step === 'reset') && newPassword !== confirm) { setError('The two passwords are not the same.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/auth/signin', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ step, email, password, newPassword, code }),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) { setError(r.message ?? 'Sign-in did not complete. Try again.'); return; }
      if (r.done) { window.location.assign('/'); return; }
      setNote(r.message ?? (r.next === 'reset' ? 'If the email has an account, a code has been sent to it.' : r.next === 'new-password' ? 'Welcome. Choose your own password to replace the temporary one.' : null));
      setStep(r.next);
      setCode('');
      if (r.next === 'password') { setPassword(''); setNewPassword(''); setConfirm(''); }
    } catch {
      setError('Sign-in did not complete. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form-grid" style={{ gridTemplateColumns: '1fr' }} noValidate>
      {quick.length > 0 && step === 'password' && (
        <div style={{ border: '1px dashed var(--rule)', borderRadius: 6, padding: '8px 10px', display: 'grid', gap: 6 }}>
          <div className="small"><b>Test accounts on this PC</b> (local development only; not on the live portal)</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {quick.map((u) => (
              <button key={u.email} type="button" className="btn" disabled={Boolean(asBusy)} onClick={() => void signInAs(u)} title={u.email}>
                {asBusy === u.email ? 'Signing in…' : `Sign in as ${u.label}`}
              </button>
            ))}
          </div>
        </div>
      )}
      {note && <div className="banner info"><div>{note}</div></div>}
      {error && <div className="banner error" role="alert"><div>{error}</div></div>}
      {(step === 'password' || step === 'forgot' || step === 'reset') && (
        <Field id="si-email" label="User name (your email)"><input id="si-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
      )}
      {step === 'password' && <Field id="si-pw" label="Password"><input id="si-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
      {step === 'code' && <Field id="si-code" label="Code from your authenticator app"><input id="si-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></Field>}
      {step === 'reset' && <Field id="si-rc" label="Code sent to your email"><input id="si-rc" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
      {(step === 'new-password' || step === 'reset') && (
        <>
          <Field id="si-np" label="New password (at least 12 characters: upper and lower case, a number and a symbol)"><input id="si-np" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></Field>
          <Field id="si-np2" label="New password again"><input id="si-np2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        </>
      )}
      <div className="fld" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : step === 'forgot' ? 'Send me a code' : step === 'reset' ? 'Change the password' : step === 'new-password' ? 'Save and sign in' : 'Sign in'}
        </button>
        {step === 'password' && <button type="button" className="linkbtn" onClick={() => { setStep('forgot'); setError(null); setNote(null); }}>Forgot password?</button>}
        {step !== 'password' && <button type="button" className="linkbtn" onClick={() => { setStep('password'); setError(null); setNote(null); }}>Back to sign in</button>}
      </div>
      {step === 'password' && <div className="small">No login yet? Ask the insolvency professional handling your case to invite you.</div>}
    </form>
  );
}
