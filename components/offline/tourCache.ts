/**
 * Narration saved for offline listening (F26, ADR-060). A student saves a guided tour while
 * online; its Polly audio is fetched once and kept in the browser's Cache Storage, under a
 * same-origin key that the offline worker never touches. With no connection the tour plays the
 * saved audio, so a student on paid or patchy data can listen again for free. Nothing leaves the
 * device, and a saved tour can be removed at any time.
 */

import type { TactileDoc } from "@unseen/tactile-schema";
import type { DocSource } from "@/components/lab/source";
import { NO_ROOM } from "./words";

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

/** What a tour is about, kept with its sound so that it opens and plays with no connection. */
export interface TourAbout {
  title: string;
  /** Where its diagram opens again (`addressOf` in openable.ts). */
  href: string;
  /** The diagram itself. */
  doc: TactileDoc;
  /** Where the diagram came from: the same in every voice, so any saved voice can be found by it. */
  source: DocSource;
  /** The narrator it was saved in. */
  voice: string;
}

/** A tour saved by an earlier version has its title and perhaps its address, and nothing else about it. */
export interface SavedTour
  extends Pick<TourAbout, "title">, Partial<Omit<TourAbout, "title">> {
  key: string;
  savedAt: string;
  bytes: number;
  steps: SavedStep[];
}

type CacheLike = Pick<Cache, "match" | "put" | "delete" | "keys">;
type Fetcher = (url: string) => Promise<Pick<Response, "ok" | "blob">>;

/** A stable key for one tour in one voice: the same diagram in another voice is another tour. */
export function tourKey(
  source: unknown,
  voice: string,
  style: string,
  speed: number,
): string {
  const text = JSON.stringify([source, voice, style, speed]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return `t${h.toString(36)}`;
}

const stepsUrl = (key: string) => `${PREFIX}${key}/steps.json`;
const isFull = (error: unknown) =>
  error instanceof DOMException && error.name === "QuotaExceededError";

/**
 * Fetch every step's audio once and keep it with the steps. Returns the saved tour. All of it arrives before
 * the first copy is written, so a failed download leaves an earlier copy as it was.
 */
export async function saveTour(
  cache: CacheLike,
  key: string,
  about: TourAbout,
  steps: readonly {
    text: string;
    at?: [number, number] | null;
    audioUrl: string | null;
  }[],
  fetcher: Fetcher,
  now = new Date(),
): Promise<SavedTour> {
  let bytes = 0;
  const sounds = new Map<string, Blob>();
  const saved: SavedStep[] = [];
  for (const [i, { text, at, audioUrl }] of steps.entries()) {
    const audioKey = audioUrl ? `${PREFIX}${key}/${i}` : null;
    if (audioUrl && audioKey) {
      const res = await fetcher(audioUrl);
      if (!res.ok) throw new Error(`Step ${i + 1} could not be downloaded.`);
      const blob = await res.blob();
      bytes += blob.size;
      if (bytes > MAX_SAVED_BYTES)
        throw new Error("This tour is too large to save.");
      sounds.set(audioKey, blob);
    }
    saved.push({ text, ...(at !== undefined ? { at } : {}), audioKey });
  }
  const tour: SavedTour = {
    ...about,
    key,
    savedAt: now.toISOString(),
    bytes,
    steps: saved,
  };
  try {
    for (const [audioKey, blob] of sounds)
      await cache.put(
        audioKey,
        new Response(blob, {
          headers: { "content-type": blob.type || "audio/mpeg" },
        }),
      );
    await cache.put(
      stepsUrl(key),
      new Response(JSON.stringify(tour), {
        headers: { "content-type": "application/json" },
      }),
    );
  } catch (error) {
    // Sound without its steps cannot play and only takes up room.
    if (!(await cache.match(stepsUrl(key)))) await removeTour(cache, key);
    throw isFull(error) ? new Error(NO_ROOM) : error;
  }
  return tour;
}

/** The saved tour, or null when it was never saved (or its audio was cleared by the browser). */
export async function loadTour(
  cache: CacheLike,
  key: string,
): Promise<SavedTour | null> {
  const res = await cache.match(stepsUrl(key));
  if (!res) return null;
  const tour = (await res.json().catch(() => null)) as SavedTour | null;
  if (!tour || !Array.isArray(tour.steps)) return null;
  for (const s of tour.steps)
    if (s.audioKey && !(await cache.match(s.audioKey))) return null;
  return tour;
}

/** The audio of one saved step as a Blob, for an object URL. */
export async function stepAudio(
  cache: CacheLike,
  audioKey: string,
): Promise<Blob | null> {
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

/** Every saved tour of one diagram, in any voice. `key` finds a copy that was saved without its source. */
export async function toursOf(
  cache: CacheLike,
  source: DocSource,
  key: string | null,
): Promise<SavedTour[]> {
  const same = JSON.stringify(source);
  return (await listTours(cache)).filter(
    (t) => t.key === key || JSON.stringify(t.source) === same,
  );
}

/** Remove a saved tour and its audio. */
export async function removeTour(cache: CacheLike, key: string): Promise<void> {
  for (const req of await cache.keys()) {
    const url = typeof req === "string" ? req : req.url;
    if (url.includes(`${PREFIX}${key}/`)) await cache.delete(req);
  }
}
