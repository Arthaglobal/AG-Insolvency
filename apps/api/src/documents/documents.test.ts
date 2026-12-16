import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentDisposition, LocalStorage, sha256Hex, storageFromEnv } from './storage';
import { safeFileName, settle, storeVersion } from './vault';

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/** Just enough of a Prisma transaction for storeVersion and settle. */
function fakeTx() {
  const rows: Record<string, unknown>[] = [];
  const tx = {
    documentVersion: {
      findFirst: async ({ where }: { where: { documentId: string } }) => {
        const mine = rows.filter((r) => r.documentId === where.documentId).sort((a, b) => (b.versionNo as number) - (a.versionNo as number));
        return mine[0] ?? null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => { const r = { id: `v${rows.length + 1}`, ...data }; rows.push(r); return r; },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(rows.find((r) => r.id === where.id)!, data),
    },
  };
  return { tx: tx as never, rows };
}

describe('file names and downloads', () => {
  it('keeps file names printable and short', () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j.pdf')).toBe('a_b_c_d_e_f_g_h_i_j.pdf');
    expect(safeFileName('line\nbreak.txt')).toBe('line_break.txt');
    expect(safeFileName('')).toBe('document');
    expect(safeFileName('x'.repeat(300))).toHaveLength(180);
  });

  it('sends an ASCII fallback and the UTF-8 name', () => {
    expect(contentDisposition('Notice "3".pdf')).toBe(`attachment; filename="Notice _3_.pdf"; filename*=UTF-8''Notice%20%223%22.pdf`);
    expect(contentDisposition('सूचना.pdf', 'inline')).toMatch(/^inline; filename="_+\.pdf"; filename\*=UTF-8''%E0/);
  });

  it('hashes bytes with SHA-256', () => {
    expect(sha256Hex(Buffer.from('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('local document storage and the vault', () => {
  let root: string;
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'agi-docs-')); });
  afterEach(() => { rmSync(root, { recursive: true, force: true }); delete process.env.STORAGE_DRIVER; });

  it('refuses a storage key that climbs out of its folder', async () => {
    const s = new LocalStorage(root);
    await expect(s.putQuarantine('../../outside.txt', Buffer.from('x'))).rejects.toThrow('Invalid storage key.');
    expect(() => s.readVault('../quarantine/x')).toThrow('Invalid storage key.');
  });

  it('stores a clean file in the vault, numbered and hashed', async () => {
    const s = new LocalStorage(root);
    const { tx, rows } = fakeTx();
    const v1 = await storeVersion(tx, s, { caseId: 'c1', documentId: 'd1', fileName: 'a.txt', contentType: 'text/plain', body: Buffer.from('first'), verification: 'UNVERIFIED', uploadedById: 'u1' });
    const v2 = await storeVersion(tx, s, { caseId: 'c1', documentId: 'd1', fileName: 'a.txt', contentType: 'text/plain', body: Buffer.from('second'), verification: 'UNVERIFIED', uploadedById: 'u1' });
    expect([v1.versionNo, v2.versionNo]).toEqual([1, 2]);
    expect(v1.scanVerdict).toBe('CLEAN');
    expect(v1.sha256).toBe(sha256Hex(Buffer.from('first')));
    expect(v1.size).toBe(5);
    expect((await s.readVault(v2.storageKey as string)).toString()).toBe('second');
    expect(existsSync(join(root, 'quarantine', v1.storageKey as string))).toBe(false);
    expect(rows).toHaveLength(2);
  });

  it('keeps an infected file out of the vault and records the verdict', async () => {
    const s = new LocalStorage(root);
    const { tx } = fakeTx();
    const v = await storeVersion(tx, s, { caseId: 'c1', documentId: 'd2', fileName: 'eicar.txt', contentType: 'text/plain', body: Buffer.from(EICAR), verification: 'UNVERIFIED', uploadedById: 'u1' });
    expect(v.scanVerdict).toBe('INFECTED');
    expect(await s.inVault(v.storageKey as string)).toEqual({ present: false, size: null });
    expect(existsSync(join(root, 'quarantine', v.storageKey as string))).toBe(false);
  });

  it('settles a version still waiting for its scan, once', async () => {
    const s = new LocalStorage(root);
    await s.putQuarantine('c1/d3/1-x', Buffer.from('late file'));
    const { tx, rows } = fakeTx();
    rows.push({ id: 'v9', documentId: 'd3', versionNo: 1, storageKey: 'c1/d3/1-x', scanVerdict: 'PENDING' });
    expect(await settle(tx, s, { id: 'v9', storageKey: 'c1/d3/1-x', scanVerdict: 'PENDING' })).toBe('CLEAN');
    expect(rows[0].scanVerdict).toBe('CLEAN');
    expect((await s.readVault('c1/d3/1-x')).toString()).toBe('late file');
    expect(await settle(tx, s, { id: 'v9', storageKey: 'c1/d3/1-x', scanVerdict: 'CLEAN' })).toBe('CLEAN');
  });

  it('uses local storage on a developer PC', () => {
    expect(storageFromEnv().name).toBe('local');
  });
});
