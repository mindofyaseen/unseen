"use client";

import { cleanSoundProfile, type SoundProfile } from "@unseen/engine";
import { deviceSetting, useDeviceSetting } from "./store";

/**
 * How diagrams sound and feel to this student, kept in this browser only. Explore, a live class, the
 * challenge and Voice settings all read and change the same two settings.
 */

/** Pitch, range, stereo or mono and curve speed (ADR-033). */
const profile = deviceSetting("unseen.sound", (raw) => cleanSoundProfile(raw));
export const loadSoundProfile = profile.load;
export const saveSoundProfile = (next: Partial<SoundProfile>): SoundProfile =>
  profile.save({ ...profile.load(), ...next });
export const useSoundProfile = (): SoundProfile => useDeviceSetting(profile);

/** Musical or precise notes, and vibration where the device has it. */
export interface Feel {
  style: "musical" | "precise";
  haptics: boolean;
}
const feel = deviceSetting<Feel>("unseen.feel", (raw) => {
  const f = (raw ?? {}) as Partial<Feel>;
  return {
    style: f.style === "precise" ? "precise" : "musical",
    haptics: f.haptics !== false,
  };
});
export const saveFeel = (next: Partial<Feel>): Feel =>
  feel.save({ ...feel.load(), ...next });
export const useFeel = (): Feel => useDeviceSetting(feel);
