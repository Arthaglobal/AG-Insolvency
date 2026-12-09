import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, GetObjectTaggingCommand, HeadObjectCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type Verdict = 'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED';

/**
 * Two areas: uploads land in quarantine and are scanned there; only clean files are copied into
 * the vault, which is what users download from. Nothing outside the API can write to either.
 */
export interface DocumentStorage {
  readonly name: string;
  putQuarantine(key: string, body: Buffer, contentType: string, sha256: string): Promise<void>;
  /** Malware verdict for a quarantined file; PENDING while the scan has not finished. */
  verdict(key: string): Promise<Verdict>;
  promote(quarantineKey: string, vaultKey: string): Promise<void>;
  deleteQuarantine(key: string): Promise<void>;
  /** A short-lived download link, or null when the file must be streamed through the API. */
  downloadUrl(vaultKey: string, fileName: string, contentType: string, disposition?: 'attachment' | 'inline'): Promise<string | null>;
  readVault(vaultKey: string): Promise<Buffer>;
  /** Whether the vault still holds the file and its size (the vault check). */
  inVault(vaultKey: string): Promise<{ present: boolean; size: number | null }>;
  /** Only when a removed subscriber's company is purged; documents are otherwise never deleted. */
  deleteVault(vaultKey: string): Promise<void>;
}

/** Standard antivirus test file (harmless); lets the local scanner be tested end to end. */
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export const sha256Hex = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** "inline" opens a PDF in the browser's viewer for reading; anything else is downloaded. */
export function contentDisposition(fileName: string, disposition: 'attachment' | 'inline' = 'attachment') {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * LOCAL DEVELOPMENT AND TESTS ONLY. Files live in a folder; the "scanner" flags only the EICAR
 * test string. Refused in production, where uploads go to S3 and GuardDuty scans them.
 */
export class LocalStorage implements DocumentStorage {
  readonly name = 'local';
  constructor(private readonly root: string) {}

  private path(area: 'quarantine' | 'vault', key: string) {
    const p = resolve(this.root, area, key);
    if (!p.startsWith(resolve(this.root, area))) throw new Error('Invalid storage key.');
    return p;
  }

  async putQuarantine(key: string, body: Buffer) {
    const p = this.path('quarantine', key);
    await fs.mkdir(dirname(p), { recursive: true });
    await fs.writeFile(p, body);
  }

  async verdict(key: string): Promise<Verdict> {
    const body = await fs.readFile(this.path('quarantine', key));
    return body.includes(EICAR) ? 'INFECTED' : 'CLEAN';
  }

  async promote(quarantineKey: string, vaultKey: string) {
    const dst = this.path('vault', vaultKey);
    await fs.mkdir(dirname(dst), { recursive: true });
    await fs.copyFile(this.path('quarantine', quarantineKey), dst);
    await this.deleteQuarantine(quarantineKey);
  }

  async deleteQuarantine(key: string) {
    await fs.rm(this.path('quarantine', key), { force: true });
  }

  async downloadUrl() {
    return null;
  }

  async deleteVault(vaultKey: string) {
    await fs.rm(this.path('vault', vaultKey), { force: true });
  }

  readVault(vaultKey: string) {
    return fs.readFile(this.path('vault', vaultKey));
  }

  async inVault(vaultKey: string) {
    try { const st = await fs.stat(this.path('vault', vaultKey)); return { present: st.isFile(), size: st.size }; } catch { return { present: false, size: null }; }
  }
}

/**
 * AWS: quarantine and vault are separate S3 buckets. GuardDuty Malware Protection for S3 scans
 * each object put into quarantine and tags it with GuardDutyMalwareScanStatus.
 */
export class S3Storage implements DocumentStorage {
  readonly name = 's3';
  private readonly s3: S3Client;

  constructor(private readonly quarantineBucket: string, private readonly vaultBucket: string, region: string) {
    this.s3 = new S3Client({ region });
  }

  async putQuarantine(key: string, body: Buffer, contentType: string, sha256: string) {
    await this.s3.send(new PutObjectCommand({
      Bucket: this.quarantineBucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ChecksumSHA256: Buffer.from(sha256, 'hex').toString('base64'),
    }));
  }

  async verdict(key: string): Promise<Verdict> {
    const tags = await this.s3.send(new GetObjectTaggingCommand({ Bucket: this.quarantineBucket, Key: key }));
    const status = tags.TagSet?.find((t) => t.Key === 'GuardDutyMalwareScanStatus')?.Value;
    if (!status) return 'PENDING';
    if (status === 'NO_THREATS_FOUND') return 'CLEAN';
    if (status === 'THREATS_FOUND') return 'INFECTED';
    return 'FAILED'; // UNSUPPORTED, ACCESS_DENIED or FAILED: never released without a clean scan.
  }

  async promote(quarantineKey: string, vaultKey: string) {
    await this.s3.send(new CopyObjectCommand({
      Bucket: this.vaultBucket,
      Key: vaultKey,
      CopySource: `${this.quarantineBucket}/${encodeURIComponent(quarantineKey).replace(/%2F/g, '/')}`,
      TaggingDirective: 'REPLACE',
      ChecksumAlgorithm: 'SHA256',
    }));
    await this.deleteQuarantine(quarantineKey);
  }

  async deleteQuarantine(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.quarantineBucket, Key: key }));
  }

  downloadUrl(vaultKey: string, fileName: string, contentType: string, disposition: 'attachment' | 'inline' = 'attachment') {
    return getSignedUrl(this.s3, new GetObjectCommand({
      Bucket: this.vaultBucket,
      Key: vaultKey,
      ResponseContentDisposition: contentDisposition(fileName, disposition),
      ResponseContentType: contentType,
    }), { expiresIn: 300 });
  }

  async deleteVault(vaultKey: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.vaultBucket, Key: vaultKey }));
  }

  async inVault(vaultKey: string) {
    try {
      const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.vaultBucket, Key: vaultKey }));
      return { present: true, size: h.ContentLength ?? null };
    } catch (e) {
      if ((e as { name?: string }).name === 'NotFound' || (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return { present: false, size: null };
      throw e;
    }
  }

  async readVault(vaultKey: string) {
    const out = await this.s3.send(new GetObjectCommand({ Bucket: this.vaultBucket, Key: vaultKey }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }
}

export const DOCUMENT_STORAGE = Symbol('DOCUMENT_STORAGE');

export function storageFromEnv(): DocumentStorage {
  const driver = process.env.STORAGE_DRIVER ?? (process.env.NODE_ENV === 'production' ? 's3' : 'local');
  if (driver === 's3') {
    const { QUARANTINE_BUCKET, DOCUMENTS_BUCKET, AWS_REGION } = process.env;
    if (!QUARANTINE_BUCKET || !DOCUMENTS_BUCKET || !AWS_REGION) {
      throw new Error('S3 document storage needs QUARANTINE_BUCKET, DOCUMENTS_BUCKET and AWS_REGION.');
    }
    return new S3Storage(QUARANTINE_BUCKET, DOCUMENTS_BUCKET, AWS_REGION);
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Local document storage is for development only; set STORAGE_DRIVER=s3.');
  }
  return new LocalStorage(process.env.LOCAL_STORAGE_DIR ?? join(tmpdir(), 'agi-documents'));
}
