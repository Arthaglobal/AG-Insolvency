'use client';

import Link from 'next/link';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Me } from '../lib/types';

// Toast, Field, Drawer and ErrorBanner are AGCSCM's (components/ui.tsx), unchanged.

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 3600);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast" role="status" aria-live="polite" hidden={!message}>{message}</div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function Chip({ state, children }: { state: string; children?: ReactNode }) {
  return <span className={`chip ${state}`}>{children ?? state.replace(/_/g, ' ').toLowerCase()}</span>;
}

export function Field(props: { id: string; label: string; error?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`fld${props.wide ? ' wide' : ''}${props.error ? ' invalid' : ''}`}>
      <label htmlFor={props.id}>{props.label}</label>
      {props.children}
      {props.error && <div className="err">{props.error}</div>}
    </div>
  );
}

export function Drawer({ title, kicker, onClose, children }: { title: string; kicker?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="drawer-head">
          <div>
            {kicker && <div className="small">{kicker}</div>}
            <h2 id="drawer-title">{title}</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close" autoFocus>✕</button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="banner error" role="alert">{message}</div>;
}

export function TopBar({ me }: { me?: Me | null }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand"><span>AG Insolvency</span></Link>
        {me && (
          <div className="user">
            <Link href="/">Home</Link>
            {me.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') && <Link href="/cases/new">Open a case</Link>}
            {me.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') && <Link href="/practice">Practice staff</Link>}
            {me.organisations.some((o) => o.isAdmin && o.kind === 'IP_PRACTICE') && <Link href="/project">Project</Link>}
            {me.organisations.length > 0 && <Link href="/petitions/new">Follow a petition</Link>}
            {me.organisations.some((o) => o.kind === 'LAW_FIRM') && <Link href="/firm">Clients</Link>}
            <Link href="/caselaw">Case law</Link>
            {me.organisations.some((o) => o.kind === 'IP_PRACTICE') && <Link href="/law">The law</Link>}
            <span>{me.name}</span>
            <a href="/auth/logout">Sign out</a>
          </div>
        )}
      </div>
    </header>
  );
}

const IST = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const IST_DATE = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
export const when = (iso: string | null | undefined) => (iso ? `${IST.format(new Date(iso))} IST` : '—');
export const onDate = (iso: string | null | undefined) => (iso ? IST_DATE.format(new Date(iso)) : '—');
export const bytes = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
