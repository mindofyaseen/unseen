/**
 * Device quality tiers. 3: Apple M series and discrete GPUs. 2: integrated GPUs and tablets.
 * 1: phones and weak laptops. 0: no WebGL, software rendering or reduced motion (still images).
 */
export type Tier = 0 | 1 | 2 | 3;

export interface TierSettings {
  curveParticles: number;
  dustParticles: number;
  maxPixelRatio: number;
  /** Samples per pixel at the edges of solid shapes (the printed plate). */
  samples: number;
  bloom: boolean;
  /** Points per Learn diagram. */
  fieldPerDiagram: number;
}

export const TIER_SETTINGS: Record<Exclude<Tier, 0>, TierSettings> = {
  3: {
    curveParticles: 20000,
    dustParticles: 63000,
    maxPixelRatio: 2,
    samples: 4,
    bloom: true,
    fieldPerDiagram: 9000,
  },
  2: {
    curveParticles: 12000,
    dustParticles: 21000,
    maxPixelRatio: 1.5,
    samples: 4,
    bloom: false,
    fieldPerDiagram: 6000,
  },
  1: {
    curveParticles: 6000,
    dustParticles: 8400,
    maxPixelRatio: 1.25,
    samples: 2,
    bloom: false,
    fieldPerDiagram: 2600,
  },
};

/**
 * Largest internal render size: a Retina MacBook (1440 by 900 at 2x) renders sharp, while 4K and
 * ultrawide screens do not pay for pixels nobody can see.
 */
export const MAX_RENDER_PIXELS = 2880 * 1800;

export function tierFromGpu(
  renderer: string,
  { mobile }: { mobile: boolean },
): Tier {
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(r)) return 0;
  if (mobile) return 1;
  if (/apple|nvidia|geforce|quadro|rtx|radeon|\brx ?\d|arc a\d/.test(r))
    return 3;
  return 2;
}

/** One tier down after a slow start; never below 1 (tier 0 is decided before rendering). */
export function demote(tier: Tier, averageFrameMs: number): Tier {
  if (tier <= 1 || averageFrameMs <= 24) return tier;
  return (tier - 1) as Tier;
}

/** Pixel ratio for a canvas size: the tier's cap, lowered further if the render would be too large. */
export function pixelRatioFor(
  width: number,
  height: number,
  deviceRatio: number,
  cap: number,
): number {
  const ratio = Math.min(deviceRatio, cap);
  const pixels = width * height * ratio * ratio;
  return pixels <= MAX_RENDER_PIXELS
    ? ratio
    : Math.max(0.5, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
}
