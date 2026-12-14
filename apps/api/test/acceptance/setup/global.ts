/**
 * Starts a separate copy of the built API (dist/main.js) on its own port against the test database,
 * with the test switches on and this run marked as development. The live API on port 4100 and the
 * live database are not touched. Mail and documents go to a temporary folder.
 */
import { ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { API_DIR, BASE, TEST_PORT, testDb } from './env';

let api: ChildProcess | undefined;
let work: string | undefined;
let log = '';

async function healthy(): Promise<boolean> {
  try { return (await fetch(`${BASE}/health`)).ok; } catch { return false; }
}

export async function setup(project: TestProject) {
  const db = testDb();
  const main = join(API_DIR, 'dist', 'main.js');
  if (!existsSync(main)) throw new Error('Build the API first (pnpm --filter @agi/api build).');
  if (await healthy()) throw new Error(`Something already answers on port ${TEST_PORT}; stop it or set AGI_TEST_PORT.`);
  work = mkdtempSync(join(tmpdir(), 'agi-acceptance-'));
  // Only what the API needs: nothing from the live .env (the working folder has none).
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE,
    NODE_ENV: 'test', PORT: String(TEST_PORT),
    DATABASE_URL: db.ownerUrl, APP_DATABASE_URL: db.appUrl,
    AGI_MACHINE: 'development', DEV_AUTH: 'true', COC_SYNTHETIC_RULES: 'on', COC_ALLOW_TEST_CONFIRM: 'on',
    MAIL_DRIVER: 'file', LOCAL_MAIL_DIR: join(work, 'mail'), LOCAL_STORAGE_DIR: join(work, 'documents'),
    CASELAW_AUTORESUME: 'off', CASELAW_LIBRARY_DIR: join(work, 'library'), IBBI_FETCH: 'off',
    APP_URL: 'http://localhost:3199',
  };
  api = spawn(process.execPath, [main], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  api.stdout?.on('data', (d) => { log += d; });
  api.stderr?.on('data', (d) => { log += d; });
  const until = Date.now() + 90_000;
  while (!(await healthy())) {
    if (api.exitCode !== null) throw new Error(`The test API stopped while starting:\n${log.slice(-3000)}`);
    if (Date.now() > until) throw new Error(`The test API did not start within 90 s:\n${log.slice(-3000)}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  project.provide('storageDir', join(work, 'documents'));
  project.provide('mailDir', join(work, 'mail'));
}

export async function teardown() {
  api?.kill();
  await new Promise((r) => setTimeout(r, 500));
  if (work && !process.env.AGI_TEST_KEEP) rmSync(work, { recursive: true, force: true });
}

declare module 'vitest' {
  export interface ProvidedContext { storageDir: string; mailDir: string }
}
