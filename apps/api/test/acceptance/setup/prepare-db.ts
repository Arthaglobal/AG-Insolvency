/**
 * Creates (or re-creates) the acceptance-test database from scratch: empty database, every migration,
 * the database protections (row-level security, append-only audit) and the made-up test data.
 * Touches only a database whose name ends in "_test" (see env.ts); the live `agi` is never opened.
 *
 *   pnpm --filter @agi/api test:acceptance:prepare
 */
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { API_DIR, testDb } from './env';

const db = testDb();
if (!/^[a-z0-9_]+_test$/.test(db.name)) throw new Error('Unexpected test database name.');

function run(label: string, args: string[]) {
  console.log(`- ${label}`);
  const r = spawnSync('pnpm', ['exec', ...args], {
    cwd: API_DIR, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: db.ownerUrl, APP_DATABASE_URL: db.appUrl },
  });
  if (r.status !== 0) {
    // Prisma's own messages; they name the database but carry no password.
    console.error((r.stdout ?? '') + (r.stderr ?? ''));
    throw new Error(`${label} failed.`);
  }
}

async function main() {
  const server = new PrismaClient({ datasourceUrl: db.serverUrl });
  try {
    console.log(`Preparing the test database "${db.name}" (the live database is not touched).`);
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${db.name}" WITH (FORCE)`);
    await server.$executeRawUnsafe(`CREATE DATABASE "${db.name}"`);
  } finally {
    await server.$disconnect();
  }
  run('migrations', ['prisma', 'migrate', 'deploy']);
  run('protections (row-level security, append-only audit)', ['prisma', 'db', 'execute', '--file', 'prisma/sql/protect.sql', '--schema', 'prisma/schema.prisma']);
  run('test data', ['tsx', 'prisma/seed.ts']);
  console.log('Test database ready.');
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
