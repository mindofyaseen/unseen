import type { Fn1 } from "@unseen/engine";
import type { Space } from "@unseen/tactile-schema";

/**
 * Calculus music (Unseen 2.0, item 1.6). One curve becomes a short piece:
 *   chord   major while y is above zero, minor below, a single note on the axis
 *   tempo   notes come faster where the curve is steeper, so slope is heard as speed
 *   pad     a soft drone that grows with the area collected so far, for integrals
 *   beats   a click at each quarter of the x range, so place is never lost
 * Our design. SonicFunction (Alonso-Arevalo et al., ICAD 2010) is related work on hearing functions.
 */
export type MusicEvent =
  | { t: number; kind: "chord"; rootHz: number; quality: "major" | "minor" | "single"; pan: number; x: number }
  | { t: number; kind: "beat"; quarter: number }
  | { t: number; kind: "pad"; level: number }
  | { t: number; kind: "gap"; x: number };

export interface MusicOptions {
  durationMs?: number;
  lowHz?: number;
  highHz?: number;
  /** Fastest and slowest gaps between notes, in ms. */
  minGapMs?: number;
  maxGapMs?: number;
}

const DEFAULTS = { durationMs: 6000, lowHz: 220, highHz: 880, minGapMs: 70, maxGapMs: 320 };

export function calculusMusic(f: Fn1, a: number, b: number, space: Space, options: MusicOptions = {}): MusicEvent[] {
  const o = { ...DEFAULTS, ...options };
  const span = b - a;
  const ySpan = space.y.max - space.y.min;
  const n = 512;
  const xs = Array.from({ length: n + 1 }, (_, i) => a + (span * i) / n);
  const ys = xs.map(f);
  const slope = (i: number) => {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n, i + 1);
    const d = (ys[i1]! - ys[i0]!) / (xs[i1]! - xs[i0]!);
    return Number.isFinite(d) ? Math.abs(d) * (span / ySpan) : 0;
  };
  // Area, signed, as a share of the whole view, for the pad.
  const area: number[] = [0];
  for (let i = 1; i <= n; i++) {
    const y0 = ys[i - 1]!;
    const y1 = ys[i]!;
    area.push(area[i - 1]! + (Number.isFinite(y0) && Number.isFinite(y1) ? ((y0 + y1) / 2) * (span / n) : 0));
  }
  const maxArea = Math.max(1e-9, ...area.map(Math.abs));
  const events: MusicEvent[] = [];
  for (let q = 0; q <= 4; q++) events.push({ t: Math.round((o.durationMs * q) / 4), kind: "beat", quarter: q });
  for (let i = 0; i <= n; i += 32) events.push({ t: Math.round((o.durationMs * i) / n), kind: "pad", level: Math.round((Math.abs(area[i]!) / maxArea) * 100) / 100 });
  let t = 0;
  let wasGap = false;
  while (t <= o.durationMs) {
    const i = Math.min(n, Math.round((t / o.durationMs) * n));
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(y) || y < space.y.min || y > space.y.max) {
      if (!wasGap) events.push({ t: Math.round(t), kind: "gap", x });
      wasGap = true;
      t += o.maxGapMs;
      continue;
    }
    wasGap = false;
    const u = (y - space.y.min) / ySpan;
    const rootHz = Math.round(o.lowHz * (o.highHz / o.lowHz) ** u);
    const quality = Math.abs(y) < ySpan * 0.01 ? "single" : y > 0 ? "major" : "minor";
    events.push({ t: Math.round(t), kind: "chord", rootHz, quality, pan: Math.round(((x - a) / span) * 2 * 100 - 100) / 100, x });
    const steep = Math.min(1, slope(i) / 4);
    t += o.maxGapMs - (o.maxGapMs - o.minGapMs) * steep;
  }
  return events.sort((p, q) => p.t - q.t);
}

/** The notes of a chord: root, third and fifth (major 4:5:6, minor 10:12:15). */
export function chordHz(rootHz: number, quality: "major" | "minor" | "single"): number[] {
  if (quality === "single") return [rootHz];
  return quality === "major" ? [rootHz, (rootHz * 5) / 4, (rootHz * 3) / 2] : [rootHz, (rootHz * 6) / 5, (rootHz * 3) / 2];
}
