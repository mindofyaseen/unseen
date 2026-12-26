"use client";

import { useSyncExternalStore } from "react";

/**
 * One setting kept on this device (localStorage): read once, shared by everything on the page and by
 * other tabs. `clean` turns whatever was stored, or null, into a valid value, so nothing that uses the
 * setting has to check it. In private mode the setting lasts for this page only.
 */
export interface DeviceSetting<T> {
  load(): T;
  save(next: T): T;
  subscribe(listener: () => void): () => void;
  /** The value before anything is read: the server's render and a first visit. */
  initial: T;
}

export function deviceSetting<T>(
  key: string,
  clean: (raw: unknown) => T,
  /** Runs after each save, for a value something else reads too. */
  saved?: (value: T) => void,
): DeviceSetting<T> {
  const initial = clean(null);
  let cached: { value: T } | null = null;
  const listeners = new Set<() => void>();

  const load = () => {
    if (cached) return cached.value;
    try {
      cached = {
        value: clean(JSON.parse(localStorage.getItem(key) ?? "null")),
      };
    } catch {
      cached = { value: initial };
    }
    return cached.value;
  };
  return {
    initial,
    load,
    save(next) {
      cached = { value: clean(next) };
      try {
        localStorage.setItem(key, JSON.stringify(cached.value));
        saved?.(cached.value);
      } catch {
        // Private mode or storage full: kept for this page only.
      }
      listeners.forEach((l) => l());
      return cached.value;
    },
    subscribe(listener) {
      const onStorage = (e: StorageEvent) => {
        if (e.key !== key) return;
        cached = null;
        listener();
      };
      listeners.add(listener);
      addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        removeEventListener("storage", onStorage);
      };
    },
  };
}

export function useDeviceSetting<T>(setting: DeviceSetting<T>): T {
  return useSyncExternalStore(
    setting.subscribe,
    setting.load,
    () => setting.initial,
  );
}
