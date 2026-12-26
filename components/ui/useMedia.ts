"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether a media query matches, for layouts that change what is rendered and not only how (a
 * phone's "Task 2 of 5" picker). The server render assumes it does not match.
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
