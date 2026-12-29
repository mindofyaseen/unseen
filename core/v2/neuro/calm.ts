import { SOUND_LIBRARY, type Layer, type SoundId, type SoundSpec } from "@unseen/engine";

/**
 * Calm audio rules (Unseen 2.0, neuro rules). Many blind students, and many autistic or anxious
 * students, find buzzes, fast beating and loud low rumbles stressful, and a stressed listener
 * learns less. Every earcon of the app must pass these rules; a test checks the whole library.
 * The limits are our design, set from the library's softest sounds and checked by ear.
 */
export const CALM = {
  /** Peak gain of one pitched layer (tone or FM). */
  maxPeakGain: 0.35,
  /** Peak gain of one noise layer. The renderer lifts noise by 3 to make up for the band pass. */
  maxNoiseGain: 0.6,
  /** Sum of pitched layers sounding at the same moment, with their decay taken into account. */
  maxStackGain: 0.5,
  /** The shortest attack of a tone layer, in ms. Shorter clicks. FM layers use the renderer's 3 ms. */
  minAttackMs: 3,
  /** Waves that buzz when held, and the longest decay they may have, in seconds. */
  harshWaves: ["sawtooth", "square"] as readonly OscillatorType[],
  maxHarshDecaySec: 0.05,
  /** The fastest beating two close pitches may make together, in Hz. */
  maxBeatingHz: 2,
  /** Pitches closer than this beat or sound rough when they sound together, in Hz. */
  roughnessLimitHz: 30,
  /** The highest FM index. Above it a bell turns into a harsh clang. */
  maxFmIndex: 3.5,
  /** A layer that rings at least this long, in seconds, must sit at or above minLongHz. */
  longSoundSec: 1,
  minLongHz: 180,
  /** The longest sound, in seconds. */
  maxSoundSec: 2,
  /** Pitches must be C major pentatonic, within this share of the note. */
  scaleTolerance: 0.005,
} as const;

export type CalmRule =
  | "peak-gain"
  | "noise-gain"
  | "stack-gain"
  | "attack"
  | "harsh-wave"
  | "beating"
  | "fm-index"
  | "low-rumble"
  | "too-long"
  | "off-scale";

export interface CalmIssue {
  rule: CalmRule;
  /** Index of the layer, or null for a rule about the whole sound. */
  layer: number | null;
  message: string;
}

/** Pitch classes of C major pentatonic, as semitones above C. */
const PENTATONIC = new Set([0, 2, 4, 7, 9]);
const C0 = 16.3516;

export function isPentatonic(hz: number, tolerance: number = CALM.scaleTolerance): boolean {
  if (!(hz > 0)) return false;
  const semis = 12 * Math.log2(hz / C0);
  const nearest = Math.round(semis);
  const off = Math.abs(hz / (C0 * 2 ** (nearest / 12)) - 1);
  return off <= tolerance && PENTATONIC.has(((nearest % 12) + 12) % 12);
}

const startOf = (l: Layer) => l.at;
const peakOf = (l: Layer) => l.at + (l.kind === "tone" ? l.attack : 0.003);
const endOf = (l: Layer) => peakOf(l) + l.decay;
const pitched = (l: Layer): l is Extract<Layer, { kind: "tone" | "fm" }> => l.kind !== "noise";

/** The level of a layer at time t, following the renderer's envelope (an exponential fall to 0.0001). */
function levelAt(l: Layer, t: number): number {
  if (t < startOf(l) || t >= endOf(l)) return 0;
  const peak = peakOf(l);
  if (t < peak) return (l.gain * (t - startOf(l))) / Math.max(1e-6, peak - startOf(l));
  return l.gain * 1e-4 ** ((t - peak) / l.decay);
}

/** Every calm rule a sound breaks. An empty list means the sound is calm. */
export function auditSound(spec: SoundSpec): CalmIssue[] {
  const issues: CalmIssue[] = [];
  const add = (rule: CalmRule, layer: number | null, message: string) => issues.push({ rule, layer, message });
  spec.layers.forEach((l, i) => {
    if (l.kind === "noise") {
      if (l.gain > CALM.maxNoiseGain) add("noise-gain", i, `Noise gain ${l.gain} is above ${CALM.maxNoiseGain}.`);
      return;
    }
    if (l.gain > CALM.maxPeakGain) add("peak-gain", i, `Gain ${l.gain} is above ${CALM.maxPeakGain}.`);
    const hzs = l.kind === "tone" && l.toHz ? [l.hz, l.toHz] : [l.hz];
    for (const hz of hzs) if (!isPentatonic(hz)) add("off-scale", i, `${hz} Hz is not a note of C major pentatonic.`);
    if (l.decay >= CALM.longSoundSec && Math.min(...hzs) < CALM.minLongHz)
      add("low-rumble", i, `A ${l.decay} s sound at ${Math.min(...hzs)} Hz is a low rumble. Long sounds start at ${CALM.minLongHz} Hz.`);
    if (l.kind === "tone") {
      if (l.attack * 1000 < CALM.minAttackMs) add("attack", i, `Attack ${l.attack * 1000} ms clicks. The shortest is ${CALM.minAttackMs} ms.`);
      if (CALM.harshWaves.includes(l.wave) && l.decay > CALM.maxHarshDecaySec) add("harsh-wave", i, `A held ${l.wave} wave buzzes.`);
    } else if (l.index > CALM.maxFmIndex) add("fm-index", i, `FM index ${l.index} is harsh. The highest is ${CALM.maxFmIndex}.`);
  });
  // Pairs of pitched layers that sound together.
  spec.layers.forEach((a, i) => {
    if (!pitched(a)) return;
    spec.layers.forEach((b, j) => {
      if (j <= i || !pitched(b)) return;
      const overlap = Math.min(endOf(a), endOf(b)) - Math.max(startOf(a), startOf(b));
      if (overlap <= 0.005) return;
      const beat = Math.abs(a.hz - b.hz);
      if (beat > CALM.maxBeatingHz && beat < CALM.roughnessLimitHz)
        add("beating", j, `Layers ${i} and ${j} beat at ${beat.toFixed(1)} Hz. The fastest is ${CALM.maxBeatingHz} Hz.`);
    });
  });
  // The loudest moment: check the sum at every layer's peak.
  for (const l of spec.layers) {
    if (!pitched(l)) continue;
    const t = peakOf(l);
    const sum = spec.layers.filter(pitched).reduce((s, o) => s + levelAt(o, t), 0);
    if (sum > CALM.maxStackGain + 1e-9) {
      add("stack-gain", null, `Layers together reach ${sum.toFixed(2)}. The most is ${CALM.maxStackGain}.`);
      break;
    }
  }
  const length = Math.max(0, ...spec.layers.map(endOf));
  if (length > CALM.maxSoundSec) add("too-long", null, `The sound lasts ${length.toFixed(2)} s. The longest is ${CALM.maxSoundSec} s.`);
  return issues;
}

/** Every sound of a library with the rules it breaks. Calm sounds are left out. */
export function auditLibrary(library: Readonly<Record<string, SoundSpec>> = SOUND_LIBRARY): Partial<Record<SoundId | string, CalmIssue[]>> {
  const out: Record<string, CalmIssue[]> = {};
  for (const [id, spec] of Object.entries(library)) {
    const issues = auditSound(spec);
    if (issues.length) out[id] = issues;
  }
  return out;
}
