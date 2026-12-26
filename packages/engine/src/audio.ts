import type { CueEvent, Explorer, ToneFrame } from "./explorer";
import { renderSound, soundDuration, soundForCue, type SoundId } from "./sounds";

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

  /** The tone sequence playing now. A newer one, or `silence()`, ends the one before it. */
  private sequence = 0;

  silence(): void {
    this.sequence++;
    if (this.ctx && this.voiceGain) this.voiceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  }

  playCue(cue: CueEvent): void {
    this.play(soundForCue(cue.kind, cue.landmark?.kind), cue.pan);
  }

  /** Play any sound from the library (see sounds.ts) at a stereo position. */
  play(id: SoundId, pan = 0): void {
    const { ctx, master, reverbIn } = this;
    if (!ctx || !master || !reverbIn) return;
    renderSound(ctx, id, { dest: master, wet: reverbIn, pan });
  }

  /** Play a sound and resolve when it has finished. */
  async playAndWait(id: SoundId, pan = 0): Promise<void> {
    await this.start();
    this.play(id, pan);
    await wait(soundDuration(id) * 1000);
  }

  /**
   * Play `count` notes over `seconds`. Each hears how far along it is, 0 to 1. A newer sequence or
   * `silence()` ends it at once, also one that came while the browser was still starting the sound.
   */
  private async notes(count: number, seconds: number, note: (along: number) => void): Promise<void> {
    const me = ++this.sequence;
    await this.start();
    const began = performance.now();
    for (let i = 0; i < count && this.sequence === me; i++) {
      note(i / (count - 1));
      // By the clock, not from the note before: timers are always a little late, and that would add up.
      await wait(began + ((i + 1) * seconds * 1000) / count - performance.now());
    }
    if (this.sequence === me) this.silence();
  }

  /** Play a sweep from (lowHz, pan) to (highHz, pan) over `seconds`. Used by the legend. */
  async sweep(fromHz: number, toHz: number, fromPan: number, toPan: number, seconds: number): Promise<void> {
    await this.notes(Math.max(2, Math.round(seconds * 30)), seconds, (along) =>
      this.setTone({ hz: fromHz * (toHz / fromHz) ** along, pan: fromPan + (toPan - fromPan) * along, gain: 1, active: true, timbre: "sine", clipped: false }),
    );
  }

  /**
   * Play a path of tones over `seconds`, for example a challenge trail or the real curve in the
   * Blindfold Reveal. Long paths are resampled so the whole path fits the time. `silence()` ends it at
   * once. `onStep` hears how far along the path each note is, 0 to 1, so a picture can follow the sound.
   */
  async playPath(
    tones: readonly { hz: number; pan: number }[],
    seconds: number,
    timbre: ToneFrame["timbre"] = "sine",
    onStep?: (along: number) => void,
  ): Promise<void> {
    if (!tones.length) return;
    await this.notes(Math.max(2, Math.min(tones.length, Math.round(seconds * 30))), seconds, (along) => {
      const { hz, pan } = tones[Math.round(along * (tones.length - 1))]!;
      this.setTone({ hz, pan, gain: 1, active: true, timbre, clipped: false });
      onStep?.(along);
    });
  }

  /** Play a left then right tone so the user can confirm headphones are on the right way round. */
  async headphoneCheck(): Promise<void> {
    await this.start();
    this.play("confirm", -1);
    await wait(600);
    this.play("confirm", 1);
  }

  /**
   * The quick sound legend, about 5 seconds of sound: each meaning is named in two or three
   * words, then played. `speak` should resolve when the words have been heard.
   */
  legendSteps(): LegendStep[] {
    return [
      { say: "High is up.", play: () => this.sweep(220, 880, 0, 0, 1.1) },
      { say: "Left to right.", play: () => this.sweep(440, 440, -0.9, 0.9, 1.1) },
      { say: "Axis.", play: () => this.playAndWait("axis-x") },
      { say: "Top of a curve.", play: () => this.playAndWait("peak") },
      { say: "Zero point.", play: () => this.playAndWait("root") },
      { say: "Edge.", play: () => this.playAndWait("boundary") },
    ];
  }

  async playLegend(speak: (text: string) => Promise<void>): Promise<void> {
    await this.start();
    for (const step of this.legendSteps()) {
      await speak(step.say);
      await step.play();
      await wait(150);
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
