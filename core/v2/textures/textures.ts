import type { SceneLineStyle } from "@unseen/tactile-schema";

/**
 * Line style textures (Unseen 2.0, item 1.7). The same three styles a swell paper or a 3D print
 * shows are heard and felt: solid is a steady tone, dashed is long beats, dotted is short ticks.
 * Where a curve has no value the tone stops and one soft "gap" sound plays, so silence is never
 * mistaken for a quiet curve. The timings are our design.
 */
export interface Texture {
  /** One cycle in ms. 0 for a steady tone. */
  periodMs: number;
  /** How long the tone sounds in each cycle. */
  onMs: number;
  /** A vibration pattern for one cycle, for phones and gamepads that have one. */
  haptic: number[];
  /** The word for it. */
  name: string;
}

export const TEXTURES: Record<SceneLineStyle, Texture> = {
  solid: { periodMs: 0, onMs: 0, haptic: [40], name: "solid line" },
  dashed: { periodMs: 240, onMs: 150, haptic: [60, 60], name: "dashed line" },
  dotted: { periodMs: 200, onMs: 35, haptic: [15, 85], name: "dotted line" },
};

/** The tone's gain at time t (ms since the trace began), from 0 to 1, with 5 ms edges so it never clicks. */
export function textureGain(style: SceneLineStyle, tMs: number): number {
  const tx = TEXTURES[style];
  if (!tx.periodMs) return 1;
  const p = ((tMs % tx.periodMs) + tx.periodMs) % tx.periodMs;
  if (p >= tx.onMs) return 0;
  const edge = 5;
  return Math.min(1, p / edge, (tx.onMs - p) / edge);
}

/** Gain points for a Web Audio param over [0, durationMs]: [time ms, gain]. */
export function textureEnvelope(style: SceneLineStyle, durationMs: number): [number, number][] {
  const tx = TEXTURES[style];
  if (!tx.periodMs) return [[0, 1], [durationMs, 1]];
  const out: [number, number][] = [];
  for (let start = 0; start < durationMs; start += tx.periodMs) {
    out.push([start, 0], [start + 5, 1], [start + tx.onMs - 5, 1], [start + tx.onMs, 0]);
  }
  return out.filter(([t]) => t <= durationMs);
}
