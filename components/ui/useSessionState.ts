"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const read = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * A value kept for this tab (sessionStorage): it outlives a visit to another page and Back, not the
 * tab. The server render and a first visit get `initial`; `parse` checks what was stored and returns
 * null for anything it does not trust. Safe to use in many places at once.
 */
export function useSessionState<T>(
  key: string,
  initial: T,
  parse: (raw: unknown) => T | null,
): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const value = useMemo(() => {
    if (!raw) return initial;
    try {
      return parse(JSON.parse(raw)) ?? initial;
    } catch {
      return initial;
    }
  }, [raw, initial, parse]);
  const set = useCallback(
    (next: T) => {
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage blocked: the page still works, it just does not remember.
      }
      for (const l of listeners) l();
    },
    [key],
  );
  return [value, set];
}
