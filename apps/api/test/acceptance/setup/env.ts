/**
 * Where the acceptance tests run: a separate test database (never the live `agi`), reached with the
 * same roles as the live one. Connection strings are built in memory and never printed.
 *
 *   AGI_TEST_DATABASE_URL       owner connection to the test database (migrations, seed, checks)
 *   AGI_TEST_APP_DATABASE_URL   application-role connection to the test database (the API under test)
 *
 * If these are not set, they are made from DATABASE_URL and APP_DATABASE_URL in apps/api/.env (or the
 * file named by AGI_ENV_FILE) with the database name changed to AGI_TEST_DB (default agi_test).
 * Whatever the source, the database name must end in "_test", or nothing runs.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

export const API_DIR = resolve(__dirname, '..', '..', '..');
export const TEST_PORT = Number(process.env.AGI_TEST_PORT ?? 4199);
export const BASE = `http://127.0.0.1:${TEST_PORT}/api`;

function envFile(): string | null {
  if (process.env.AGI_ENV_FILE) return process.env.AGI_ENV_FILE;
  const here = join(API_DIR, '.env');
  if (existsSync(here)) return here;
  // In a git worktree the .env lives only in the main checkout.
  try {
    const common = execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: API_DIR, encoding: 'utf8' }).trim();
    const main = join(dirname(common), 'apps', 'api', '.env');
    if (existsSync(main)) return main;
  } catch { /* not a git checkout */ }
  return null;
}

function fromEnvFile(name: string): string | undefined {
  const f = envFile();
  if (!f) return undefined;
  return parseEnv(readFileSync(f, 'utf8'))[name];
}

export function dbName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
}

function withDb(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

export interface TestDb { ownerUrl: string; appUrl: string; name: string; serverUrl: string }

export function testDb(): TestDb {
  const name = process.env.AGI_TEST_DB ?? 'agi_test';
  const owner = process.env.AGI_TEST_DATABASE_URL ?? (fromEnvFile('DATABASE_URL') && withDb(fromEnvFile('DATABASE_URL')!, name));
  const app = process.env.AGI_TEST_APP_DATABASE_URL ?? (fromEnvFile('APP_DATABASE_URL') && withDb(fromEnvFile('APP_DATABASE_URL')!, name));
  if (!owner || !app) {
    throw new Error('No test database connection: set AGI_TEST_DATABASE_URL and AGI_TEST_APP_DATABASE_URL, or have DATABASE_URL and APP_DATABASE_URL in apps/api/.env.');
  }
  for (const u of [owner, app]) {
    if (!/_test$/.test(dbName(u))) throw new Error(`Refusing to run: the acceptance tests use only a database whose name ends in "_test" (got "${dbName(u)}").`);
  }
  if (dbName(owner) !== dbName(app)) throw new Error('The owner and application connections point at different databases.');
  return { ownerUrl: owner, appUrl: app, name: dbName(owner), serverUrl: withDb(owner, 'postgres') };
}
