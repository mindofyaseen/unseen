import { DEFAULT_SONIFY, type SonifyConfig } from "./sonify";

/**
 * Personal sound profile (product review idea F). Hearing differs from student to student: some
 * hear low notes better, some find a wide pitch range tiring, some hear with one ear only, and some
 * need a curve played more slowly. The profile changes how a diagram is turned into sound, never
 * what the diagram says. It is kept in the student's own browser and changed by voice or on the
 * Voice page.
 */

export type PitchLevel = "low" | "normal" | "high";
export type PitchRange = "narrow" | "normal" | "wide";
export type StereoMode = "full" | "gentle" | "mono";
export type SweepSpeed = "slow" | "normal" | "fast";

export interface SoundProfile {
  /** Where the middle of the y axis sounds: low 165 Hz, normal 440 Hz, high 660 Hz. */
  pitch: PitchLevel;
  /** How far the bottom and top of the y axis are apart: one, two or three octaves. */
  range: PitchRange;
  /** How far left and right are spread. Mono plays every point in both ears. */
  stereo: StereoMode;
  /** How fast whole curves and paths are played (the challenge reveal and the legend). */
  sweep: SweepSpeed;
}

export const DEFAULT_SOUND_PROFILE: SoundProfile = { pitch: "normal", range: "normal", stereo: "full", sweep: "normal" };

export const SOUND_CHANGES = ["lowerPitch", "higherPitch", "widerRange", "narrowerRange", "mono", "stereo", "slowerSweep", "fasterSweep", "resetSound"] as const;
export type SoundChange = (typeof SOUND_CHANGES)[number];

const PITCHES: readonly PitchLevel[] = ["low", "normal", "high"];
const RANGES: readonly PitchRange[] = ["narrow", "normal", "wide"];
const SWEEPS: readonly SweepSpeed[] = ["slow", "normal", "fast"];
const STEREOS: readonly StereoMode[] = ["full", "gentle", "mono"];

const CENTER_HZ: Record<PitchLevel, number> = { low: 165, normal: 440, high: 660 };
const OCTAVES: Record<PitchRange, number> = { narrow: 1, normal: 2, wide: 3 };
const PAN: Record<StereoMode, number> = { full: DEFAULT_SONIFY.panWidth, gentle: 0.5, mono: 0 };
const SWEEP_FACTOR: Record<SweepSpeed, number> = { slow: 1.6, normal: 1, fast: 0.6 };

/** Read any stored value into a valid profile; unknown fields fall back to the default. */
export function cleanSoundProfile(raw: unknown): SoundProfile {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => ((all as readonly unknown[]).includes(v) ? (v as T) : d);
  return {
    pitch: pick(r.pitch, PITCHES, DEFAULT_SOUND_PROFILE.pitch),
    range: pick(r.range, RANGES, DEFAULT_SOUND_PROFILE.range),
    stereo: pick(r.stereo, STEREOS, DEFAULT_SOUND_PROFILE.stereo),
    sweep: pick(r.sweep, SWEEPS, DEFAULT_SOUND_PROFILE.sweep),
  };
}

/** The sonification settings for a profile. The default profile gives exactly `DEFAULT_SONIFY`. */
export function sonifyFor(profile: SoundProfile): SonifyConfig {
  const p = cleanSoundProfile(profile);
  const half = 2 ** (OCTAVES[p.range] / 2);
  const round = (v: number) => Math.round(Math.min(2500, Math.max(80, v)));
  return { lowHz: round(CENTER_HZ[p.pitch] / half), highHz: round(CENTER_HZ[p.pitch] * half), panWidth: PAN[p.stereo] };
}

/** How long to play a whole curve or path that takes `seconds` at normal speed. */
export function sweepSeconds(seconds: number, profile: SoundProfile): number {
  return Number((seconds * SWEEP_FACTOR[cleanSoundProfile(profile).sweep]).toFixed(2));
}

const step = <T>(all: readonly T[], current: T, by: -1 | 1): T => all[Math.min(all.length - 1, Math.max(0, all.indexOf(current) + by))]!;

/** Apply one spoken change. A change past the end (lower than low) keeps the profile as it is. */
export function applySoundChange(profile: SoundProfile, change: SoundChange): SoundProfile {
  const p = cleanSoundProfile(profile);
  switch (change) {
    case "lowerPitch":
      return { ...p, pitch: step(PITCHES, p.pitch, -1) };
    case "higherPitch":
      return { ...p, pitch: step(PITCHES, p.pitch, 1) };
    case "widerRange":
      return { ...p, range: step(RANGES, p.range, 1) };
    case "narrowerRange":
      return { ...p, range: step(RANGES, p.range, -1) };
    case "mono":
      return { ...p, stereo: "mono" };
    case "stereo":
      return { ...p, stereo: "full" };
    case "slowerSweep":
      return { ...p, sweep: step(SWEEPS, p.sweep, -1) };
    case "fasterSweep":
      return { ...p, sweep: step(SWEEPS, p.sweep, 1) };
    case "resetSound":
      return { ...DEFAULT_SOUND_PROFILE };
  }
}

/** A short spoken description of a profile, for the confirmation and the Voice page. */
export function describeSoundProfile(profile: SoundProfile): string {
  const p = cleanSoundProfile(profile);
  const c = sonifyFor(p);
  const stereo =
    p.stereo === "mono" ? "mono, so left and right are not heard; say where am I to hear the position" : p.stereo === "gentle" ? "gentle stereo" : "full stereo";
  return `Pitch ${p.pitch}, from ${c.lowHz} to ${c.highHz} hertz, ${stereo}, ${p.sweep} curve speed.`;
}

/** "lower the pitch", "mono", "play curves slower", "reset the sound". */
export function soundChange(t: string): SoundChange | null {
  const sound = "(the )?(pitch|sound|sounds|tone|tones|notes?)";
  if (new RegExp(`^(make |set )?${sound} (lower|deeper)$|^lower ${sound}$|^(a )?(lower|deeper) (pitch|sound|tone|tones|notes?)$|^${sound} (is |are )?too high$`).test(t)) return "lowerPitch";
  if (new RegExp(`^(make |set )?${sound} higher$|^raise ${sound}$|^(a )?higher (pitch|sound|tone|tones|notes?)$|^${sound} (is |are )?too (low|deep)$`).test(t)) return "higherPitch";
  if (/^(a )?wider (pitch )?range$|^(make the )?(pitch )?range wider$/.test(t)) return "widerRange";
  if (/^(a )?(narrower|smaller) (pitch )?range$|^(make the )?(pitch )?range (narrower|smaller)$/.test(t)) return "narrowerRange";
  if (/^((use|switch to|turn on|change to) )?mono( sound| audio| mode)?$|^i (can )?(only )?hear (with|in|from) one ear$|^one ear( mode)?$/.test(t)) return "mono";
  if (/^((use|switch to|turn on|change to|back to) )?stereo( sound| audio| mode)?$|^(turn off|stop) mono( sound| audio| mode)?$/.test(t)) return "stereo";
  if (/^(play )?(the )?(curves?|graphs?|sweeps?|paths?) (more )?slow(er|ly)$|^slower (curves?|sweeps?)$/.test(t)) return "slowerSweep";
  if (/^(play )?(the )?(curves?|graphs?|sweeps?|paths?) (more )?(faster|quickly|quicker)$|^faster (curves?|sweeps?)$/.test(t)) return "fasterSweep";
  if (/^(reset|restore) (the |my )?(sound|sounds|audio|tones?)( settings| profile)?$|^default sound(s)?$/.test(t)) return "resetSound";
  return null;
}
