import { describe, expect, it } from 'vitest';
import { assertSafeToStart, isDevelopmentMachine, startupProblems, switchActive } from './machine';

const ALL_ON = { DEV_AUTH: 'true', COC_SYNTHETIC_RULES: 'on', COC_ALLOW_TEST_CONFIRM: 'on' };

describe('machine marker and test switches (AGI-021)', () => {
  it('starts with every switch on when the machine is marked development', () => {
    expect(startupProblems({ ...ALL_ON, AGI_MACHINE: 'development' })).toEqual([]);
    expect(() => assertSafeToStart({ ...ALL_ON, AGI_MACHINE: 'Development ' })).not.toThrow();
  });

  it('refuses to start with any switch on and no marker (today only NODE_ENV guarded this)', () => {
    for (const [name, value] of Object.entries(ALL_ON)) {
      const problems = startupProblems({ [name]: value });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(name);
      expect(problems[0]).toContain('AGI_MACHINE=development');
    }
    expect(() => assertSafeToStart(ALL_ON)).toThrow(/will not start[\s\S]*DEV_AUTH[\s\S]*COC_SYNTHETIC_RULES[\s\S]*COC_ALLOW_TEST_CONFIRM/);
  });

  it('refuses to start with a switch on on a live machine', () => {
    expect(startupProblems({ DEV_AUTH: 'true', AGI_MACHINE: 'live' })).toHaveLength(1);
  });

  it('refuses development marker in a production build', () => {
    const p = startupProblems({ COC_SYNTHETIC_RULES: 'on', AGI_MACHINE: 'development', NODE_ENV: 'production' });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('NODE_ENV=production');
    expect(isDevelopmentMachine({ AGI_MACHINE: 'development', NODE_ENV: 'production' })).toBe(false);
  });

  it('starts with every switch off, marked or not', () => {
    expect(startupProblems({})).toEqual([]);
    expect(startupProblems({ AGI_MACHINE: 'live' })).toEqual([]);
    expect(startupProblems({ DEV_AUTH: 'false', COC_SYNTHETIC_RULES: 'off', COC_ALLOW_TEST_CONFIRM: '' })).toEqual([]);
  });

  it('rejects an unknown marker value rather than guessing', () => {
    expect(startupProblems({ AGI_MACHINE: 'dev' })[0]).toContain('"development" or "live"');
  });

  it('a switch takes effect only with the marker', () => {
    expect(switchActive('DEV_AUTH', { DEV_AUTH: 'true' })).toBe(false);
    expect(switchActive('DEV_AUTH', { DEV_AUTH: 'true', AGI_MACHINE: 'live' })).toBe(false);
    expect(switchActive('DEV_AUTH', { DEV_AUTH: 'true', AGI_MACHINE: 'development' })).toBe(true);
    expect(switchActive('COC_SYNTHETIC_RULES', { COC_SYNTHETIC_RULES: 'on', AGI_MACHINE: 'development' })).toBe(true);
    expect(switchActive('COC_ALLOW_TEST_CONFIRM', { COC_ALLOW_TEST_CONFIRM: 'true', AGI_MACHINE: 'development' })).toBe(false);
  });
});
