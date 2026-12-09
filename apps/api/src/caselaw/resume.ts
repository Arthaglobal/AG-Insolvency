// Keep-running state for the case-law library and index reads (see the comment below).
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { libraryFromEnv } from './library';

/**
 * What the administrator last asked to keep running (the library and background index reads),
 * kept in a small file beside the library so that a restart of the API — a code reload, a reboot
 * of the laptop — carries on where it was instead of silently stopping. Cleared when a run
 * finishes or is stopped.
 */
export interface Wanted { library?: { forums: string[]; userId: string }; indexers: Record<string, string>; tagRules?: number; textReader?: string }

/** Bump when the tagging rules (text-rules.ts, issues.ts) change: orders already read are re-tagged after the next start. */
export const TAG_RULES_VERSION = 4;

const file = () => join(libraryFromEnv().root ?? tmpdir(), '.keep-running.json');

export async function readWanted(): Promise<Wanted> {
  try { const w = JSON.parse(await fs.readFile(file(), 'utf8')) as Partial<Wanted>; return { ...w, indexers: w.indexers ?? {} }; } catch { return { indexers: {} }; }
}

let queue: Promise<unknown> = Promise.resolve();
/** Changes the file one writer at a time. */
export function updateWanted(change: (w: Wanted) => void): Promise<void> {
  const next = queue.then(async () => {
    const w = await readWanted();
    change(w);
    await fs.mkdir(join(file(), '..'), { recursive: true });
    await fs.writeFile(file(), JSON.stringify(w, null, 2));
  }).catch(() => undefined);
  queue = next;
  return next;
}
