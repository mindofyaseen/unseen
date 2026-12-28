/**
 * The tilt "marble tray" explorer (Unseen 2.0, item 1.9). Holding the phone flat, tilting it left or
 * right rolls the point along the curve like a marble: a small tilt is slow, a big tilt is fast, and
 * a dead zone around flat keeps it still. Browser rules (DeviceOrientationEvent): iOS asks for
 * permission from a tap first; others need a secure page. The mapping is our design.
 */
export const TILT = { deadDeg: 4, fullDeg: 30, maxShare: 0.25 } as const;

/** How far to move per second, as a share of the x range, from the left right tilt (gamma, degrees). */
export function tiltSpeed(gamma: number | null | undefined): number {
  if (gamma == null || !Number.isFinite(gamma)) return 0;
  const g = Math.max(-90, Math.min(90, gamma));
  const size = Math.abs(g);
  if (size <= TILT.deadDeg) return 0;
  const u = Math.min(1, (size - TILT.deadDeg) / (TILT.fullDeg - TILT.deadDeg));
  // Squared, so small tilts give fine control.
  return Math.sign(g) * u * u * TILT.maxShare;
}

/** The next x after dtMs at this tilt, kept inside [min, max]. */
export function tiltStep(x: number, gamma: number | null | undefined, dtMs: number, min: number, max: number): number {
  const v = tiltSpeed(gamma) * (max - min);
  return Math.max(min, Math.min(max, x + (v * Math.min(dtMs, 100)) / 1000));
}

/** Finger on glass (item 1.8): the x a touch at clientX means on a box from left to right. */
export function fingerX(clientX: number, box: { left: number; width: number }, min: number, max: number): number {
  const u = Math.max(0, Math.min(1, (clientX - box.left) / Math.max(1, box.width)));
  return min + u * (max - min);
}
