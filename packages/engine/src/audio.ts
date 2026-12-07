import type { CueEvent, Explorer, ToneFrame } from "./explorer";
import type { CueKind } from "./sonify";

/**
 * Web Audio renderer: turns explorer events into sound. Browser only.
 *
 * One continuous voice follows the cursor (pitch = y, pan = x). Short synthesized cues mark axis
 * crossings, grid lines, landmarks and boundaries. Nothing is downloaded, so it starts instantly.
 *
 * Sound design goals: pleasant for long sessions, and every sound means exactly one thing.
 * - The voice is a warm two-oscillator instrument whose brightness follows its pitch.
 * - "musical" style snaps pitch to a pentatonic scale, so moving along a curve plays a melody
 *   whose steps are easy to hear as up or down. "precise" style keeps continuous pitch for scoring.
 * - Equal-loudness balancing stops high notes from sounding louder than low ones.
 * - Cues are tuned to the same scale, so they never clash with the voice.
 * - A short synthetic room reverb adds space without blurring timing.
 */

export type SoundStyle = "musical" | "precise";

interface CueSound {
  freqs: number[];
  type: OscillatorType;
  duration: number;
  gain: number;
  /** Seconds between the notes of an arpeggio. */
  stagger?: number;
  /** Reverb send 0 to 1. */
  wet?: number;
}

// C major pentatonic, so cues stay consonant with the musical voice.
const CUE_SOUNDS: Record<CueKind, CueSound> = {
  "x-axis": { freqs: [1567.98], type: "triangle", duration: 0.04, gain: 0.22, wet: 0.1 }, // wood click
  "y-axis": { freqs: [1174.66], type: "triangle", duration: 0.04, gain: 0.22, wet: 0.1 },
  grid: { freqs: [2637.02], type: "sine", duration: 0.02, gain: 0.06, wet: 0 }, // soft tick
  boundary: { freqs: [110, 116.54], type: "sawtooth", duration: 0.14, gain: 0.16, wet: 0 }, // low buzz, deliberately rough
  clipped: { freqs: [146.83], type: "triangle", duration: 0.1, gain: 0.12, wet: 0 },
  landmark: { freqs: [1318.51, 1975.53], type: "sine", duration: 0.6, gain: 0.26, stagger: 0.05, wet: 0.45 }, // bell
  element: { freqs: [659.25, 880], type: "triangle", duration: 0.14, gain: 0.18, stagger: 0.06, wet: 0.25 },
  lock: { freqs: [523.25, 659.25, 783.99], type: "sine", duration: 0.3, gain: 0.22, stagger: 0.07, wet: 0.35 },
  success: { freqs: [523.25, 659.25, 783.99, 1046.5], type: "sine", duration: 0.7, gain: 0.26, stagger: 0.09, wet: 0.5 },
  error: { freqs: [293.66, 277.18], type: "triangle", duration: 0.22, gain: 0.18, stagger: 0.12, wet: 0.2 },
};

const PENTATONIC = new Set([0, 2, 4, 7, 9]); // C D E G A

/** Snap a frequency to the nearest note of the C major pentatonic scale. */
export function quantizeToScale(hz: number): number {
  if (!(hz > 0)) return hz;
  const midi = 69 + 12 * Math.log2(hz / 440);
  const base = Math.round(midi);
  for (let d = 0; d <= 2; d++) {
    for (const m of d === 0 ? [base] : midi < base ? [base - d, base + d] : [base + d, base - d]) {
      if (PENTATONIC.has(((m % 12) + 12) % 12)) return 440 * 2 ** ((m - 69) / 12);
    }
  }
  return hz;
}

/**
 * Gain factor that keeps perceived loudness roughly even from 200 Hz to 1 kHz
 * (ears are more sensitive higher up). 1 at 220 Hz, about 0.7 at 880 Hz.
 */
export function loudnessBalance(hz: number): number {
  if (!(hz > 0)) return 1;
  const octavesAbove220 = Math.max(0, Math.log2(hz / 220));
  return Math.max(0.55, 1 - 0.15 * octavesAbove220);
}

export interface AudioRendererOptions {
  /** Master volume 0 to 1. */
  volume?: number;
  /** Seconds for pitch and pan glides; small values feel responsive without clicks. */
  glide?: number;
  /** "musical" (default) snaps to a scale; "precise" keeps continuous pitch for challenges. */
  style?: SoundStyle;
  /** Room reverb amount 0 to 1. Default 0.18. */
  reverb?: number;
}

export interface LegendStep {
  say: string;
  play: () => Promise<void> | void;
}

export class AudioRenderer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverbIn: GainNode | null = null;
  private osc: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private voiceGain: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private readonly unsubscribers: (() => void)[] = [];
  private volume: number;
  private readonly glide: number;
  private style: SoundStyle;
  private readonly reverbAmount: number;

  constructor(options: AudioRendererOptions = {}) {
    this.volume = options.volume ?? 0.6;
    this.glide = options.glide ?? 0.03;
    this.style = options.style ?? "musical";
    this.reverbAmount = options.reverb ?? 0.18;
  }

  get soundStyle(): SoundStyle {
    return this.style;
  }

  setStyle(style: SoundStyle): void {
    this.style = style;
  }

  /** Must be called from a user gesture (click or key press): browsers block audio before that. */
  async start(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) throw new Error("Web Audio is not available in this browser");
    const ctx = new Ctx({ latencyHint: "interactive" });

    const master = ctx.createGain();
    master.gain.value = this.volume;
    // A gentle limiter keeps cues and the voice from clipping together.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 12;
    master.connect(limiter).connect(ctx.destination);

    // Small synthetic room: decaying stereo noise impulse, 1.2 seconds.
    const reverb = ctx.createConvolver();
    reverb.buffer = roomImpulse(ctx, 1.2);
    const reverbIn = ctx.createGain();
    reverbIn.gain.value = 1;
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = this.reverbAmount;
    reverbIn.connect(reverb).connect(reverbOut).connect(master);

    // Voice: main oscillator plus a soft sine an octave below, through a pitch-tracking low-pass.
    const panner = ctx.createStereoPanner();
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.7;
    filter.frequency.value = 2000;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 440;
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.value = 220;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.3;
    osc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(voiceGain).connect(panner);
    panner.connect(master);
    const voiceSend = ctx.createGain();
    voiceSend.gain.value = 0.35;
    panner.connect(voiceSend).connect(reverbIn);
    osc.start();
    sub.start();

    Object.assign(this, { ctx, master, reverbIn, panner, voiceGain, osc, sub, filter });
    if (ctx.state === "suspended") await ctx.resume();
  }

  /** Follow an explorer: its tone becomes the voice, its cues become short sounds. */
  attach(explorer: Explorer): void {
    this.unsubscribers.push(
      explorer.on("tone", (t) => this.setTone(t)),
      explorer.on("cue", (c) => this.playCue(c)),
    );
    this.setTone(explorer.tone());
  }

  detach(): void {
    for (const off of this.unsubscribers.splice(0)) off();
    this.silence();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  setTone(t: ToneFrame): void {
    const { ctx, osc, sub, filter, voiceGain, panner } = this;
    if (!ctx || !osc || !sub || !filter || !voiceGain || !panner) return;
    const now = ctx.currentTime;
    const hz = this.style === "musical" ? quantizeToScale(t.hz) : t.hz;
    // Musical steps land quickly so each note is distinct; precise mode glides smoothly.
    const glide = this.style === "musical" ? 0.012 : this.glide;
    if (osc.type !== t.timbre) osc.type = t.timbre;
    osc.frequency.setTargetAtTime(hz, now, glide);
    sub.frequency.setTargetAtTime(hz / 2, now, glide);
    // Brightness follows pitch: harmonics up to about 4 times the note, softer for harsh waveforms.
    const brightness = t.timbre === "sine" ? 6 : t.timbre === "triangle" ? 4.5 : 3;
    filter.frequency.setTargetAtTime(Math.min(12000, hz * brightness), now, glide);
    panner.pan.setTargetAtTime(t.pan, now, this.glide);
    // Harsh waveforms sound louder; balance them so loudness does not leak false information.
    const balance = t.timbre === "sine" ? 1 : t.timbre === "triangle" ? 0.85 : 0.55;
    voiceGain.gain.setTargetAtTime(t.active ? t.gain * 0.35 * balance * loudnessBalance(hz) : 0, now, this.glide);
  }

  silence(): void {
    if (this.ctx && this.voiceGain) this.voiceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  }

  playCue(cue: CueEvent): void {
    const { ctx, master, reverbIn } = this;
    if (!ctx || !master || !reverbIn) return;
    const sound = CUE_SOUNDS[cue.kind];
    const start = ctx.currentTime + 0.005;
    const pan = ctx.createStereoPanner();
    pan.pan.value = cue.pan;
    pan.connect(master);
    if (sound.wet) {
      const send = ctx.createGain();
      send.gain.value = sound.wet;
      pan.connect(send).connect(reverbIn);
    }
    sound.freqs.forEach((freq, i) => {
      const t0 = start + i * (sound.stagger ?? 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = sound.type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(sound.gain * loudnessBalance(freq), t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + sound.duration);
      osc.connect(g).connect(pan);
      osc.start(t0);
      osc.stop(t0 + sound.duration + 0.02);
    });
  }

  /** Play a sweep from (lowHz, pan) to (highHz, pan) over `seconds`. Used by the legend. */
  async sweep(fromHz: number, toHz: number, fromPan: number, toPan: number, seconds: number): Promise<void> {
    await this.start();
    const steps = Math.max(2, Math.round(seconds * 30));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      this.setTone({ hz: fromHz * (toHz / fromHz) ** f, pan: fromPan + (toPan - fromPan) * f, gain: 1, active: true, timbre: "sine", clipped: false });
      await wait((seconds * 1000) / steps);
    }
    this.silence();
  }

  /** Play a left then right tone so the user can confirm headphones are on the right way round. */
  async headphoneCheck(): Promise<void> {
    await this.start();
    this.playCue({ kind: "element", pan: -1 });
    await wait(700);
    this.playCue({ kind: "element", pan: 1 });
  }

  /**
   * The sound legend: each meaning is spoken, then played. The caller passes `speak`, which should
   * resolve when the sentence has been spoken (or after a fixed pause for screen readers).
   */
  legendSteps(): LegendStep[] {
    return [
      { say: "Higher sound means higher on the graph. Listen: low to high.", play: () => this.sweep(220, 880, 0, 0, 1.6) },
      { say: "Left and right in your headphones mean left and right on the graph.", play: () => this.sweep(440, 440, -0.9, 0.9, 1.6) },
      { say: "A wooden click means you crossed an axis.", play: () => this.playCue({ kind: "x-axis", pan: 0 }) },
      { say: "A soft tick is a grid line.", play: () => this.playCue({ kind: "grid", pan: 0 }) },
      { say: "A bell means an important point, like a vertex or a root.", play: () => this.playCue({ kind: "landmark", pan: 0 }) },
      { say: "A low buzz means the edge of the graph.", play: () => this.playCue({ kind: "boundary", pan: 0 }) },
    ];
  }

  async playLegend(speak: (text: string) => Promise<void>): Promise<void> {
    await this.start();
    for (const step of this.legendSteps()) {
      await speak(step.say);
      await step.play();
      await wait(500);
    }
  }

  async close(): Promise<void> {
    this.detach();
    const ctx = this.ctx;
    this.ctx = this.master = this.reverbIn = this.osc = this.sub = this.filter = this.voiceGain = this.panner = null;
    if (ctx) await ctx.close();
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function roomImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return buffer;
}
