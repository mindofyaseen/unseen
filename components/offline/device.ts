import { useSyncExternalStore } from "react";
import { pageOf } from "./openable";
import {
  AUDIO_CACHE,
  listTours,
  removeTour,
  type SavedTour,
} from "./tourCache";
import { savePages, whenInCharge, type WorkerState } from "./worker";

/** The offline worker's cache. Also in public/sw.js. */
export const OFFLINE_CACHE = "unseen-offline-v1";

/** What the worker wrote on a page's copy when it kept it (`keep` in public/sw.js). */
export interface PageCopy {
  bytes: number;
  /** Null on a copy saved before the worker wrote the day down. */
  savedAt: string | null;
}

/** What this device holds, read from the stored copies themselves. */
export interface Device {
  /** Every page that is kept, by its path. The worker keeps a page only with every file it needs. */
  pages: ReadonlyMap<string, PageCopy>;
  /** Every tour that is kept with its sound, newest first. */
  tours: readonly SavedTour[];
}

async function readPages(cache: Cache): Promise<Map<string, PageCopy>> {
  const pages = new Map<string, PageCopy>();
  await Promise.all(
    (await cache.keys()).map(async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/_next/")) return;
      const copy = await cache.match(request);
      if (!copy) return;
      pages.set(pathname, {
        bytes:
          Number(copy.headers.get("x-unseen-bytes")) ||
          (await copy.blob()).size,
        savedAt: copy.headers.get("x-unseen-saved"),
      });
    }),
  );
  return pages;
}

let device: Device | null = null;
let readings = 0;
const listeners = new Set<() => void>();

/** Read this device again, and tell everything that shows it. */
export async function readDevice(): Promise<Device> {
  const reading = ++readings;
  let now: Device = { pages: new Map(), tours: [] };
  try {
    const [pages, tours] = await Promise.all([
      caches.open(OFFLINE_CACHE).then(readPages),
      caches.open(AUDIO_CACHE).then(listTours),
    ]);
    now = { pages, tours };
  } catch {
    // A browser that keeps nothing holds nothing.
  }
  // A reading that a later one overtook says nothing new.
  if (reading === readings) {
    device = now;
    for (const listener of listeners) listener();
  }
  return now;
}

const again = () => void readDevice();
const onShow = () => {
  if (document.visibilityState === "visible") again();
};

/** Read when something starts to show it, when the worker takes over and when the learner returns to the tab. */
function subscribe(listener: () => void) {
  if (!listeners.size) {
    again();
    navigator.serviceWorker?.addEventListener("controllerchange", again);
    document.addEventListener("visibilitychange", onShow);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    navigator.serviceWorker?.removeEventListener("controllerchange", again);
    document.removeEventListener("visibilitychange", onShow);
  };
}

/** What this device holds. Null until it has been read. */
export const useDevice = (): Device | null =>
  useSyncExternalStore(
    subscribe,
    () => device,
    () => null,
  );

/** This device without the pages that cannot open yet: a copy opens only through the worker. */
export const opening = (device: Device, worker: WorkerState): Device =>
  worker === "ready" ? device : { ...device, pages: new Map() };

/** Keep one page on this device. True once it opens with no connection. */
export async function keepPage(path: string): Promise<boolean> {
  if (!(await whenInCharge())) return false;
  if ((await readDevice()).pages.has(path)) return true;
  await savePages([path]);
  return (await readDevice()).pages.has(path);
}

/** Remove kept pages. The files they share with the rest of the site stay for the pages that need them. */
export async function removePages(paths: readonly string[]): Promise<void> {
  const cache = await caches.open(OFFLINE_CACHE);
  await Promise.all(paths.map((path) => cache.delete(path)));
}

const isLesson = (path: string) => path.startsWith("/learn/");

/**
 * Remove a saved tour, and its lesson's page when that was kept for this tour alone: no other tour opens on
 * it, and no lesson is here without a tour, which would mean that a level was saved.
 */
export async function forgetTour(key: string): Promise<void> {
  const { pages, tours } = await readDevice();
  await removeTour(await caches.open(AUDIO_CACHE), key);
  const tour = tours.find((t) => t.key === key);
  const others = tours.filter((t) => t.key !== key).map(pageOf);
  const page = tour ? pageOf(tour) : "";
  const levelSaved = [...pages.keys()].some(
    (path) => isLesson(path) && path !== page && !others.includes(path),
  );
  if (isLesson(page) && !others.includes(page) && !levelSaved)
    await removePages([page]);
  await readDevice();
}
