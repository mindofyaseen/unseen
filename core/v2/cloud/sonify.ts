import type { Layer, SoundSpec } from "@unseen/engine";
import { auditSound, type CalmIssue } from "../neuro/calm";
import { chunkFacts } from "../neuro/chunker";
import { SAFE_BAND } from "../neuro/encoder";
import { MAX_STREAMS, assignStreams } from "../neuro/streams";
import { catalog as defaultCatalog, type Catalog } from "./catalog";
import { nodeName, resolveNode, type CloudGraph } from "./graph";
import { simulate, whatIf, type Change, type RequestPath, type SimMetrics, type Traffic } from "./simulator";

/**
 * AWS Playground by Ear: "Hear your architecture breathe". A plan becomes a short calm score.
 * Each request path is one voice that pulses with its traffic. An echo after each pulse is the
 * wait. An overloaded part makes the beat stumble gently, a leak drips slowly, a cache answers with
 * quick close taps and a single point of failure makes its voice a little thinner. Pure and
 * deterministic: no Web Audio, no clock and no randomness. The page plays the events.
 */

/** Requests a second map to a calm tempo, log scaled. */
export const TEMPO = { minBpm: 40, maxBpm: 120, ceilingRps: 100_000 } as const;
/** Path wait maps to the delay of the echo after each pulse. */
export const ECHO = { minMs: 40, maxMs: 900, fullAtMs: 2000, gainShare: 0.45, durationMs: 160 } as const;
/** An overloaded part makes a share of beats late and soft, never harsh. */
export const STUMBLE = { minShare: 0.1, maxShare: 0.5, fullAtUtilization: 5, lateShare: 0.25, gainShare: 0.6, durationMs: 140 } as const;
/** A leak drips slowly on its own quiet voice. */
export const DRIP = { everyMs: 2500, firstMs: 600, gain: 0.12, durationMs: 220, hz: 659.25 } as const;
/** A cache answers with quick close taps after the pulse. */
export const TAP = { most: 3, gapMs: 60, firstMs: 50, gain: 0.1, durationMs: 40 } as const;
/** Pulse level, and the share kept by a voice with a single point of failure. */
export const PULSE = { gain: 0.24, durationMs: 120, thinShare: 0.75, staggerMs: 90 } as const;
export const DEFAULT_DURATION_MS = 8000;
/** The calm silence between before and after in a comparison. */
export const COMPARE_GAP_MS = 1500;
/** Id of the ambient voice that carries drips. It is not a path stream. */
export const AMBIENT_ID = "ambient";

export type EventKind = "pulse" | "echo" | "stumble" | "drip" | "tap";

export interface ScoreEvent {
  atMs: number;
  streamId: string;
  kind: EventKind;
  hz: number;
  gain: number;
  durationMs: number;
  /** -1 left to 1 right. */
  pan: number;
}

export interface ScoreStream {
  id: string;
  label: string;
  baseHz: number;
  pan: number;
  /** Requests a second on this voice. */
  rps: number;
  bpm: number;
  latencyMs: number;
  echoMs: number;
  /** Share of beats that stumble, 0 when nothing is overloaded. */
  stumbleShare: number;
  /** Taps after each pulse, 0 when no cache is on the path. */
  taps: number;
  thinned: boolean;
  /** Paths folded into this voice. */
  paths: number;
}

export interface Score {
  durationMs: number;
  streams: ScoreStream[];
  events: ScoreEvent[];
  /** At most four spoken facts, one breath. */
  legend: string[];
  leak: boolean;
}

export interface BreatheOptions {
  durationMs?: number;
  cat?: Catalog;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round = (x: number) => Math.round(x * 1000) / 1000;

/** C major pentatonic notes inside the safe band, low to high. */
const C0 = 16.3516;
export const SCORE_NOTES: readonly number[] = (() => {
  const out: number[] = [];
  for (let n = 0; n < 12 * 10; n++) {
    if (![0, 2, 4, 7, 9].includes(n % 12)) continue;
    const hz = round(C0 * 2 ** (n / 12));
    if (hz >= SAFE_BAND.lowHz && hz <= SAFE_BAND.highHz) out.push(hz);
  }
  return out;
})();

const nearestNote = (hz: number) =>
  SCORE_NOTES.reduce((best, n) => (Math.abs(Math.log(n / hz)) < Math.abs(Math.log(best / hz)) ? n : best), SCORE_NOTES[0]!);
const stepFrom = (hz: number, steps: number) => {
  const i = SCORE_NOTES.indexOf(nearestNote(hz));
  return SCORE_NOTES[clamp(i + steps, 0, SCORE_NOTES.length - 1)]!;
};

/** Log scaled tempo: 0 requests a second is 40 beats a minute, the ceiling and above is 120. */
export function tempoOf(rps: number): number {
  const t = clamp(Math.log10(Math.max(0, rps) + 1) / Math.log10(TEMPO.ceilingRps + 1), 0, 1);
  return round(TEMPO.minBpm + (TEMPO.maxBpm - TEMPO.minBpm) * t);
}

/** Echo delay for a path wait, clamped to 40 to 900 ms. */
export function echoOf(latencyMs: number): number {
  return round(ECHO.minMs + (ECHO.maxMs - ECHO.minMs) * clamp(latencyMs / ECHO.fullAtMs, 0, 1));
}

/** Share of beats that stumble for a part at this utilization. Zero below full. */
export function stumbleOf(utilization: number, bottleneck: boolean): number {
  if (!bottleneck) return 0;
  const over = clamp((utilization - 1) / (STUMBLE.fullAtUtilization - 1), 0, 1);
  return round(STUMBLE.minShare + (STUMBLE.maxShare - STUMBLE.minShare) * over);
}

interface PathCue {
  label: string;
  rps: number;
  latencyMs: number;
  utilization: number;
  bottleneck: boolean;
  cached: boolean;
  thinned: boolean;
  paths: number;
}

function pathCues(graph: CloudGraph, metrics: SimMetrics, traffic: Traffic, cat: Catalog): PathCue[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const name = (id: string) => {
    const n = byId.get(id);
    const r = n && resolveNode(n, cat);
    return r ? nodeName(r) : id;
  };
  const concept = (id: string) => {
    const n = byId.get(id);
    const r = n && resolveNode(n, cat);
    return r?.kind === "service" ? r.service.concept : undefined;
  };
  const isCache = (id: string) => concept(id) === "cache" || concept(id) === "cdn" || byId.get(id)?.config?.cached === true;
  const load = new Map(metrics.loads.map((l) => [l.nodeId, l]));
  const hot = new Set(metrics.bottlenecks.map((b) => b.nodeId));
  const single = new Set(metrics.singlePoints);
  const hitRate = traffic.cacheHitRate ?? 0.8;
  const cue = (p: RequestPath): PathCue => {
    const first = p.nodes.find((id) => load.has(id));
    const onHot = p.nodes.filter((id) => hot.has(id));
    const cached = p.nodes.some((id) => isCache(id) || graph.edges.some((e) => e.from === id && isCache(e.to)));
    return {
      label: `${name(p.from)} to ${name(p.nodes[p.nodes.length - 1] ?? p.from)}`,
      rps: first ? load.get(first)!.loadRps : metrics.demandRps,
      latencyMs: p.latencyMs,
      utilization: Math.max(0, ...onHot.map((id) => load.get(id)?.utilization ?? 1)),
      bottleneck: onHot.length > 0,
      cached: cached && hitRate > 0,
      thinned: p.nodes.some((id) => single.has(id)),
      paths: 1,
    };
  };
  const cues = metrics.paths.map(cue).map((c, i) => ({ c, i }));
  cues.sort((a, b) => b.c.rps - a.c.rps || a.i - b.i);
  const sorted = cues.map((x) => x.c);
  if (sorted.length <= MAX_STREAMS) return sorted;
  const kept = sorted.slice(0, MAX_STREAMS - 1);
  const rest = sorted.slice(MAX_STREAMS - 1);
  kept.push({
    label: `the rest, ${rest.length} quieter paths`,
    rps: rest.reduce((s, c) => s + c.rps, 0),
    latencyMs: Math.max(...rest.map((c) => c.latencyMs)),
    utilization: Math.max(...rest.map((c) => c.utilization)),
    bottleneck: rest.some((c) => c.bottleneck),
    cached: rest.some((c) => c.cached),
    thinned: rest.some((c) => c.thinned),
    paths: rest.length,
  });
  return kept;
}

const byTime = (a: ScoreEvent, b: ScoreEvent) => a.atMs - b.atMs || a.streamId.localeCompare(b.streamId) || a.kind.localeCompare(b.kind);

/** Builds a score from metrics the simulator already gave. Use it with whatIf results. */
export function scoreOf(graph: CloudGraph, traffic: Traffic, metrics: SimMetrics, options: BreatheOptions = {}): Score {
  const cat = options.cat ?? defaultCatalog;
  const durationMs = Math.round(clamp(options.durationMs ?? DEFAULT_DURATION_MS, 2000, 30_000));
  const cues = pathCues(graph, metrics, traffic, cat);
  const ids = cues.map((_, i) => `path-${i + 1}`);
  const assigned = assignStreams(ids.map((id, i) => ({ id, label: cues[i]!.label })));
  if (!assigned.ok) throw new Error(assigned.advice);
  const hitRate = traffic.cacheHitRate ?? 0.8;
  const level = Math.min(PULSE.gain, 0.6 / Math.max(1, cues.length));
  const events: ScoreEvent[] = [];
  const streams: ScoreStream[] = assigned.streams.map((v, i) => {
    const c = cues[i]!;
    const baseHz = nearestNote(v.baseHz);
    const pan = round(clamp(v.panOffset, -1, 1));
    const bpm = tempoOf(c.rps);
    const echoMs = echoOf(c.latencyMs);
    const stumbleShare = stumbleOf(c.utilization, c.bottleneck);
    const taps = c.cached ? Math.max(1, Math.round(hitRate * TAP.most)) : 0;
    const gain = round(level * (c.thinned ? PULSE.thinShare : 1));
    const beatMs = 60_000 / bpm;
    const add = (atMs: number, kind: EventKind, hz: number, g: number, d: number) => {
      if (atMs + d <= durationMs) events.push({ atMs: round(atMs), streamId: v.id, kind, hz, gain: round(g), durationMs: d, pan });
    };
    for (let k = 0; ; k++) {
      const at = i * PULSE.staggerMs + k * beatMs;
      if (at + PULSE.durationMs > durationMs) break;
      const stumbles = Math.floor((k + 1) * stumbleShare + 0.5) > Math.floor(k * stumbleShare + 0.5);
      if (stumbles) add(at + beatMs * STUMBLE.lateShare, "stumble", stepFrom(baseHz, -1), gain * STUMBLE.gainShare, STUMBLE.durationMs);
      else add(at, "pulse", baseHz, gain, PULSE.durationMs);
      const from = stumbles ? at + beatMs * STUMBLE.lateShare : at;
      for (let t = 0; t < taps; t++) add(from + TAP.firstMs + t * TAP.gapMs, "tap", stepFrom(baseHz, 5), TAP.gain, TAP.durationMs);
      add(from + echoMs, "echo", baseHz, gain * ECHO.gainShare, ECHO.durationMs);
    }
    return { id: v.id, label: c.label, baseHz, pan, rps: c.rps, bpm, latencyMs: c.latencyMs, echoMs, stumbleShare, taps, thinned: c.thinned, paths: c.paths };
  });
  const leak = metrics.costTier === "leak warning";
  if (leak) for (let at: number = DRIP.firstMs; at + DRIP.durationMs <= durationMs; at += DRIP.everyMs) {
    events.push({ atMs: at, streamId: AMBIENT_ID, kind: "drip", hz: DRIP.hz, gain: DRIP.gain, durationMs: DRIP.durationMs, pan: 0 });
  }
  events.sort(byTime);
  return { durationMs, streams, events, legend: legendOf(streams, leak), leak };
}

/** Simulates the plan and turns it into a calm score. Throws CloudGraphError for a plan that is not valid. */
export function breathe(graph: CloudGraph, traffic: Traffic, options: BreatheOptions = {}): Score {
  return scoreOf(graph, traffic, simulate(graph, traffic, options.cat ?? defaultCatalog), options);
}

function legendOf(streams: readonly ScoreStream[], leak: boolean): string[] {
  const facts = [
    "Each voice is one request path. Faster pulses mean more requests a second.",
    "The echo after each pulse is the wait. A longer gap means a slower path.",
  ];
  const stumbling = streams.find((s) => s.stumbleShare > 0);
  if (stumbling) facts.push(`The ${stumbling.label} beat stumbles. A part on it has more work than it can carry.`);
  if (leak) facts.push("A slow drip means a part charges every hour while almost no requests reach it.");
  if (streams.some((s) => s.thinned)) facts.push("A softer voice has a single point of failure. Two copies would fill it out.");
  if (streams.some((s) => s.taps > 0)) facts.push("Quick taps after a pulse mean a cache answers most requests.");
  return chunkFacts(facts.slice(0, 4))[0] ?? [];
}

const count = (s: Score, kind: EventKind) => s.events.filter((e) => e.kind === kind).length;

/** Up to four spoken facts about what a listener hears change from before to after. */
export function breathDifference(before: Score, after: Score): string[] {
  const facts: string[] = [];
  const a = before.streams[0];
  const b = after.streams[0];
  if (a && b) {
    const x = Math.round(a.bpm);
    const y = Math.round(b.bpm);
    facts.push(y === x ? `The main pulse keeps its pace of ${x} beats a minute.` : `The main pulse ${y > x ? "speeds up" : "slows down"}, from ${x} to ${y} beats a minute.`);
    if (Math.round(b.echoMs) !== Math.round(a.echoMs)) facts.push(b.echoMs > a.echoMs ? "The echo comes later, so the wait grows." : "The echo comes sooner, so the wait shrinks.");
  }
  const sa = count(before, "stumble");
  const sb = count(after, "stumble");
  if (sb > 0 && sa === 0) facts.push(`The beat now stumbles ${sb} time${sb === 1 ? "" : "s"}. Something is overloaded.`);
  else if (sb === 0 && sa > 0) facts.push("The stumbles are gone. Nothing is overloaded.");
  else if (sb !== sa) facts.push(`The beat stumbles ${sb > sa ? "more" : "less"}, ${sb} times instead of ${sa}.`);
  if (after.leak !== before.leak) facts.push(after.leak ? "A slow drip starts. A part is leaking money." : "The drip stops. The leak is closed.");
  const ta = before.streams.filter((s) => s.thinned).length;
  const tb = after.streams.filter((s) => s.thinned).length;
  if (ta !== tb) facts.push(tb < ta ? "A voice fills out. A single point of failure is gone." : "A voice grows thinner. There is a new single point of failure.");
  if (after.streams.length !== before.streams.length) facts.push(`You now hear ${after.streams.length} voice${after.streams.length === 1 ? "" : "s"} instead of ${before.streams.length}.`);
  return facts.slice(0, 4);
}

export interface BreathComparison {
  /** Before, a calm silence, then after, as one score. */
  score: Score;
  before: Score;
  after: Score;
  summary: string[];
}

/** Plays before, then a short calm silence, then after, and says what sounds different. */
export function compareBreath(before: Score, after: Score, gapMs: number = COMPARE_GAP_MS): BreathComparison {
  const shift = before.durationMs + gapMs;
  const streams = new Map(before.streams.map((s) => [s.id, s]));
  for (const s of after.streams) if (!streams.has(s.id)) streams.set(s.id, s);
  const events = [...before.events, ...after.events.map((e) => ({ ...e, atMs: round(e.atMs + shift) }))].sort(byTime);
  const summary = breathDifference(before, after);
  const score: Score = { durationMs: shift + after.durationMs, streams: [...streams.values()], events, legend: summary, leak: before.leak || after.leak };
  return { score, before, after, summary };
}

/** Runs whatIf and compares the two breaths. A change that cannot apply returns its calm reasons. */
export function breatheWhatIf(graph: CloudGraph, traffic: Traffic, change: Change, options: BreatheOptions = {}): { ok: true; comparison: BreathComparison } | { ok: false; plainSummary: string[] } {
  const cat = options.cat ?? defaultCatalog;
  const r = whatIf(graph, traffic, change, cat);
  if (!r.ok) return { ok: false, plainSummary: r.plainSummary };
  return { ok: true, comparison: compareBreath(scoreOf(graph, traffic, r.before, options), scoreOf(r.graph, r.traffic, r.after, options)) };
}

const LABEL: Record<EventKind, string> = { pulse: "Path pulse", echo: "Wait echo", stumble: "Overload stumble", drip: "Leak drip", tap: "Cache tap" };
const MEANING: Record<EventKind, string> = {
  pulse: "One beat of a request path. Faster beats mean more requests.",
  echo: "The wait of a path. A later echo means a slower path.",
  stumble: "A late soft beat. A part on this path is overloaded.",
  drip: "A part charges every hour while almost nobody uses it.",
  tap: "A cache answered quickly.",
};

/** One layer the engine can render for an event. Sine and triangle only, never sawtooth or square. */
export function layerOf(e: ScoreEvent): Layer {
  const decay = e.durationMs / 1000;
  switch (e.kind) {
    case "drip":
      return { kind: "fm", at: 0, hz: e.hz, ratio: 2, index: 1.2, decay, gain: e.gain };
    case "tap":
      return { kind: "tone", at: 0, hz: e.hz, wave: "triangle", attack: 0.004, decay, gain: e.gain };
    case "stumble":
      return { kind: "tone", at: 0, hz: e.hz, wave: "sine", attack: 0.03, decay, gain: e.gain };
    case "echo":
      return { kind: "tone", at: 0, hz: e.hz, wave: "sine", attack: 0.02, decay, gain: e.gain };
    case "pulse":
      return { kind: "tone", at: 0, hz: e.hz, wave: "sine", attack: 0.01, decay, gain: e.gain };
  }
}

/** Every event as an engine SoundSpec, in score order. */
export function toSoundSpecs(score: Score): SoundSpec[] {
  return score.events.map((e) => ({ label: LABEL[e.kind], meaning: MEANING[e.kind], group: "explore", layers: [layerOf(e)], wet: e.kind === "echo" ? 0.4 : 0.15 }));
}

export interface ScoreIssue {
  /** Index of the event, or null for a rule about the whole score. */
  event: number | null;
  issues: CalmIssue[] | string[];
}

const startEnd = (e: ScoreEvent) => [e.atMs / 1000, e.atMs / 1000 + (e.kind === "tap" ? 0.004 : 0.01) + e.durationMs / 1000] as const;
const levelAt = (e: ScoreEvent, t: number) => {
  const [s, end] = startEnd(e);
  if (t < s || t >= end) return 0;
  const peak = s + (e.kind === "stumble" ? 0.03 : e.kind === "echo" ? 0.02 : e.kind === "tap" ? 0.004 : 0.01);
  return t < peak ? (e.gain * (t - s)) / (peak - s) : e.gain * 1e-4 ** ((t - peak) / (e.durationMs / 1000));
};

/** Every calm rule a score breaks: each event through auditSound, the band, the stream count and the stack of events that sound together. */
export function auditScore(score: Score): ScoreIssue[] {
  const out: ScoreIssue[] = [];
  toSoundSpecs(score).forEach((spec, i) => {
    const issues = auditSound(spec);
    if (issues.length) out.push({ event: i, issues });
    const e = score.events[i]!;
    if (e.hz < SAFE_BAND.lowHz || e.hz > SAFE_BAND.highHz) out.push({ event: i, issues: [`${e.hz} Hz is outside the safe band.`] });
    if (Math.abs(e.pan) > 1) out.push({ event: i, issues: [`Pan ${e.pan} is outside -1 to 1.`] });
  });
  if (score.streams.length > MAX_STREAMS) out.push({ event: null, issues: [`${score.streams.length} voices is more than ${MAX_STREAMS}.`] });
  const pitched = score.events;
  for (const e of pitched) {
    const t = startEnd(e)[0] + 0.012;
    const sum = pitched.reduce((s, o) => s + levelAt(o, t), 0);
    if (sum > 0.5 + 1e-9) {
      out.push({ event: null, issues: [`Events together reach ${sum.toFixed(2)} at ${Math.round(t * 1000)} ms.`] });
      break;
    }
  }
  return out;
}
