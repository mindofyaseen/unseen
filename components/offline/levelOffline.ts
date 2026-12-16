/**
 * Saving a whole curriculum level for offline study (F26, ADR-064). The offline worker
 * (`public/sw.js`) does the saving, driven by `SaveLevel.tsx`; this file holds the parts that can be tested without it.
 */

/** The offline worker's cache. Must match `VERSION` in public/sw.js. */
export const OFFLINE_CACHE = "unseen-offline-v1";

/**
 * Measured 2026-12-16: 29 lessons took 1.5 MB and 5 took 429 KB. The site's own scripts are already
 * saved when the offline worker installs, so a lesson adds its page and a few scripts of its own.
 */
const SHARED_BYTES = 150_000;
const LESSON_BYTES = 55_000;

/** The pages a level needs: the Learn index and each of its lessons. */
export const levelPaths = (topicIds: readonly string[]) => ["/learn", ...topicIds.map((id) => `/learn/${id}`)];

/** An estimate before saving, in bytes. The shared part is only counted when nothing is saved yet. */
export const estimateBytes = (lessons: number, anythingSaved: boolean) => (anythingSaved ? 0 : SHARED_BYTES) + lessons * LESSON_BYTES;

/** "1.2 megabytes" or "450 kilobytes", for speech. */
export function spokenBytes(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} megabytes` : `${Math.max(1, Math.round(bytes / 1000))} kilobytes`;
}

type CacheLike = Pick<Cache, "match">;

/** How many of the paths are already saved. */
export async function countSaved(cache: CacheLike, paths: readonly string[]): Promise<number> {
  let n = 0;
  for (const p of paths) if (await cache.match(p)) n++;
  return n;
}

export type WorkerReply = { type: "progress"; saved: number; total: number } | { type: "done"; saved: number; total: number; bytes: number } | { type: "removed"; total: number };

/** Ask the active offline worker to save or remove pages; `onReply` hears each message. */
export function askWorker(type: "save-pages" | "remove-pages", paths: readonly string[], onReply: (r: WorkerReply) => void): boolean {
  const worker = typeof navigator !== "undefined" ? navigator.serviceWorker?.controller : null;
  if (!worker) return false;
  const channel = new MessageChannel();
  channel.port1.onmessage = (e: MessageEvent<WorkerReply>) => onReply(e.data);
  worker.postMessage({ type, paths: [...paths] }, [channel.port2]);
  return true;
}
