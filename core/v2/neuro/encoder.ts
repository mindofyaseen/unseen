import { xToPan } from "@unseen/engine";
import type { ElementType, LandmarkKind, Space, Vec2 } from "@unseen/tactile-schema";
import { z } from "zod";

/**
 * The cross-modal encoder (Unseen 2.0, neuro rules). One fixed rule turns a place and a kind of
 * object into sound, so the same diagram always sounds the same:
 *
 *   x      stereo azimuth, through the engine's own xToPan (left edge is the left ear)
 *   y      pitch on a Mel curve: equal steps in y are equal steps of heard pitch
 *   class  a timbre: a wave, its harmonics and an attack, distinct for each element type and
 *          each landmark kind
 *
 * The band is narrower at the top than a full range on purpose. Below about 180 Hz small laptop and
 * phone speakers lose the tone, and above about 1200 Hz long tones start to tire the ear. The Mel
 * formula is O'Shaughnessy 1987: mel = 2595 log10(1 + hz / 700).
 */

export interface Band {
  lowHz: number;
  highHz: number;
}

export const BandSchema = z
  .object({ lowHz: z.number().finite().positive(), highHz: z.number().finite().positive() })
  .refine((b) => b.highHz > b.lowHz, { message: "highHz must be above lowHz." });

/** The safe pitch band for every Unseen tone. */
export const SAFE_BAND: Readonly<Band> = Object.freeze({ lowHz: 180, highHz: 1200 });

/** Hz to Mel. */
export const melOf = (hz: number): number => 2595 * Math.log10(1 + hz / 700);

/** Mel to Hz, the inverse of melOf. */
export const hzOfMel = (mel: number): number => 700 * (10 ** (mel / 2595) - 1);

export interface EncodedPoint {
  /** Stereo pan from -1 (left) to 1 (right), already scaled by the engine's pan width. */
  pan: number;
  /** Pitch in Hz, always inside the band. */
  hz: number;
  /** The same pitch in Mel. */
  mel: number;
  /** Where y sits in the band, 0 at the bottom to 1 at the top, after clamping. */
  height: number;
  /** True when x or y was outside the diagram and had to be clamped. */
  clipped: boolean;
  clippedAxis: { x: boolean; y: boolean };
}

const unitOf = (v: number, min: number, max: number) => (max === min ? 0.5 : (v - min) / (max - min));
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Pitch for a normalized height t (0 to 1), linear in Mel between the band's edges. */
export function pitchOfHeight(t: number, band: Band = SAFE_BAND): { hz: number; mel: number } {
  const lo = melOf(band.lowHz);
  const hi = melOf(band.highHz);
  const mel = lo + clamp01(t) * (hi - lo);
  // Round trip error is tiny, but the band edges must hold exactly.
  const hz = Math.min(band.highHz, Math.max(band.lowHz, hzOfMel(mel)));
  return { hz, mel };
}

/** Encode one point of the diagram. A point outside the axes is clamped and flagged as clipped. */
export function encodePoint(at: Vec2, space: Space, band: Band = SAFE_BAND): EncodedPoint {
  const b = band === SAFE_BAND ? band : BandSchema.parse(band);
  const [x, y] = at;
  const tx = Number.isFinite(x) ? unitOf(x, space.x.min, space.x.max) : Number.NaN;
  const ty = Number.isFinite(y) ? unitOf(y, space.y.min, space.y.max) : Number.NaN;
  const xClipped = !(tx >= 0 && tx <= 1);
  const yClipped = !(ty >= 0 && ty <= 1);
  const height = Number.isNaN(ty) ? 0 : clamp01(ty);
  const pan = Number.isFinite(x) ? xToPan(x, space) : 0;
  const { hz, mel } = pitchOfHeight(height, b);
  return { pan, hz, mel, height, clipped: xClipped || yClipped, clippedAxis: { x: xClipped, y: yClipped } };
}

/** A timbre a Web Audio PeriodicWave can build. */
export interface TimbreDescriptor {
  /** The plain oscillator to fall back on when a custom wave is not available. Never sawtooth. */
  wave: "sine" | "triangle";
  /** Relative amplitude of partials 1, 2, 3 and so on. The first is always 1. */
  harmonics: readonly number[];
  /** Attack in ms: soft for shapes, quick for points and landmarks. */
  attackMs: number;
}

/** Shapes are smooth and slow to start, points are quick, areas are soft pads. Our design. */
export const ELEMENT_TIMBRE: Readonly<Record<ElementType, TimbreDescriptor>> = {
  function: { wave: "sine", harmonics: [1], attackMs: 20 },
  curve: { wave: "sine", harmonics: [1, 0.5], attackMs: 20 },
  point: { wave: "triangle", harmonics: [1, 0, 0.11], attackMs: 5 },
  segment: { wave: "triangle", harmonics: [1, 0.3, 0.1], attackMs: 10 },
  polygon: { wave: "sine", harmonics: [1, 0, 0.33, 0, 0.2], attackMs: 15 },
  node: { wave: "triangle", harmonics: [1, 0.6, 0.3, 0.15], attackMs: 4 },
  edge: { wave: "sine", harmonics: [1, 0.25, 0.25], attackMs: 30 },
  label: { wave: "sine", harmonics: [1, 0.1], attackMs: 40 },
  region: { wave: "sine", harmonics: [1, 0.4, 0.2, 0.1, 0.05], attackMs: 60 },
};

/** Landmarks are short and bright, so they stand out from the curve under them. */
export const LANDMARK_TIMBRE: Readonly<Record<LandmarkKind, TimbreDescriptor>> = {
  vertex: { wave: "sine", harmonics: [1, 0, 0, 0.3], attackMs: 3 },
  root: { wave: "triangle", harmonics: [1, 0, 0, 0.4], attackMs: 3 },
  intercept: { wave: "triangle", harmonics: [1, 0.2], attackMs: 4 },
  intersection: { wave: "sine", harmonics: [1, 0.5, 0.33], attackMs: 3 },
  max: { wave: "sine", harmonics: [1, 0, 0.2, 0, 0.1], attackMs: 3 },
  min: { wave: "sine", harmonics: [1, 0.3, 0, 0.15], attackMs: 3 },
  inflection: { wave: "sine", harmonics: [1, 0, 0, 0, 0.25], attackMs: 6 },
  node: { wave: "triangle", harmonics: [1, 0.5, 0.25, 0.12], attackMs: 3 },
  corner: { wave: "triangle", harmonics: [1, 0, 0.5], attackMs: 2 },
  custom: { wave: "sine", harmonics: [1, 0.15, 0.05], attackMs: 5 },
};

/** The kind of object a sound stands for. */
export type ObjectClass = { element: ElementType } | { landmark: LandmarkKind };

export interface EncodedElement {
  timbre: TimbreDescriptor;
  /** The place, when one was given. */
  point?: EncodedPoint;
}

/** Encode an object class, and its place when given, into one sound description. */
export function encodeElement(cls: ObjectClass, at?: Vec2, space?: Space, band: Band = SAFE_BAND): EncodedElement {
  const timbre = "element" in cls ? ELEMENT_TIMBRE[cls.element] : LANDMARK_TIMBRE[cls.landmark];
  if (!timbre) throw new Error("Unknown object class.");
  if (at && space) return { timbre, point: encodePoint(at, space, band) };
  return { timbre };
}

/** A short key for a timbre, to compare two timbres. */
export const timbreKey = (t: TimbreDescriptor): string => `${t.wave}|${t.harmonics.join(",")}|${t.attackMs}`;
