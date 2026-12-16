import { describe, expect, it } from 'vitest';
import { directorGuide } from '../advice/director-guide';
import { MODEL_PLAN, missingChapters } from './model-plan';

describe('model resolution plan', () => {
  it('has unique chapter keys, each with guidance and a basis', () => {
    expect(new Set(MODEL_PLAN.map((c) => c.key)).size).toBe(MODEL_PLAN.length);
    for (const c of MODEL_PLAN) {
      expect(c.guidance.length, c.key).toBeGreaterThan(20);
      expect(c.basis.trim(), c.key).not.toBe('');
    }
  });

  it('lists the mandatory chapters still empty, ignoring blanks', () => {
    const mandatory = MODEL_PLAN.filter((c) => c.mandatory);
    expect(missingChapters({})).toEqual(mandatory.map((c) => c.title));
    const filled = Object.fromEntries(mandatory.map((c) => [c.key, 'Some text']));
    expect(missingChapters(filled)).toEqual([]);
    expect(missingChapters({ ...filled, [mandatory[0].key]: '   ' })).toEqual([mandatory[0].title]);
  });
});

describe("suspended director's guide", () => {
  it('tells an MSME promoter they may bid, and others about section 29A', () => {
    const titles = (msme: boolean) => directorGuide({ msme }).flatMap((s) => s.items.map((i) => i.title));
    expect(titles(true)).toContain('MSME: you may bid');
    expect(titles(false)).not.toContain('MSME: you may bid');
    expect(titles(false)).toContain('Bidding');
  });

  it('has sections with unique keys and no empty text', () => {
    const g = directorGuide({ msme: false });
    expect(new Set(g.map((s) => s.key)).size).toBe(g.length);
    for (const s of g) for (const i of s.items) expect(i.text.trim(), i.title).not.toBe('');
  });
});
