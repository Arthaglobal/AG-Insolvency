const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Indian digit grouping: 10,00,000. */
export const inr = (n: number | null | undefined) => (n == null ? '—' : Number(n).toLocaleString('en-IN'));

/** "2026-10-26" → "26 Oct 2026". */
export function fdate(iso: string | null | undefined) {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Timestamp in India time: "26 Oct 2026, 15:42". */
export function fstamp(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

export const maskPan = (p?: string | null) => (p ? `${p.slice(0, 2)}•••${p.slice(5)}` : '—');

export const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);

export function displayValue(v: string | number | null | undefined, kind?: 'number' | 'date' | 'long') {
  if (v === null || v === undefined || v === '') return '—';
  if (kind === 'number') return inr(Number(v));
  if (kind === 'date') return fdate(String(v));
  return String(v);
}

/** Dates written inside a sentence from the server ("due by 2026-11-05") → "due by 05 Nov 2026". */
export const datesIn = (text: string) => text.replace(/\b(\d{4}-\d{2}-\d{2})(?!T)\b/g, (m) => fdate(m));
