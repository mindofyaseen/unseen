"use client";

/**
 * Lite mode (Unseen 2.0, item 4.3): for old phones and slow or paid data. On when the person turns it
 * on, or when the browser asks to save data. Unseen 2.0 pages then use shorter sounds and fewer
 * samples; the 3D UI can read the same flag (`isLite()`) to skip its world.
 */
export const LITE_KEY = "unseen.v2.lite";

export function isLite(): boolean {
  try {
    const saved = localStorage.getItem(LITE_KEY);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // No storage: fall back to the browser's hint.
  }
  const c = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return !!c?.saveData;
}

export function setLite(on: boolean): void {
  try {
    localStorage.setItem(LITE_KEY, on ? "1" : "0");
  } catch {
    // Private mode: lasts for this page only.
  }
  dispatchEvent(new Event("unseen:lite"));
}

export function subscribeLite(fn: () => void): () => void {
  addEventListener("unseen:lite", fn);
  addEventListener("storage", fn);
  return () => {
    removeEventListener("unseen:lite", fn);
    removeEventListener("storage", fn);
  };
}
