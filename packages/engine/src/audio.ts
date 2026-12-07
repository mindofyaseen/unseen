import type { CueEvent, Explorer, ToneFrame } from "./explorer";
import type { CueKind } from "./sonify";

/**
 * Web Audio renderer: turns explorer events into sound. Browser only.
 *
 * One continuous voice follows the cursor (pitch = y, pan = x). Short synthesized cues mark axis
 * crossings, grid lines, landmarks and boundaries. Nothing is downloaded, so it starts instantly.
 */

interface CueSound {
  freqs: number[];
  type: OscillatorType;
  duration: number;
  gain: number;
}

const CUE_SOUNDS: Record<CueKind, CueSound> = {
  "x-axis": { freqs: [1200], type: "square", duration: 0.03, gain: 0.25 }, // sharp click
  "y-axis": { freqs: [900], type: "square", duration: 0.03, gain: 0.25 },
  grid: { freqs: [2400], type: "sine", duration: 0.015, gain: 0.08 }, // soft tick
  boundary: { freqs: [110, 104], type: "sawtooth", duration: 0.12, gain: 0.2 }, // low buzz
  clipped: { freqs: [160], type: "triangle", duration: 0.1, gain: 0.15 },
  landmark: { freqs: [1318.5, 1760], type: "sine", duration: 0.35, gain: 0.3 }, // bell chime
  element: { freqs: [660, 880], type: "triangle", duration: 0.12, gain: 0.2 },
  lock: { freqs: [523.25, 659.25, 783.99], type: "sine", duration: 0.25, gain: 0.25 },
  success: { freqs: [523.25, 659.25, 783.99, 1046.5], type: "sine", duration: 0.6, gain: 0.3 },
  error: { freqs: [220, 207.65], type: "triangle", duration: 0.2, gain: 0.2 },
};

export interface AudioRendererOptions {
  /** Master volume 0 to 1. */
  volume?: number;
  /** Seconds for pitch and pan glides; small values feel responsive without clicks. */
  glide?: number;
}

export class AudioRenderer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private osc: OscillatorNode | null = null;
  private voiceGain: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private readonly unsubscribers: (() => void)[] = [];
  private volume: number;
  private readonly glide: number;

  constructor(options: AudioRendererOptions = {}) {
    this.volume = options.volume ?? 0.6;
    this.glide = options.glide ?? 0.03;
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

    const panner = ctx.createStereoPanner();
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 440;
    osc.connect(voiceGain).connect(panner).connect(master);
    osc.start();

    Object.assign(this, { ctx, master, panner, voiceGain, osc });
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
    const { ctx, osc, voiceGain, panner } = this;
    if (!ctx || !osc || !voiceGain || !panner) return;
    const now = ctx.currentTime;
    if (osc.type !== t.timbre) osc.type = t.timbre;
    osc.frequency.setTargetAtTime(t.hz, now, this.glide);
    panner.pan.setTargetAtTime(t.pan, now, this.glide);
    // Harsh waveforms sound louder; balance them so loudness does not leak false information.
    const balance = t.timbre === "sine" ? 1 : t.timbre === "triangle" ? 0.8 : 0.45;
    voiceGain.gain.setTargetAtTime(t.active ? t.gain * 0.35 * balance : 0, now, this.glide);
  }

  silence(): void {
    if (this.ctx && this.voiceGain) this.voiceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  }

  playCue(cue: CueEvent): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const sound = CUE_SOUNDS[cue.kind];
    const start = ctx.currentTime + 0.005;
    const pan = ctx.createStereoPanner();
    pan.pan.value = cue.pan;
    pan.connect(master);
    sound.freqs.forEach((freq, i) => {
      const t0 = start + (sound.freqs.length > 2 ? i * 0.07 : 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = sound.type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(sound.gain, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + sound.duration);
      osc.connect(g).connect(pan);
      osc.start(t0);
      osc.stop(t0 + sound.duration + 0.02);
    });
  }

  /** Play a left then right tone so the user can confirm headphones are on the right way round. */
  async headphoneCheck(): Promise<void> {
    await this.start();
    this.playCue({ kind: "element", pan: -1 });
    await new Promise((r) => setTimeout(r, 700));
    this.playCue({ kind: "element", pan: 1 });
  }

  async close(): Promise<void> {
    this.detach();
    const ctx = this.ctx;
    this.ctx = this.master = this.osc = this.voiceGain = this.panner = null;
    if (ctx) await ctx.close();
  }
}
