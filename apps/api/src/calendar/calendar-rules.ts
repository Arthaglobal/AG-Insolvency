/**
 * Calendar rules (SC-04, TRB-01, TRB-02). Pure: no database.
 *
 * A listed date is not a verified date; a working link does not mean lawful notice; opening a
 * hearing link never marks an appearance. Rescheduling supersedes the old event instead of editing
 * it, so the earlier schedule is never lost.
 */

export type EventType = 'COC_MEETING' | 'TRIBUNAL_HEARING' | 'DEADLINE' | 'OTHER';
export type EventState = 'PROPOSED' | 'VERIFIED' | 'LINK_UNAVAILABLE' | 'PHYSICAL_ONLY' | 'CANCELLED' | 'SUPERSEDED';

export const STATE_LABEL: Record<EventState, string> = {
  PROPOSED: 'Not yet verified',
  VERIFIED: 'Verified',
  LINK_UNAVAILABLE: 'Verified – joining link not yet available',
  PHYSICAL_ONLY: 'Verified – in person only',
  CANCELLED: 'Cancelled',
  SUPERSEDED: 'Rescheduled',
};

/** Hosts whose links count as official tribunal routes. Other hosts are provider links. */
const OFFICIAL_HOSTS = [/(^|\.)nclt\.gov\.in$/i, /(^|\.)nclat\.nic\.in$/i, /(^|\.)sci\.gov\.in$/i, /(^|\.)ecourts\.gov\.in$/i, /(^|\.)gov\.in$/i, /(^|\.)nic\.in$/i];

export function isOfficialUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && OFFICIAL_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Problems with an event as entered, in plain words. */
export function eventProblems(e: { type: EventType; title: string; startsAt: Date; endsAt: Date | null; officialUrl: string | null; providerUrl: string | null }): string[] {
  const out: string[] = [];
  if (!e.title.trim()) out.push('Give the event a title.');
  if (Number.isNaN(e.startsAt.getTime())) out.push('Enter a valid start date and time.');
  if (e.endsAt && e.endsAt.getTime() <= e.startsAt.getTime()) out.push('The end must be after the start.');
  if (e.officialUrl && !isHttpsUrl(e.officialUrl)) out.push('The official link must start with https://.');
  if (e.officialUrl && e.type === 'TRIBUNAL_HEARING' && !isOfficialUrl(e.officialUrl)) {
    out.push("The official hearing link must be on the tribunal's own website (for example nclt.gov.in). Put other links under the meeting link.");
  }
  if (e.providerUrl && !isHttpsUrl(e.providerUrl)) out.push('The meeting link must start with https://.');
  if (e.type === 'TRIBUNAL_HEARING' && e.providerUrl) out.push('A tribunal hearing uses only the official route; leave the meeting link empty.');
  return out;
}

/** Verification outcomes a checker may record, from a proposed (or already verified) event. */
export const VERIFY_TO: readonly EventState[] = ['VERIFIED', 'LINK_UNAVAILABLE', 'PHYSICAL_ONLY'];

export function canVerify(state: EventState): boolean {
  return state === 'PROPOSED' || VERIFY_TO.includes(state);
}

export function verifyProblems(e: { type: EventType; officialUrl: string | null }, to: EventState): string[] {
  if (!VERIFY_TO.includes(to)) return ['Choose verified, link not yet available, or in person only.'];
  if (to === 'VERIFIED' && e.type === 'TRIBUNAL_HEARING' && !e.officialUrl) return ['A hearing verified for joining online needs its official link. Otherwise choose "link not yet available" or "in person only".'];
  return [];
}

export const isLive = (s: EventState) => s !== 'CANCELLED' && s !== 'SUPERSEDED';

/** What the Join button may do. It only ever opens the route; it never records attendance. */
export function joinAction(e: { type: EventType; state: EventState; officialUrl: string | null; providerUrl: string | null }):
  | { kind: 'OPEN'; url: string; official: boolean }
  | { kind: 'NONE'; reason: string } {
  if (!isLive(e.state)) return { kind: 'NONE', reason: STATE_LABEL[e.state] };
  if (e.state === 'PROPOSED') return { kind: 'NONE', reason: 'Not yet verified. Check the cause list or notice before relying on it.' };
  if (e.state === 'PHYSICAL_ONLY') return { kind: 'NONE', reason: 'In person only.' };
  if (e.state === 'LINK_UNAVAILABLE') return { kind: 'NONE', reason: 'The joining link is not yet available.' };
  if (e.type === 'TRIBUNAL_HEARING') {
    return e.officialUrl ? { kind: 'OPEN', url: e.officialUrl, official: true } : { kind: 'NONE', reason: 'No official link recorded.' };
  }
  if (e.providerUrl) return { kind: 'OPEN', url: e.providerUrl, official: false };
  if (e.officialUrl) return { kind: 'OPEN', url: e.officialUrl, official: true };
  return { kind: 'NONE', reason: 'No joining link recorded.' };
}
