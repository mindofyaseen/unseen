import type { LandmarkKind } from "@unseen/tactile-schema";
import type { CueKind } from "./sonify";

/**
 * The Unseen sound library: one distinct, synthesized earcon per meaning.
 *
 * Every sound is generated with Web Audio at play time (no downloads, no licences, instant start).
 * Design rules:
 * - One sound means exactly one thing, across every page.
 * - Families share a character so they are easy to learn: wood for structure (axes, grid),
 *   bells for important points, marimba for roots and data, electric blips for circuits,
 *   gentle chords for feedback.
 * - Direction is meaningful: rising sounds for peaks and good news, falling for minimums and
 *   "try again".
 * - All pitched sounds use C major pentatonic, so they never clash with the musical voice.
 * - Calm: no sustained buzz, no fast beating, no harsh FM, no long low rumble. The rules live in
 *   core/v2/neuro/calm.ts and a test checks every sound against them.
 */

export type SoundId =
  // structure while exploring
  | "axis-x"
  | "axis-y"
  | "grid"
  | "boundary"
  | "off-chart"
  | "element"
  | "mode-trace"
  | "mode-free"
  // landmarks
  | "peak"
  | "valley"
  | "vertex"
  | "root"
  | "intercept"
  | "intersection"
  | "inflection"
  | "node"
  | "corner"
  | "point"
  // feedback
  | "lock"
  | "perfect"
  | "good"
  | "try-again"
  | "error"
  | "confirm"
  | "help"
  | "listening"
  | "heard"
  // challenge
  | "countdown"
  | "go"
  | "warning"
  | "time-up"
  // classroom, homework, AI
  | "join"
  | "leave"
  | "param"
  | "teacher"
  | "submit"
  | "saved"
  | "working"
  | "ready";

/** One synthesized layer of a sound. Times are seconds from the sound's start. */
export type Layer =
  | {
      kind: "tone";
      at: number;
      hz: number;
      wave: OscillatorType;
      attack: number;
      decay: number;
      gain: number;
      /** Glide to this frequency over the decay. */
      toHz?: number;
    }
  | {
      /** FM synthesis: bells (inharmonic ratio) and electric piano tones. */
      kind: "fm";
      at: number;
      hz: number;
      ratio: number;
      index: number;
      decay: number;
      gain: number;
    }
  | {
      /** Band-passed noise burst: wood knocks, clicks, whooshes. */
      kind: "noise";
      at: number;
      centerHz: number;
      q: number;
      decay: number;
      gain: number;
      toCenterHz?: number;
    };

export interface SoundSpec {
  /** Short name for help screens and the legend. */
  label: string;
  /** What it means, in one sentence for a student. */
  meaning: string;
  group: "explore" | "landmarks" | "feedback" | "challenge" | "class";
  layers: Layer[];
  /** Reverb send 0 to 1. */
  wet: number;
}

// C major pentatonic notes used below.
const N = {
  E3: 164.81, G3: 196.0,
  C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, A4: 440.0,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760.0, C7: 2093.0,
};

const wood = (at: number, centerHz: number, gain = 0.5): Layer => ({ kind: "noise", at, centerHz, q: 9, decay: 0.05, gain });
const bell = (at: number, hz: number, gain = 0.22, decay = 0.9): Layer => ({ kind: "fm", at, hz, ratio: 3.5, index: 2.2, decay, gain });
const marimba = (at: number, hz: number, gain = 0.32): Layer => ({ kind: "fm", at, hz, ratio: 4, index: 1.1, decay: 0.35, gain });
const pluck = (at: number, hz: number, gain = 0.22, decay = 0.25): Layer => ({ kind: "tone", at, hz, wave: "triangle", attack: 0.004, decay, gain });
const soft = (at: number, hz: number, gain = 0.18, decay = 0.4): Layer => ({ kind: "tone", at, hz, wave: "sine", attack: 0.01, decay, gain });
const lowTap = (at: number, hz: number, gain = 0.2): Layer => ({ kind: "tone", at, hz, wave: "sine", attack: 0.004, decay: 0.08, gain });

export const SOUND_LIBRARY: Record<SoundId, SoundSpec> = {
  // ---------------------------------------------------------------- explore
  "axis-x": { label: "X-axis click", meaning: "The curve crossed the horizontal axis, where y is zero.", group: "explore", wet: 0.1, layers: [wood(0, 1800), pluck(0, N.G6, 0.08, 0.05)] },
  "axis-y": { label: "Y-axis knock", meaning: "You crossed the vertical axis, where x is zero.", group: "explore", wet: 0.1, layers: [wood(0, 900, 0.6), pluck(0, N.D6, 0.07, 0.05)] },
  grid: { label: "Grid tick", meaning: "You passed a grid line. Count ticks to measure distance.", group: "explore", wet: 0, layers: [{ kind: "noise", at: 0, centerHz: 5000, q: 4, decay: 0.012, gain: 0.18 }] },
  // A soft low double tap on wood: a wall you bump into, never a buzz. Same note twice, so it does not beat.
  boundary: { label: "Edge tap", meaning: "You reached the edge of the diagram.", group: "explore", wet: 0, layers: [wood(0, 320, 0.4), lowTap(0, N.G3), wood(0.11, 320, 0.4), lowTap(0.11, N.G3)] },
  "off-chart": { label: "Off the chart", meaning: "The curve goes above or below what the diagram shows.", group: "explore", wet: 0.2, layers: [{ kind: "noise", at: 0, centerHz: 600, q: 2, decay: 0.25, gain: 0.25, toCenterHz: 2400 }] },
  element: { label: "Next item", meaning: "Focus moved to another curve, shape or component.", group: "explore", wet: 0.25, layers: [pluck(0, N.E5), pluck(0.06, N.A5)] },
  "mode-trace": { label: "Trace mode", meaning: "You now follow a line or curve.", group: "explore", wet: 0.2, layers: [soft(0, N.C5, 0.15, 0.2), soft(0.08, N.G5, 0.15, 0.25)] },
  "mode-free": { label: "Free mode", meaning: "You now move freely around the whole diagram.", group: "explore", wet: 0.2, layers: [soft(0, N.G5, 0.15, 0.2), soft(0.08, N.C5, 0.15, 0.25)] },

  // ---------------------------------------------------------------- landmarks
  peak: { label: "Peak chime", meaning: "A highest point: the curve turns from going up to going down.", group: "landmarks", wet: 0.45, layers: [bell(0, N.E6), bell(0.08, N.A6), bell(0.16, N.C7, 0.16)] },
  valley: { label: "Valley chime", meaning: "A lowest point: the curve turns from going down to going up.", group: "landmarks", wet: 0.45, layers: [bell(0, N.C7, 0.16), bell(0.08, N.A6), bell(0.16, N.E6)] },
  vertex: { label: "Vertex bell", meaning: "The turning point of a parabola.", group: "landmarks", wet: 0.5, layers: [bell(0, N.E6, 0.26, 1.2), bell(0.05, N.G6, 0.14, 1.0)] },
  root: { label: "Root drop", meaning: "A root: the curve touches or crosses zero here.", group: "landmarks", wet: 0.3, layers: [marimba(0, N.G4), marimba(0.07, N.C4)] },
  intercept: { label: "Intercept knock", meaning: "Where the curve meets the vertical axis.", group: "landmarks", wet: 0.3, layers: [marimba(0, N.D5), wood(0.09, 900, 0.4)] },
  intersection: { label: "Crossing chord", meaning: "Two curves cross each other here.", group: "landmarks", wet: 0.5, layers: [bell(0, N.C6, 0.16), bell(0, N.E6, 0.14), bell(0, N.G6, 0.12)] },
  inflection: { label: "Bend shimmer", meaning: "The curve changes how it bends.", group: "landmarks", wet: 0.5, layers: [{ kind: "fm", at: 0, hz: N.A5, ratio: 1.5, index: 3, decay: 0.6, gain: 0.14 }, { kind: "noise", at: 0, centerHz: 7000, q: 6, decay: 0.4, gain: 0.08 }] },
  node: { label: "Junction blip", meaning: "A junction in a circuit, where wires meet.", group: "landmarks", wet: 0.2, layers: [{ kind: "fm", at: 0, hz: N.A5, ratio: 2, index: 2.5, decay: 0.12, gain: 0.16 }, { kind: "fm", at: 0.07, hz: N.E6, ratio: 2, index: 2.5, decay: 0.12, gain: 0.12 }] },
  corner: { label: "Corner tap", meaning: "A corner of a shape.", group: "landmarks", wet: 0.3, layers: [{ kind: "fm", at: 0, hz: N.G6, ratio: 5.1, index: 1.5, decay: 0.25, gain: 0.18 }] },
  point: { label: "Point bell", meaning: "A marked point of interest.", group: "landmarks", wet: 0.45, layers: [bell(0, N.E6), bell(0.06, N.A6, 0.16)] },

  // ---------------------------------------------------------------- feedback
  lock: { label: "Lock", meaning: "Your answer is placed.", group: "feedback", wet: 0.3, layers: [wood(0, 400, 0.5), soft(0.02, N.C5, 0.2, 0.3), soft(0.02, N.G5, 0.12, 0.3)] },
  perfect: { label: "Perfect", meaning: "Exactly right.", group: "feedback", wet: 0.5, layers: [bell(0, N.C6, 0.18), bell(0.09, N.E6, 0.18), bell(0.18, N.G6, 0.18), bell(0.27, N.C7, 0.2, 1.4), { kind: "noise", at: 0.27, centerHz: 8000, q: 3, decay: 0.6, gain: 0.05 }] },
  good: { label: "Good", meaning: "Close. Well done.", group: "feedback", wet: 0.4, layers: [marimba(0, N.G5), marimba(0.1, N.C6)] },
  "try-again": { label: "Try again", meaning: "Not quite. You can try again.", group: "feedback", wet: 0.3, layers: [soft(0, N.E5, 0.18, 0.3), soft(0.14, N.C5, 0.18, 0.45)] },
  error: { label: "Not possible", meaning: "That action is not available here.", group: "feedback", wet: 0.1, layers: [{ kind: "tone", at: 0, hz: N.G3, wave: "triangle", attack: 0.006, decay: 0.12, gain: 0.18 }, { kind: "tone", at: 0.13, hz: N.E3, wave: "triangle", attack: 0.006, decay: 0.15, gain: 0.18 }] },
  confirm: { label: "Confirm", meaning: "Done.", group: "feedback", wet: 0.2, layers: [pluck(0, N.C6, 0.16, 0.12)] },
  help: { label: "Help", meaning: "Help is opening.", group: "feedback", wet: 0.4, layers: [{ kind: "noise", at: 0, centerHz: 800, q: 1.5, decay: 0.3, gain: 0.12, toCenterHz: 4000 }, soft(0.15, N.G5, 0.12, 0.3)] },

  listening: { label: "Listening", meaning: "The microphone is on. Speak now.", group: "feedback", wet: 0.1, layers: [soft(0, N.E6, 0.12, 0.08), soft(0.07, N.G6, 0.12, 0.1)] },
  heard: { label: "Stopped listening", meaning: "The microphone is off.", group: "feedback", wet: 0.1, layers: [soft(0, N.G6, 0.12, 0.08), soft(0.07, N.E6, 0.12, 0.1)] },

  // ---------------------------------------------------------------- challenge
  countdown: { label: "Countdown", meaning: "The challenge is about to start.", group: "challenge", wet: 0.2, layers: [wood(0, 1400, 0.5), soft(0, N.A5, 0.12, 0.15)] },
  go: { label: "Start chord", meaning: "The challenge has started. The timer is running.", group: "challenge", wet: 0.35, layers: [soft(0, N.C5, 0.18, 0.35), soft(0, N.G5, 0.16, 0.35), soft(0, N.C6, 0.14, 0.4)] },
  warning: { label: "Ten seconds", meaning: "Ten seconds left.", group: "challenge", wet: 0.2, layers: [soft(0, N.A5, 0.2, 0.12), soft(0.18, N.A5, 0.2, 0.12)] },
  "time-up": { label: "Time up", meaning: "Time is over.", group: "challenge", wet: 0.6, layers: [soft(0, N.G5, 0.18, 0.6), soft(0.25, N.E5, 0.16, 0.7), soft(0.5, N.C5, 0.16, 1.2), soft(0.5, N.C4, 0.07, 1.2)] },

  // ---------------------------------------------------------------- classroom, homework, AI
  join: { label: "Joined", meaning: "You joined the live class.", group: "class", wet: 0.4, layers: [marimba(0, N.C5), marimba(0.1, N.E5), marimba(0.2, N.G5)] },
  leave: { label: "Left", meaning: "Someone left the class, or the connection dropped.", group: "class", wet: 0.4, layers: [marimba(0, N.G5), marimba(0.1, N.E5), marimba(0.2, N.C5)] },
  param: { label: "Teacher change", meaning: "The teacher changed the diagram. Listen again.", group: "class", wet: 0.3, layers: [{ kind: "noise", at: 0, centerHz: 1500, q: 2, decay: 0.15, gain: 0.12, toCenterHz: 3000 }, pluck(0.05, N.D6, 0.1, 0.15)] },
  teacher: { label: "Teacher message", meaning: "The teacher sent a message.", group: "class", wet: 0.45, layers: [bell(0, N.G5, 0.2, 0.8), bell(0.25, N.E5, 0.2, 1.0)] },
  submit: { label: "Submitted", meaning: "Your homework was sent.", group: "class", wet: 0.4, layers: [{ kind: "noise", at: 0, centerHz: 500, q: 1.2, decay: 0.35, gain: 0.15, toCenterHz: 5000 }, marimba(0.2, N.C6)] },
  saved: { label: "Saved", meaning: "Your work is saved.", group: "class", wet: 0.2, layers: [pluck(0, N.G5, 0.14, 0.1), pluck(0.07, N.C6, 0.14, 0.15)] },
  working: { label: "Working", meaning: "Please wait, the computer is working.", group: "class", wet: 0.3, layers: [soft(0, N.E5, 0.08, 0.2), soft(0.3, N.G5, 0.08, 0.2)] },
  ready: { label: "Ready", meaning: "Your diagram is ready to explore.", group: "class", wet: 0.45, layers: [marimba(0, N.E5), bell(0.12, N.A5, 0.18), bell(0.24, N.E6, 0.16)] },
};

const LANDMARK_SOUNDS: Record<LandmarkKind, SoundId> = {
  vertex: "vertex",
  max: "peak",
  min: "valley",
  root: "root",
  intercept: "intercept",
  intersection: "intersection",
  inflection: "inflection",
  node: "node",
  corner: "corner",
  custom: "point",
};

const CUE_SOUNDS: Record<CueKind, SoundId> = {
  "x-axis": "axis-x",
  "y-axis": "axis-y",
  grid: "grid",
  boundary: "boundary",
  clipped: "off-chart",
  landmark: "point",
  element: "element",
  lock: "lock",
  success: "good",
  error: "error",
};

/** The sound for an explorer cue; landmarks get the sound of their kind. */
export function soundForCue(kind: CueKind, landmarkKind?: LandmarkKind): SoundId {
  if (kind === "landmark" && landmarkKind) return LANDMARK_SOUNDS[landmarkKind];
  return CUE_SOUNDS[kind];
}

/** The feedback sound for a challenge score (0 to 100). */
export function soundForScore(score: number): SoundId {
  return score >= 90 ? "perfect" : score >= 60 ? "good" : "try-again";
}

/** Total length of a sound in seconds, for scheduling sequences. */
export function soundDuration(id: SoundId): number {
  return Math.max(...SOUND_LIBRARY[id].layers.map((l) => l.at + l.decay));
}

/**
 * Render a sound into a Web Audio graph. `dest` is the dry output, `wet` an optional reverb input.
 * Kept free of any renderer state so pages and tests can call it directly.
 */
export function renderSound(ctx: BaseAudioContext, id: SoundId, opts: { dest: AudioNode; wet?: AudioNode; pan?: number; when?: number; volume?: number }): void {
  renderSpec(ctx, SOUND_LIBRARY[id], opts);
}

/** Plays any sound made of the same layers, for example one event of a cloud plan's breathing score. */
export function renderSpec(ctx: BaseAudioContext, spec: SoundSpec, opts: { dest: AudioNode; wet?: AudioNode; pan?: number; when?: number; volume?: number }): void {
  const t0 = opts.when ?? ctx.currentTime + 0.005;
  const out = ctx.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
  const level = ctx.createGain();
  level.gain.value = opts.volume ?? 1;
  out.connect(level).connect(opts.dest);
  if (opts.wet && spec.wet > 0) {
    const send = ctx.createGain();
    send.gain.value = spec.wet;
    level.connect(send).connect(opts.wet);
  }
  for (const layer of spec.layers) renderLayer(ctx, layer, out, t0 + layer.at);
}

function envelope(ctx: BaseAudioContext, start: number, attack: number, decay: number, peak: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(peak, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  return g;
}

let noiseBuffer: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

function renderLayer(ctx: BaseAudioContext, layer: Layer, out: AudioNode, start: number): void {
  const end = start + (layer.kind === "tone" ? layer.attack : 0.003) + layer.decay + 0.05;
  if (layer.kind === "tone") {
    const osc = ctx.createOscillator();
    osc.type = layer.wave;
    osc.frequency.setValueAtTime(layer.hz, start);
    if (layer.toHz) osc.frequency.exponentialRampToValueAtTime(layer.toHz, start + layer.attack + layer.decay);
    osc.connect(envelope(ctx, start, layer.attack, layer.decay, layer.gain)).connect(out);
    osc.start(start);
    osc.stop(end);
  } else if (layer.kind === "fm") {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    carrier.frequency.value = layer.hz;
    mod.frequency.value = layer.hz * layer.ratio;
    // Brightness fades faster than loudness, as in real bells and mallets.
    modGain.gain.setValueAtTime(layer.hz * layer.index, start);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, layer.hz * layer.index * 0.05), start + layer.decay * 0.6);
    mod.connect(modGain).connect(carrier.frequency);
    carrier.connect(envelope(ctx, start, 0.003, layer.decay, layer.gain)).connect(out);
    mod.start(start);
    carrier.start(start);
    mod.stop(end);
    carrier.stop(end);
  } else {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = layer.q;
    bp.frequency.setValueAtTime(layer.centerHz, start);
    if (layer.toCenterHz) bp.frequency.exponentialRampToValueAtTime(layer.toCenterHz, start + layer.decay);
    src.connect(bp).connect(envelope(ctx, start, 0.002, layer.decay, layer.gain * 3)).connect(out);
    src.start(start, Math.random() * 0.5);
    src.stop(end);
  }
}
