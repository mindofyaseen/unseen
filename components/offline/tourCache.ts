/**
 * Narration saved for offline listening (F26, ADR-060). A student saves a guided tour while
 * online; its Polly audio is fetched once and kept in the browser's Cache Storage, under a
 * same-origin key that the offline worker never touches. With no connection the tour plays the
 * saved audio, so a student on paid or patchy data can listen again for free. Nothing leaves the
 * device, and a saved tour can be removed at any time.
 */

export const AUDIO_CACHE = "unseen-audio-v1";
const PREFIX = "/offline-audio/";
/** A tour is at most a few dozen short steps; this stops a runaway save. */
export const MAX_SAVED_BYTES = 20_000_000;

export interface SavedStep {
  text: string;
  at?: [number, number] | null;
  /** Same-origin cache key for the audio, or null when the step is read by the browser voice. */
  audioKey: string | null;
}

export interface SavedTour {
  key: string;
  title: string;
  savedAt: string;
  bytes: number;
  steps: SavedStep[];
}

type CacheLike = Pick<Cache, "match" | "put" | "delete" | "keys">;
type Fetcher = (url: string) => Promise<Pick<Response, "ok" | "blob">>;

/** A stable key for one tour in one voice: the same diagram in another voice is another tour. */
export function tourKey(source: unknown, voice: string, style: string, speed: number): string {
  const text = JSON.stringify([source, voice, style, speed]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return `t${h.toString(36)}`;
}

const stepsUrl = (key: string) => `${PREFIX}${key}/steps.json`;

/** Fetch every step's audio once and keep it with the steps. Returns the saved tour. */
export async function saveTour(
  cache: CacheLike,
  key: string,
  title: string,
  steps: readonly { text: string; at?: [number, number] | null; audioUrl: string | null }[],
  fetcher: Fetcher,
  now = new Date(),
): Promise<SavedTour> {
  let bytes = 0;
  const saved: SavedStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]!;
    let audioKey: string | null = null;
    if (s.audioUrl) {
      const res = await fetcher(s.audioUrl);
      if (!res.ok) throw new Error(`Step ${i + 1} could not be downloaded.`);
      const blob = await res.blob();
      bytes += blob.size;
      if (bytes > MAX_SAVED_BYTES) throw new Error("This tour is too large to save.");
      audioKey = `${PREFIX}${key}/${i}`;
      await cache.put(audioKey, new Response(blob, { headers: { "content-type": blob.type || "audio/mpeg" } }));
    }
    saved.push({ text: s.text, ...(s.at !== undefined ? { at: s.at } : {}), audioKey });
  }
  const tour: SavedTour = { key, title, savedAt: now.toISOString(), bytes, steps: saved };
  await cache.put(stepsUrl(key), new Response(JSON.stringify(tour), { headers: { "content-type": "application/json" } }));
  return tour;
}

/** The saved tour, or null when it was never saved (or its audio was cleared by the browser). */
export async function loadTour(cache: CacheLike, key: string): Promise<SavedTour | null> {
  const res = await cache.match(stepsUrl(key));
  if (!res) return null;
  const tour = (await res.json().catch(() => null)) as SavedTour | null;
  if (!tour || !Array.isArray(tour.steps)) return null;
  for (const s of tour.steps) if (s.audioKey && !(await cache.match(s.audioKey))) return null;
  return tour;
}

/** The audio of one saved step as a Blob, for an object URL. */
export async function stepAudio(cache: CacheLike, audioKey: string): Promise<Blob | null> {
  const res = await cache.match(audioKey);
  return res ? res.blob() : null;
}

/** Every saved tour, newest first. */
export async function listTours(cache: CacheLike): Promise<SavedTour[]> {
  const out: SavedTour[] = [];
  for (const req of await cache.keys()) {
    const url = typeof req === "string" ? req : req.url;
    const m = /\/offline-audio\/([^/]+)\/steps\.json$/.exec(url);
    if (!m) continue;
    const t = await loadTour(cache, m[1]!);
    if (t) out.push(t);
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Remove a saved tour and its audio. */
export async function removeTour(cache: CacheLike, key: string): Promise<void> {
  for (const req of await cache.keys()) {
    const url = typeof req === "string" ? req : req.url;
    if (url.includes(`${PREFIX}${key}/`)) await cache.delete(req);
  }
}

/** "1.2 megabytes" or "340 kilobytes", for speech. */
export function spokenSize(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} megabytes` : `${Math.max(1, Math.round(bytes / 1000))} kilobytes`;
}
