/**
 * How the film's line is drawn: grains of pigment on an exact curve. Shared by the canvas (FilmWorld)
 * and the page's first frame (opening.ts), so both draw the same line.
 */

/** Deterministic random numbers, so every visit builds the same grains. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(r: () => number): number {
  const v =
    Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
  return Math.max(-2.5, Math.min(2.5, v));
}

/**
 * Where one grain lies beside the line, in shares of the line's spread: most sit exactly on it, and a
 * few have fallen just below it, toward the page's lower edge (+z), so the line has a crisp upper edge
 * and a soft lower one (Motion Guide, the signature).
 */
export function grainOffset(r: () => number): [number, number, number] {
  const fallen = r() < 0.16 ? 0.04 - 0.35 * Math.log(Math.max(1e-6, r())) : 0;
  return [gauss(r) * 0.045, gauss(r) * 0.2, gauss(r) * 0.045 + fallen];
}

/** Turns an even share of a path's length (0 to 1) into its own parameter t (0 to 1). */
export function evenly(
  at: (t: number) => readonly [number, number],
  steps = 400,
): (share: number) => number {
  const length = [0];
  let last = at(0);
  for (let i = 1; i <= steps; i++) {
    const next = at(i / steps);
    length.push(
      length[i - 1]! + Math.hypot(next[0] - last[0], next[1] - last[1]),
    );
    last = next;
  }
  const total = length[steps]!;
  return (share) => {
    const want = share * total;
    let lo = 0;
    let hi = steps;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (length[mid]! < want) lo = mid;
      else hi = mid;
    }
    const piece = length[hi]! - length[lo]! || 1;
    return (lo + (want - length[lo]!) / piece) / steps;
  };
}
