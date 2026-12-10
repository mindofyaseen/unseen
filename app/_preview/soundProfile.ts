"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_SOUND_PROFILE, cleanSoundProfile, type SoundProfile } from "@unseen/engine";

/**
 * The student's personal sound profile (pitch, range, stereo or mono, curve speed), kept in this
 * browser only (localStorage). Explore, joining a class and the challenge read it when they start.
 */

const KEY = "unseen.sound";
let cached: SoundProfile | null = null;
const listeners = new Set<() => void>();

export function loadSoundProfile(): SoundProfile {
  if (cached) return cached;
  try {
    cached = cleanSoundProfile(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    cached = DEFAULT_SOUND_PROFILE;
  }
  return cached;
}

export function saveSoundProfile(next: Partial<SoundProfile>): SoundProfile {
  cached = cleanSoundProfile({ ...loadSoundProfile(), ...next });
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Private mode: the profile lasts for this page only.
  }
  listeners.forEach((l) => l());
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cached = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSoundProfile(): [SoundProfile, (next: Partial<SoundProfile>) => void] {
  const profile = useSyncExternalStore(subscribe, loadSoundProfile, () => DEFAULT_SOUND_PROFILE);
  const set = useCallback((next: Partial<SoundProfile>) => void saveSoundProfile(next), []);
  return [profile, set];
}
