// India Code (indiacode.nic.in), the Legislative Department's official repository of central Acts:
// the current consolidated text of the Code, taken once (owner's decision, 14 Dec 2026) because
// IBBI's latest consolidation is up to 12.08.2021. Requests go one at a time, at least
// IBBI_MIN_INTERVAL_SECONDS (5 s) apart, to indiacode.nic.in only.
import { decodeEntities } from './law-rules';
import { Fetcher } from './law-library';

export const INDIA_CODE_IBC = 'https://www.indiacode.nic.in/handle/123456789/2154';

export function isIndiaCodeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'www.indiacode.nic.in' || u.hostname === 'indiacode.nic.in');
  } catch { return false; }
}

export interface IndiaCodeFile { url: string; label: string; bitstream: number | null }

/**
 * The PDF files listed on an India Code Act page (bitstream links), in page order, with their link
 * text. The consolidated text is the one under the highest bitstream number of the Act's handle
 * (India Code adds a new file for each update; /1/ is the Act as passed).
 */
export function parseIndiaCodeFiles(html: string, pageUrl: string): IndiaCodeFile[] {
  const out: IndiaCodeFile[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+\.pdf[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(html.replace(/<!--[\s\S]*?-->/g, '')));) {
    let url: string;
    try { url = new URL(decodeEntities(m[1]), pageUrl).toString(); } catch { continue; }
    if (!isIndiaCodeUrl(url) || !/\/bitstream\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    const b = url.match(/\/bitstream\/123456789\/\d+\/(\d+)\//);
    out.push({ url, label: decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(), bitstream: b ? Number(b[1]) : null });
  }
  return out;
}

/** "Last Update 18-8-2021" printed at the head of India Code's consolidated PDFs, as an ISO date. */
export function indiaCodeLastUpdate(text: string): string | null {
  const m = text.slice(0, 3000).match(/Last\s+Update[d]?\s*:?\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{4})/i);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Polite fetcher for indiacode.nic.in (same interface as IbbiService for the law library). */
export class IndiaCodeFetcher implements Fetcher {
  private last = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private polite<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const gap = Number(process.env.IBBI_MIN_INTERVAL_SECONDS ?? 5) * 1000;
      const wait = this.last + gap - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      try { return await fn(); } finally { this.last = Date.now(); }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
  private async get(url: string, max: number) {
    if (!isIndiaCodeUrl(url)) throw new Error('Only indiacode.nic.in addresses can be fetched here.');
    const res = await fetch(url, { headers: { 'user-agent': process.env.IBBI_CONTACT ?? 'AG Insolvency law library', accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(300_000) });
    if (!isIndiaCodeUrl(res.url || url)) throw new Error('India Code redirected to another website; nothing was fetched.');
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > max) throw new Error('The file is too large.');
    return { status: res.status, contentType: res.headers.get('content-type') ?? '', body };
  }
  async fetchPage(url: string) {
    const r = await this.polite(() => this.get(url, 5 * 1024 * 1024));
    return { status: r.status, html: r.body.toString('utf8') };
  }
  async download(url: string, max = 150 * 1024 * 1024) {
    const fetchedAt = new Date();
    const r = await this.polite(() => this.get(url, max));
    if (r.status !== 200) throw new Error(`India Code answered with status ${r.status}.`);
    if (!r.body.subarray(0, 1024).toString('latin1').includes('%PDF-')) throw new Error(`India Code returned something other than a PDF (${r.contentType}).`);
    return { body: r.body, fetchedAt };
  }
}
