import { randomUUID } from 'node:crypto';
import { Tx } from '../prisma/prisma.service';
import { DocumentStorage, sha256Hex } from './storage';

export interface NewVersion {
  caseId: string;
  documentId: string;
  fileName: string;
  contentType: string;
  body: Buffer;
  verification: 'UNVERIFIED' | 'IBBI_COPY' | 'ISSUER_MATCHED';
  sourceFetchedAt?: Date | null;
  uploadedById: string;
}

/**
 * Stores a file as the next version of a document: into quarantine first, then into the vault once
 * the scanner says it is clean (locally at once; on AWS when GuardDuty has tagged it — see settle()).
 * The version row records the hash, so later tampering with the stored bytes can be detected.
 */
export async function storeVersion(tx: Tx, storage: DocumentStorage, v: NewVersion) {
  const sha256 = sha256Hex(v.body);
  const last = await tx.documentVersion.findFirst({ where: { documentId: v.documentId }, orderBy: { versionNo: 'desc' }, select: { versionNo: true } });
  const versionNo = (last?.versionNo ?? 0) + 1;
  const storageKey = `${v.caseId}/${v.documentId}/${versionNo}-${randomUUID()}`;
  await storage.putQuarantine(storageKey, v.body, v.contentType, sha256);
  const verdict = await storage.verdict(storageKey);
  if (verdict === 'CLEAN') await storage.promote(storageKey, storageKey);
  if (verdict === 'INFECTED') await storage.deleteQuarantine(storageKey);
  return tx.documentVersion.create({
    data: {
      documentId: v.documentId, caseId: v.caseId, versionNo, fileName: v.fileName, contentType: v.contentType, size: v.body.length, sha256,
      storageKey, scanVerdict: verdict, verification: v.verification, sourceFetchedAt: v.sourceFetchedAt ?? null, uploadedById: v.uploadedById,
    },
  });
}

/** For a version still waiting for its scan: asks again and moves it to the vault when clean. */
export async function settle(tx: Tx, storage: DocumentStorage, version: { id: string; storageKey: string; scanVerdict: string }) {
  if (version.scanVerdict !== 'PENDING') return version.scanVerdict;
  const verdict = await storage.verdict(version.storageKey);
  if (verdict === 'PENDING') return verdict;
  if (verdict === 'CLEAN') await storage.promote(version.storageKey, version.storageKey);
  if (verdict === 'INFECTED') await storage.deleteQuarantine(version.storageKey);
  await tx.documentVersion.update({ where: { id: version.id }, data: { scanVerdict: verdict } });
  return verdict;
}

/** File names are shown and used for downloads: keep them printable and short. */
export const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 180) || 'document';
