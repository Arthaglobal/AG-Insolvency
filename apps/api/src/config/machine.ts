/**
 * Test switches and the machine marker (AGI-021, AGI-037).
 *
 * Three switches exist only to try the product out: one-click header sign-in (DEV_AUTH=true), made-up
 * CoC rules (COC_SYNTHETIC_RULES=on) and confirming outcomes under those rules (COC_ALLOW_TEST_CONFIRM=on).
 * They must never be on where a real case is kept. Leaving NODE_ENV unset is not enough to show that a
 * machine is a developer's PC, so the machine must say so itself:
 *
 *   AGI_MACHINE=development   a developer's PC or a test run; the switches may be on
 *   AGI_MACHINE=live          (or unset) any machine that holds, or may hold, a real case; switches refused
 *
 * The API refuses to start if a switch is on and the machine is not marked as development, and each
 * switch is also checked again where it is used, so a switch turned on later still has no effect.
 */
type Env = Record<string, string | undefined>;

export const MACHINE_SETTING = 'AGI_MACHINE';
const KNOWN_MACHINES = ['development', 'live'] as const;

export const TEST_SWITCHES = [
  { name: 'DEV_AUTH', on: 'true', what: 'one-click test sign-in (x-user-email header)' },
  { name: 'COC_SYNTHETIC_RULES', on: 'on', what: 'made-up CoC rules' },
  { name: 'COC_ALLOW_TEST_CONFIRM', on: 'on', what: 'confirming outcomes under made-up CoC rules' },
] as const;

export type TestSwitch = (typeof TEST_SWITCHES)[number]['name'];

/** True only on a machine explicitly marked AGI_MACHINE=development, and never in a production build. */
export function isDevelopmentMachine(env: Env = process.env): boolean {
  return env[MACHINE_SETTING]?.trim().toLowerCase() === 'development' && env.NODE_ENV !== 'production';
}

/** Whether a test switch is set to on (whatever the machine). */
export function switchSet(name: TestSwitch, env: Env = process.env): boolean {
  const s = TEST_SWITCHES.find((x) => x.name === name)!;
  return env[name]?.trim().toLowerCase() === s.on;
}

/** Whether a test switch takes effect: set to on, and the machine is marked as development. */
export function switchActive(name: TestSwitch, env: Env = process.env): boolean {
  return switchSet(name, env) && isDevelopmentMachine(env);
}

/** Reasons the API must not start with these settings; empty when it may. */
export function startupProblems(env: Env = process.env): string[] {
  const problems: string[] = [];
  const marker = env[MACHINE_SETTING]?.trim().toLowerCase();
  if (marker && !(KNOWN_MACHINES as readonly string[]).includes(marker)) {
    problems.push(`${MACHINE_SETTING} must be "development" or "live" (it is set to something else).`);
  }
  const on = TEST_SWITCHES.filter((s) => switchSet(s.name, env));
  if (on.length && !isDevelopmentMachine(env)) {
    const why = env.NODE_ENV === 'production'
      ? 'this is a production build (NODE_ENV=production)'
      : `this machine is not marked as development (${MACHINE_SETTING}=development)`;
    for (const s of on) problems.push(`${s.name} is on (${s.what}), but ${why}.`);
  }
  return problems;
}

/** Throws, with every reason, if the API must not start. Called first thing in main.ts. */
export function assertSafeToStart(env: Env = process.env): void {
  const problems = startupProblems(env);
  if (!problems.length) return;
  throw new Error(
    'AG Insolvency API will not start:\n  - ' + problems.join('\n  - ') +
    `\nEither turn these switches off in apps/api/.env, or, only on a developer's PC or test machine that holds no real case, add ${MACHINE_SETTING}=development.`,
  );
}
