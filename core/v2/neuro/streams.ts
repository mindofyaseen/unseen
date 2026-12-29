import { z } from "zod";
import { SAFE_BAND, hzOfMel, melOf, timbreKey, type Band, type TimbreDescriptor } from "./encoder";

/**
 * Auditory streams (Unseen 2.0, neuro rules). When two or more curves play at once, the ear must
 * hear them as separate voices and not as one blended sound. Bregman's auditory scene analysis
 * (1990) names the cues that keep streams apart: pitch distance, timbre, amplitude modulation and
 * place. Each stream gets all four, so no pair leans on one cue alone:
 *
 *   timbre       a different harmonic recipe
 *   modulation   a different tremolo rate: 0, 4, 7 and 11 Hz (no two are multiples of each other)
 *   pan          a different offset, so streams sit apart in the stereo field
 *   register     base pitches at least 3 semitones apart, all inside the safe band
 *
 * More than four streams at once is past what a listener can follow (the same four item limit as
 * the chunker), so a fifth stream is refused with advice to fold curves or play them in turns.
 */

export const MAX_STREAMS = 4;

/** Minimum distance between two base pitches, in semitones. */
export const MIN_STREAM_SEMITONES = 3;

export const StreamDescriptorSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().max(120).optional(),
});
export type StreamDescriptor = z.infer<typeof StreamDescriptorSchema>;

export interface StreamVoice {
  id: string;
  label?: string;
  index: number;
  timbre: TimbreDescriptor;
  /** Tremolo rate in Hz. 0 is a steady tone. */
  modulationHz: number;
  /** Added to the encoder's pan, from -1 to 1. */
  panOffset: number;
  /** Shift of the stream's register from the band's centre, in semitones. */
  pitchOffsetSemitones: number;
  /** The stream's base pitch in Hz, inside the band. */
  baseHz: number;
}

export type StreamAssignment =
  | { ok: true; streams: StreamVoice[] }
  | { ok: false; error: "too-many-streams"; count: number; advice: string };

const STREAM_TIMBRES: readonly TimbreDescriptor[] = [
  { wave: "sine", harmonics: [1], attackMs: 20 },
  { wave: "triangle", harmonics: [1, 0, 0.11, 0, 0.04], attackMs: 20 },
  { wave: "sine", harmonics: [1, 0.5, 0.25], attackMs: 20 },
  { wave: "sine", harmonics: [1, 0, 0.4, 0, 0.2], attackMs: 20 },
];
const MODULATION_HZ = [0, 4, 7, 11] as const;
const PAN_OFFSETS = [0, -0.35, 0.35, -0.15] as const;
/** The first stream sits in the middle, the next ones a fifth up, a fourth down and an octave up. */
const SEMITONES = [0, 7, -5, 12] as const;

/** The middle of the band in Mel, so the registers have room on both sides. */
export function bandCentreHz(band: Band = SAFE_BAND): number {
  const mel = (melOf(band.lowHz) + melOf(band.highHz)) / 2;
  return hzOfMel(mel);
}

const ADVICE = "Too many curves to hear at once. Fold some together, or play them in turns of four or fewer.";

/** Give each stream its own voice. Deterministic: the same input always gets the same voices. */
export function assignStreams(input: number | readonly StreamDescriptor[], band: Band = SAFE_BAND): StreamAssignment {
  const descriptors: StreamDescriptor[] =
    typeof input === "number"
      ? Array.from({ length: Math.max(0, Math.floor(z.number().finite().nonnegative().parse(input))) }, (_, i) => ({ id: `stream-${i + 1}` }))
      : z.array(StreamDescriptorSchema).parse(input);
  if (descriptors.length > MAX_STREAMS) return { ok: false, error: "too-many-streams", count: descriptors.length, advice: ADVICE };
  const ids = new Set(descriptors.map((d) => d.id));
  if (ids.size !== descriptors.length) throw new Error("Each stream needs its own id.");
  const centre = bandCentreHz(band);
  return {
    ok: true,
    streams: descriptors.map((d, index) => {
      const semis = SEMITONES[index]!;
      const baseHz = Math.min(band.highHz, Math.max(band.lowHz, centre * 2 ** (semis / 12)));
      return {
        id: d.id,
        ...(d.label === undefined ? {} : { label: d.label }),
        index,
        timbre: STREAM_TIMBRES[index]!,
        modulationHz: MODULATION_HZ[index]!,
        panOffset: PAN_OFFSETS[index]!,
        pitchOffsetSemitones: semis,
        baseHz,
      };
    }),
  };
}

export interface Separation {
  /** 0 (the ear will fuse them) to 1 (clearly two voices). */
  score: number;
  /** True when the pair would likely be heard as one sound. */
  willMerge: boolean;
  /** Which cues keep the pair apart. */
  cues: { pitch: boolean; timbre: boolean; modulation: boolean; pan: boolean };
}

/** Below this score two streams are likely heard as one. */
export const MERGE_THRESHOLD = 0.5;

type StreamCues = Pick<StreamVoice, "timbre" | "modulationHz" | "panOffset" | "baseHz">;

/**
 * How well two streams stay apart. Weights are our design, after Bregman: pitch distance counts
 * most, then timbre, then tremolo rate, then place.
 */
export function separationScore(a: StreamCues, b: StreamCues): Separation {
  const semis = Math.abs(12 * Math.log2(a.baseHz / b.baseHz));
  const pitch = Math.min(1, semis / (2 * MIN_STREAM_SEMITONES));
  const timbre = timbreKey(a.timbre) === timbreKey(b.timbre) ? 0 : 1;
  const modulation = Math.min(1, Math.abs(a.modulationHz - b.modulationHz) / 3);
  const pan = Math.min(1, Math.abs(a.panOffset - b.panOffset) / 0.3);
  const score = 0.4 * pitch + 0.25 * timbre + 0.2 * modulation + 0.15 * pan;
  return {
    score,
    willMerge: score < MERGE_THRESHOLD,
    cues: { pitch: semis >= MIN_STREAM_SEMITONES, timbre: timbre === 1, modulation: modulation >= 1, pan: pan >= 0.5 },
  };
}
