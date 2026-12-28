"use client";

import { chordHz, type MusicEvent } from "@/core/v2/calculus/music";
import type { Channel } from "@/core/v2/audio/arbiter";
import type { Echo } from "@/core/v2/sonar/sonar";
import type { Earcon } from "@/core/v2/walk/earcons";
import { arbiter } from "./arbiter";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));

/**
 * Unseen 2.0 sounds (sonar echoes, calculus music, earcons, depth tones), in their own audio graph
 * with one gain per channel that follows the arbiter, so speech and the microphone always win.
 */
export class V2Sound {
  private ctx: AudioContext | null = null;
  private buses = new Map<Channel, GainNode>();
  private off: (() => void) | null = null;
  private generation = 0;

  /** Call from a key press or click: browsers block sound before one. */
  async start(): Promise<AudioContext> {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return this.ctx;
    }
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.connect(ctx.destination);
    for (const c of ["alert", "mic", "speech", "earcon", "tone"] as const) {
      const g = ctx.createGain();
      g.connect(limiter);
      this.buses.set(c, g);
    }
    this.off = arbiter.subscribe((s) => {
      for (const [c, g] of this.buses) g.gain.setTargetAtTime(s.gain[c], ctx.currentTime, 0.03);
    });
    this.ctx = ctx;
    return ctx;
  }

  /** Stop what this player is playing now. */
  stop(): void {
    this.generation++;
  }

  private note(ctx: AudioContext, channel: Channel, hz: number, when: number, ms: number, opts: { wave?: OscillatorType; gain?: number; pan?: number; dest?: AudioNode } = {}) {
    if (hz <= 0) return;
    const osc = ctx.createOscillator();
    osc.type = opts.wave ?? "sine";
    osc.frequency.value = hz;
    const g = ctx.createGain();
    const peak = (opts.gain ?? 0.3) * 0.5;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + ms / 1000);
    const pan = ctx.createStereoPanner();
    pan.pan.value = opts.pan ?? 0;
    osc.connect(g).connect(pan).connect(opts.dest ?? this.buses.get(channel)!);
    osc.start(when);
    osc.stop(when + ms / 1000 + 0.05);
  }

  async echoes(list: readonly Echo[]): Promise<void> {
    const ctx = await this.start();
    const t0 = ctx.currentTime + 0.02;
    // The ping itself, then each echo.
    this.note(ctx, "earcon", 1320, t0, 60, { gain: 0.25 });
    for (const e of list) this.note(ctx, "earcon", e.hz, t0 + e.delayMs / 1000, 140, { gain: e.gain, pan: e.pan, wave: e.kind === "keypoint" ? "triangle" : "sine" });
    await wait((list.at(-1)?.delayMs ?? 0) + 200);
  }

  async earcon(e: Earcon, pan = 0): Promise<void> {
    const ctx = await this.start();
    let t = ctx.currentTime + 0.01;
    for (const hz of e.notes) {
      this.note(ctx, "earcon", hz, t, e.noteMs, { wave: e.wave, pan, gain: 0.3 });
      t += e.noteMs / 1000 + 0.02;
    }
    await wait(e.notes.length * (e.noteMs + 20));
  }

  /** A soft tone under speech that rises with depth (prosody, 1.4). */
  async depth(hz: number, ms: number): Promise<void> {
    const ctx = await this.start();
    this.note(ctx, "tone", hz, ctx.currentTime + 0.01, ms, { gain: 0.12 });
  }

  /** The gap sound: where a curve has no value. */
  async gap(pan = 0): Promise<void> {
    const ctx = await this.start();
    this.note(ctx, "earcon", 180, ctx.currentTime + 0.01, 120, { wave: "triangle", gain: 0.25, pan });
  }

  /** Calculus music, scheduled on the audio clock. Resolves when it ends or is stopped. */
  async music(events: readonly MusicEvent[], durationMs: number): Promise<void> {
    const ctx = await this.start();
    const me = ++this.generation;
    const t0 = ctx.currentTime + 0.05;
    // One gain for the whole piece, so Stop silences notes already scheduled.
    const run = ctx.createGain();
    run.connect(this.buses.get("tone")!);
    const beats = ctx.createGain();
    beats.connect(this.buses.get("earcon")!);
    const pad = ctx.createOscillator();
    const padGain = ctx.createGain();
    pad.type = "sine";
    pad.frequency.value = 110;
    padGain.gain.value = 0;
    pad.connect(padGain).connect(run);
    pad.start(t0);
    pad.stop(t0 + durationMs / 1000 + 0.1);
    for (const e of events) {
      const at = t0 + e.t / 1000;
      if (e.kind === "chord") for (const hz of chordHz(e.rootHz, e.quality)) this.note(ctx, "tone", hz, at, 150, { gain: 0.14, pan: e.pan, wave: "triangle", dest: run });
      else if (e.kind === "beat") this.note(ctx, "earcon", 2000, at, 25, { gain: 0.2, wave: "square", dest: beats });
      else if (e.kind === "pad") padGain.gain.linearRampToValueAtTime(e.level * 0.12, at);
      else this.note(ctx, "earcon", 180, at, 120, { wave: "triangle", gain: 0.25, dest: beats });
    }
    const end = performance.now() + durationMs + 100;
    while (performance.now() < end) {
      if (this.generation !== me) {
        run.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        beats.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        try {
          pad.stop();
        } catch {
          // Already stopped.
        }
        return;
      }
      await wait(100);
    }
  }

  async close(): Promise<void> {
    this.off?.();
    this.generation++;
    await this.ctx?.close();
    this.ctx = null;
    this.buses.clear();
  }
}
