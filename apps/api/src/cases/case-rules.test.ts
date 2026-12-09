import { describe, expect, it } from 'vitest';
import { debtorIdKind, normaliseDocket, processDay, versionMatches } from './case-rules';

describe('debtor identifiers', () => {
  it('accepts a well-formed CIN, ignoring case and spaces', () => {
    expect(debtorIdKind('U74899DL2002PTC114606')).toBe('CIN');
    expect(debtorIdKind(' u74899dl2002ptc114606 ')).toBe('CIN');
  });
  it('accepts an LLPIN', () => {
    expect(debtorIdKind('aab-1234')).toBe('LLPIN');
  });
  it('rejects malformed values', () => {
    expect(debtorIdKind('U74899DL2002PTC11460')).toBeNull();
    expect(debtorIdKind('X74899DL2002PTC114606')).toBeNull();
    expect(debtorIdKind('')).toBeNull();
  });
});

describe('dockets', () => {
  it('treats spacing and case variants as the same docket', () => {
    expect(normaliseDocket('CP (IB) No. 123/7/HDB/2026')).toBe(normaliseDocket('cp(ib)  no.123 / 7 /hdb/2026'));
  });
});

describe('If-Match', () => {
  it('matches plain and quoted versions', () => {
    expect(versionMatches('3', 3)).toBe(true);
    expect(versionMatches('"3"', 3)).toBe(true);
    expect(versionMatches('W/"3"', 3)).toBe(true);
  });
  it('refuses a missing or stale version', () => {
    expect(versionMatches(undefined, 3)).toBe(false);
    expect(versionMatches('2', 3)).toBe(false);
  });
});

describe('process day', () => {
  it('counts the day after the commencement date as day 1, in IST', () => {
    const start = new Date('2026-12-01T00:00:00+05:30');
    expect(processDay(start, new Date('2026-12-01T23:00:00+05:30'))).toBe(0);
    expect(processDay(start, new Date('2026-12-05T10:00:00+05:30'))).toBe(4);
    // 20:00 UTC on 4 Dec is already 5 Dec in India.
    expect(processDay(start, new Date('2026-12-04T20:00:00Z'))).toBe(4);
  });
});
