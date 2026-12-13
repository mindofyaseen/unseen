import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The numbers the acoustic shaders read (ADR-047), computed from what the student hears:
 * pitch from the tone's frequency (or, with no tone, from the cursor's height on the graph)
 * and slope from how the cursor moved. All are 0 to 1, ready for a uniform.
 */

/** Pitch as 0 to 1 over the engine's range, 110 Hz to 1760 Hz (four octaves). */
export function pitchOf(hz: number): number {
  if (!Number.isFinite(hz) || hz <= 0) return 0;
  return Math.max(0, Math.min(1, Math.log2(hz / 110) / 4));
}

/** Without a tone: the cursor's height in the document's y range, 0 at the bottom, 1 at the top. */
export function pitchFromY(y: number, space: TactileDoc["space"]): number {
  const span = space.y.max - space.y.min || 1;
  return Math.max(0, Math.min(1, (y - space.y.min) / span));
}

/**
 * How steep the path between two cursor positions is, measured in the plot's own proportions
 * (so a 45 degree line on the page is 0.5): 0 flat, 1 vertical. Null when the cursor did not move
 * sideways, so the caller keeps the last value.
 */
export function slopeOf(from: readonly [number, number], to: readonly [number, number], space: TactileDoc["space"]): number | null {
  const dx = (to[0] - from[0]) / (space.x.max - space.x.min || 1);
  const dy = (to[1] - from[1]) / (space.y.max - space.y.min || 1);
  if (Math.abs(dx) < 1e-6) return null;
  return Math.atan(Math.abs(dy / dx)) / (Math.PI / 2);
}
