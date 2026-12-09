// Fetches IBBI's CIRP Corner page for one CIN, shows what the parser reads, and saves the raw page
// as a test fixture (apps/api/src/ibbi/fixtures/<CIN>.html). Use it when IBBI changes its layout,
// then add a test for the saved page. One request; it does not touch the database.
//   pnpm ibbi:probe U17111TG2010PTC012345
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cirpCornerUrl, parseCirpCorner } from '../src/ibbi/ibbi-rules';

async function main() {
  try { process.loadEnvFile('.env'); } catch { /* optional */ }
  const cin = (process.argv[2] ?? '').trim().toUpperCase();
  if (!/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(cin)) throw new Error('Usage: pnpm ibbi:probe <CIN>');
  const url = cirpCornerUrl(cin);
  const res = await fetch(url, { headers: { 'user-agent': process.env.IBBI_CONTACT ?? 'AG Insolvency (probe)' }, signal: AbortSignal.timeout(20_000) });
  const html = await res.text();
  const dir = join(__dirname, '..', 'src', 'ibbi', 'fixtures');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${cin}.html`), html);
  console.log(`HTTP ${res.status}, ${html.length} characters, saved to src/ibbi/fixtures/${cin}.html`);
  console.log(JSON.stringify(parseCirpCorner(html, url), null, 2));
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
