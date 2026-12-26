import { useSyncExternalStore } from "react";

/**
 * The offline worker (`public/sw.js`, ADR-038) as the pages see it: whether this browser can keep offline
 * copies, and the way to ask for one.
 */

/** This browser cannot keep copies, they are still being prepared or the worker is in charge of them. */
export type WorkerState = "cannot" | "preparing" | "ready";

let registration: ServiceWorkerRegistration | null = null;
let failed = false;
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};
const fail = () => {
  failed = true;
  changed();
};

const container = () =>
  typeof caches === "undefined" ? undefined : navigator.serviceWorker;
const inCharge = () => container()?.controller ?? registration?.active ?? null;

function workerState(): WorkerState {
  if (!container()) return "cannot";
  if (inCharge()) return "ready";
  return failed ? "cannot" : "preparing";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Where the worker stands now. Null while the server renders, which cannot know. */
export const useWorker = (): WorkerState | null =>
  useSyncExternalStore(subscribe, workerState, () => null);

/**
 * Register the worker and follow it until it is in charge. The site layout calls this once. Only a
 * production build has files that never change under one name, so only there can copies be kept.
 */
export async function startWorker(): Promise<void> {
  const workers = container();
  if (!workers) return;
  workers.addEventListener("controllerchange", changed);
  if (process.env.NODE_ENV !== "production") return fail();
  try {
    registration = await workers.register("/sw.js");
  } catch {
    return fail();
  }
  const coming = registration.installing ?? registration.waiting;
  coming?.addEventListener("statechange", () => {
    if (coming.state !== "redundant") changed();
    else if (navigator.onLine) fail();
    // The connection dropped part way. The files that arrived stay, and the rest follows when it is back.
    else addEventListener("online", () => void startWorker(), { once: true });
  });
  changed();
}

/** The worker in charge, once it is. Null when there will be none. */
export const whenInCharge = () =>
  new Promise<ServiceWorker | null>((resolve) => {
    const look = () => {
      if (workerState() === "preparing") return;
      listeners.delete(look);
      resolve(inCharge());
    };
    listeners.add(look);
    look();
  });

/** One request to the worker. Its reply, or null when the browser stopped it part way. */
function ask(
  worker: ServiceWorker,
  paths: readonly string[],
  onSaved: (path: string) => void,
): Promise<{ full: boolean } | null> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const end = (reply: { full: boolean } | null) => {
      port1.close();
      resolve(reply);
    };
    port1.onmessage = ({
      data,
    }: MessageEvent<
      { type: "saved"; path: string } | { type: "done"; full: boolean }
    >) =>
      data.type === "saved" ? onSaved(data.path) : end({ full: data.full });
    port1.addEventListener("close", () => end(null));
    worker.postMessage({ type: "save-pages", paths: [...paths] }, [port2]);
  });
}

/** How long to wait before asking again: a phone needs a moment to go from one network to another. */
const PAUSES_MS = [1000, 4000];

/**
 * Have the worker save pages, each with every file it needs. `onSaved` hears each page once it is whole.
 * What did not arrive is asked for again, so that one bad second does not end a download, unless the device
 * is offline or has no room left. Says whether it has no room. The copies themselves say what is saved
 * (`device.ts`).
 */
export async function savePages(
  paths: readonly string[],
  onSaved?: (path: string) => void,
): Promise<{ full: boolean }> {
  const left = new Set(paths);
  for (const pause of [0, ...PAUSES_MS]) {
    if (pause) await new Promise((over) => void setTimeout(over, pause));
    const worker = await whenInCharge();
    if (!worker) break;
    const reply = await ask(worker, [...left], (path) => {
      left.delete(path);
      onSaved?.(path);
    });
    if (reply?.full) return { full: true };
    if (!left.size || !navigator.onLine) break;
  }
  return { full: false };
}
