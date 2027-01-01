import { useCallback, useSyncExternalStore } from "react";

/** Fast listener mode ("Point first"): its own key, so the studio state stays as it is. */
export const FAST_STORAGE_KEY = "unseen.v2.cloud.fast";

/** Reads the saved setting. Anything but "1" means off, the default. */
export const loadFast = (raw: string | null): boolean => raw === "1";
export const saveFast = (on: boolean): string => (on ? "1" : "0");

/** What is said first and what waits for "Say more". With no core the whole answer is said at once. */
export function splitAnswer(answer: string, core: string | undefined, fast: boolean): { first: string; more: string } {
  if (!fast || !core) return { first: answer, more: "" };
  return { first: core, more: answer };
}

let cache: boolean | null = null;
const listeners = new Set<() => void>();
const local = () => (typeof window === "undefined" ? null : window.localStorage);

function current(): boolean {
  if (cache === null) {
    try {
      cache = loadFast(local()?.getItem(FAST_STORAGE_KEY) ?? null);
    } catch {
      cache = false;
    }
  }
  return cache;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** The "Point first" setting, kept on this device. The server and the first render see it off. */
export function useFastListener(): [boolean, (on: boolean) => void] {
  const fast = useSyncExternalStore(subscribe, current, () => false);
  const setFast = useCallback((on: boolean) => {
    cache = on;
    try {
      local()?.setItem(FAST_STORAGE_KEY, saveFast(on));
    } catch {
      // Storage may be blocked. The setting still holds for this visit.
    }
    listeners.forEach((l) => l());
  }, []);
  return [fast, setFast];
}
