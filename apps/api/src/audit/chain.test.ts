import { describe, expect, it } from 'vitest';
import { canonicalJson, eventHash, GENESIS, StoredEvent, verifyChain } from './chain';

function build(n: number): StoredEvent[] {
  const out: StoredEvent[] = [];
  let prev = GENESIS;
  for (let i = 1; i <= n; i++) {
    const e = { caseId: 'case-1', seq: i, actorId: 'u1', capacity: 'RP', action: `ACTION_${i}`, entityType: 'Case', entityId: 'case-1', details: { b: i, a: [1, { y: 2, x: 1 }] }, at: new Date(Date.UTC(2026, 11, 5, 10, i)) };
    const hash = eventHash(prev, e);
    out.push({ ...e, prevHash: prev, hash });
    prev = hash;
  }
  return out;
}

describe('canonical JSON', () => {
  it('ignores key order', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  });
});

describe('audit chain', () => {
  it('verifies an intact chain', () => {
    expect(verifyChain(build(5))).toEqual({ ok: true, count: 5 });
  });
  it('detects a changed entry', () => {
    const c = build(4);
    c[2] = { ...c[2], details: { b: 999 } };
    const r = verifyChain(c);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.brokenAtSeq).toBe(3);
  });
  it('detects a removed entry', () => {
    const c = build(4);
    c.splice(1, 1);
    const r = verifyChain(c);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.brokenAtSeq).toBe(3);
  });
  it('detects a changed capacity claim', () => {
    const c = build(3);
    c[0] = { ...c[0], capacity: 'COORDINATOR' };
    expect(verifyChain(c).ok).toBe(false);
  });
});
