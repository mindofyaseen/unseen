"use client";

import { useSyncExternalStore } from "react";

/** What this device can do: a touch screen, and a mouse or trackpad (so most likely a keyboard). */
export interface Inputs {
  touch: boolean;
  keys: boolean;
}

const TOUCH = "(any-pointer: coarse)";
const KEYS = "(any-pointer: fine)";

let cached: Inputs | null = null;
function read(): Inputs {
  const touch = matchMedia(TOUCH).matches;
  const keys = matchMedia(KEYS).matches;
  if (!cached || cached.touch !== touch || cached.keys !== keys)
    cached = { touch, keys };
  return cached;
}

function subscribe(cb: () => void): () => void {
  const lists = [matchMedia(TOUCH), matchMedia(KEYS)];
  for (const l of lists) l.addEventListener("change", cb);
  return () => lists.forEach((l) => l.removeEventListener("change", cb));
}

/** Before the browser answers, assume both, so nothing needed is missing from the first paint. */
const BOTH: Inputs = { touch: true, keys: true };

/**
 * The Lab shows only the controls this device can use: the touch pad on a touch screen, keyboard
 * hints where there is a mouse or trackpad. A screen reader's keys always work either way.
 */
export function useInputs(): Inputs {
  return useSyncExternalStore(subscribe, read, () => BOTH);
}
