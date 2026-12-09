import { describe, expect, it } from 'vitest';
import { canVerify, eventProblems, isOfficialUrl, joinAction, verifyProblems } from './calendar-rules';

const at = new Date('2026-12-10T10:30:00+05:30');

describe('official links', () => {
  it('recognises tribunal websites', () => {
    expect(isOfficialUrl('https://nclt.gov.in/vc-links')).toBe(true);
    expect(isOfficialUrl('https://nclat.nic.in/display-board')).toBe(true);
    expect(isOfficialUrl('https://zoom.us/j/123')).toBe(false);
    expect(isOfficialUrl('http://nclt.gov.in')).toBe(false);
    expect(isOfficialUrl('https://nclt.gov.in.evil.example')).toBe(false);
  });
});

describe('entering events', () => {
  it('refuses a provider link on a tribunal hearing', () => {
    const p = eventProblems({ type: 'TRIBUNAL_HEARING', title: 'Hearing', startsAt: at, endsAt: null, officialUrl: 'https://nclt.gov.in/x', providerUrl: 'https://zoom.us/j/1' });
    expect(p.some((m) => m.includes('official route'))).toBe(true);
  });
  it('refuses a non-tribunal official link on a hearing', () => {
    expect(eventProblems({ type: 'TRIBUNAL_HEARING', title: 'Hearing', startsAt: at, endsAt: null, officialUrl: 'https://example.com/x', providerUrl: null })).toHaveLength(1);
  });
  it('accepts a CoC meeting with a provider link', () => {
    expect(eventProblems({ type: 'COC_MEETING', title: '1st CoC', startsAt: at, endsAt: new Date(at.getTime() + 3600e3), officialUrl: null, providerUrl: 'https://zoom.us/j/1' })).toEqual([]);
  });
  it('refuses an end before the start', () => {
    expect(eventProblems({ type: 'DEADLINE', title: 'X', startsAt: at, endsAt: new Date(at.getTime() - 1), officialUrl: null, providerUrl: null })).toHaveLength(1);
  });
});

describe('verifying', () => {
  it('needs an official link to verify a hearing for joining', () => {
    expect(verifyProblems({ type: 'TRIBUNAL_HEARING', officialUrl: null }, 'VERIFIED')).toHaveLength(1);
    expect(verifyProblems({ type: 'TRIBUNAL_HEARING', officialUrl: null }, 'PHYSICAL_ONLY')).toEqual([]);
  });
  it('cannot verify a cancelled or rescheduled event', () => {
    expect(canVerify('CANCELLED')).toBe(false);
    expect(canVerify('SUPERSEDED')).toBe(false);
    expect(canVerify('PROPOSED')).toBe(true);
  });
});

describe('join button', () => {
  it('offers nothing until verified', () => {
    expect(joinAction({ type: 'TRIBUNAL_HEARING', state: 'PROPOSED', officialUrl: 'https://nclt.gov.in/x', providerUrl: null }).kind).toBe('NONE');
  });
  it('opens only the official route for a hearing', () => {
    expect(joinAction({ type: 'TRIBUNAL_HEARING', state: 'VERIFIED', officialUrl: 'https://nclt.gov.in/x', providerUrl: null })).toEqual({ kind: 'OPEN', url: 'https://nclt.gov.in/x', official: true });
  });
  it('keeps link-unavailable and in-person states actionable but not joinable', () => {
    expect(joinAction({ type: 'TRIBUNAL_HEARING', state: 'LINK_UNAVAILABLE', officialUrl: null, providerUrl: null }).kind).toBe('NONE');
    expect(joinAction({ type: 'COC_MEETING', state: 'PHYSICAL_ONLY', officialUrl: null, providerUrl: null }).kind).toBe('NONE');
  });
  it('never opens a superseded event', () => {
    expect(joinAction({ type: 'COC_MEETING', state: 'SUPERSEDED', officialUrl: null, providerUrl: 'https://zoom.us/j/1' }).kind).toBe('NONE');
  });
});
