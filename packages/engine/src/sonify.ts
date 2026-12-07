import type { Space, Vec2 } from "@unseen/tactile-schema";

/**
 * Pure mappings from document space to sound. No Web Audio here, so every rule is unit tested
 * and identical in the browser, in tests and in the Blind Persona Simulator.
 */

export interface SonifyConfig {
  /** Frequency at the bottom of the y axis (Hz). */
  lowHz: number;
  /** Frequency at the top of the y axis (Hz). Two octaves above lowHz by default. */
  highHz: number;
  /** Maximum stereo spread, 0 to 1. Slightly below 1 keeps both ears engaged. */
  panWidth: number;
}

export const DEFAULT_SONIFY: SonifyConfig = { lowHz: 220, highHz: 880, panWidth: 0.9 };

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Normalize v into [0, 1] for the range [min, max] (unclamped). */
export const unit = (v: number, min: number, max: number) => (v - min) / (max - min);

/** x position to stereo pan in [-panWidth, panWidth]: left edge is left ear. */
export function xToPan(x: number, space: Space, cfg: SonifyConfig = DEFAULT_SONIFY): number {
  return clamp(unit(x, space.x.min, space.x.max) * 2 - 1, -1, 1) * cfg.panWidth;
}

/**
 * y position to pitch on an exponential scale, so equal steps in y sound like equal musical steps.
 * Values outside the axis are clamped and reported as clipped.
 */
export function yToFrequency(y: number, space: Space, cfg: SonifyConfig = DEFAULT_SONIFY): { hz: number; clipped: boolean } {
  if (!Number.isFinite(y)) return { hz: cfg.lowHz, clipped: true };
  const t = unit(y, space.y.min, space.y.max);
  const clipped = t < 0 || t > 1;
  const tc = clamp(t, 0, 1);
  return { hz: cfg.lowHz * Math.pow(cfg.highHz / cfg.lowHz, tc), clipped };
}

/** Inverse of yToFrequency for an in-range frequency. Used by tests and the persona simulator. */
export function frequencyToY(hz: number, space: Space, cfg: SonifyConfig = DEFAULT_SONIFY): number {
  const t = Math.log(hz / cfg.lowHz) / Math.log(cfg.highHz / cfg.lowHz);
  return space.y.min + t * (space.y.max - space.y.min);
}

/** Diagonal of the visible plot, the yardstick for distances and scores. */
export function diagonal(space: Space): number {
  return Math.hypot(space.x.max - space.x.min, space.y.max - space.y.min);
}

/** Distance as a fraction of the plot diagonal. */
export function normalizedDistance(a: Vec2, b: Vec2, space: Space): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) / diagonal(space);
}

/** Loudness of the "nearby curve" tone in free mode: 1 on the curve, fading to 0 at `reach`. */
export function proximityGain(distanceRatio: number, reach = 0.15): number {
  if (!Number.isFinite(distanceRatio)) return 0;
  const t = clamp(1 - distanceRatio / reach, 0, 1);
  return t * t;
}

/** Discrete sound events the renderer turns into short sounds and haptic pulses. */
export type CueKind =
  | "x-axis" // the traced value crossed y = 0
  | "y-axis" // the cursor crossed x = 0
  | "grid" // crossed a major grid line
  | "boundary" // hit the edge of the plot
  | "clipped" // the curve left the visible y range
  | "landmark" // reached a landmark (suppressed in challenge mode)
  | "element" // focus moved to another element
  | "lock" // a guess or mark was placed
  | "success"
  | "error";

/** Major grid lines crossed when moving from a to b (exclusive of a, inclusive of b). */
export function gridCrossings(a: number, b: number, major: number | undefined): number[] {
  if (!major || a === b) return [];
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const out: number[] = [];
  for (let k = Math.ceil(lo / major); k * major <= hi; k++) {
    const g = k * major;
    if (g !== a && Math.abs(g) > 1e-12) out.push(g);
    if (out.length > 100) break;
  }
  return out;
}
