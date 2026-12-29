import { describe, expect, it } from "vitest";
import { CALM } from "../neuro/calm";
import { SAFE_BAND } from "../neuro/encoder";
import { LONG_DASH, type CloudGraph, type Traffic } from "./index";
import { AMBIENT_ID, auditScore, breathe, breatheWhatIf, compareBreath, echoOf, tempoOf, toSoundSpecs, type Score } from "./sonify";

const user = { id: "user", actor: "user" };
const sample: CloudGraph = {
  nodes: [user, { id: "cf", service: "cloudfront" }, { id: "s3", service: "s3" }, { id: "api", service: "api-gateway" }, { id: "fn", service: "lambda" }, { id: "db", service: "dynamodb" }],
  edges: [
    { from: "user", to: "cf" },
    { from: "cf", to: "s3" },
    { from: "user", to: "api" },
    { from: "api", to: "fn" },
    { from: "fn", to: "db" },
  ],
};
const near: Traffic = { rps: 200, regions: [{ name: "Karachi", share: 1, distanceClass: "near" }] };
const same: Traffic = { rps: 200, regions: [{ name: "Karachi", share: 1, distanceClass: "same" }] };
const far: Traffic = { rps: 200, regions: [{ name: "Karachi", share: 1, distanceClass: "far" }] };
const stumbles = (s: Score) => s.events.filter((e) => e.kind === "stumble").length;

/** Six visitors, each with its own door, so the score must fold paths into four voices. */
const wide: CloudGraph = {
  nodes: Array.from({ length: 6 }, (_, i) => [
    { id: `u${i}`, actor: "user" },
    { id: `api${i}`, service: "api-gateway" },
    { id: `fn${i}`, service: "lambda" },
  ]).flat(),
  edges: Array.from({ length: 6 }, (_, i) => [
    { from: `u${i}`, to: `api${i}` },
    { from: `api${i}`, to: `fn${i}` },
  ]).flat(),
};

function expectCalm(s: Score) {
  expect(auditScore(s)).toEqual([]);
  for (const e of s.events) {
    expect(e.hz).toBeGreaterThanOrEqual(SAFE_BAND.lowHz);
    expect(e.hz).toBeLessThanOrEqual(SAFE_BAND.highHz);
    expect(e.gain).toBeLessThanOrEqual(CALM.maxPeakGain);
  }
  for (const spec of toSoundSpecs(s)) for (const l of spec.layers) if (l.kind === "tone") expect(CALM.harshWaves).not.toContain(l.wave);
}

describe("hear your architecture breathe", () => {
  it("is deterministic", () => {
    expect(breathe(sample, near)).toEqual(breathe(sample, near));
  });

  it("speeds the pulse as requests grow, inside a calm 40 to 120 beats", () => {
    const bpms = [0, 1, 10, 100, 1000, 10_000, 100_000, 1_000_000].map(tempoOf);
    for (let i = 1; i < bpms.length; i++) expect(bpms[i]!).toBeGreaterThan(bpms[i - 1]! - 1e-9);
    expect(bpms[0]).toBe(40);
    expect(bpms[bpms.length - 1]).toBe(120);
    const slow = breathe(sample, { ...near, rps: 20 }).streams[0]!.bpm;
    const fast = breathe(sample, { ...near, rps: 500 }).streams[0]!.bpm;
    expect(fast).toBeGreaterThan(slow);
  });

  it("lets the echo grow with the wait, clamped to 40 and 900 ms", () => {
    expect(echoOf(0)).toBe(40);
    expect(echoOf(99_999)).toBe(900);
    const a = breathe(sample, same).streams.find((s) => s.label.includes("Lambda") || s.label.includes("DynamoDB"))!;
    const b = breathe(sample, far).streams.find((s) => s.label === a.label)!;
    expect(b.latencyMs).toBeGreaterThan(a.latencyMs);
    expect(b.echoMs).toBeGreaterThan(a.echoMs);
  });

  it("adds gentle stumbles for a bottleneck, more in a 10 times spike", () => {
    const calm = breathe(sample, near);
    expect(stumbles(calm)).toBe(0);
    const spike = breathe(sample, { ...near, spikeFactor: 10 });
    expect(stumbles(spike)).toBeGreaterThan(0);
    const bigger = breathe(sample, { ...near, spikeFactor: 40 });
    expect(stumbles(bigger)).toBeGreaterThan(stumbles(spike));
    expect(spike.legend.some((l) => l.includes("stumbles"))).toBe(true);
    expectCalm(spike);
  });

  it("drips slowly for a cost leak and stays quiet without one", () => {
    expect(breathe(sample, near).events.some((e) => e.kind === "drip")).toBe(false);
    const leaky: CloudGraph = { ...sample, nodes: [...sample.nodes, { id: "old", service: "redshift" }] };
    const s = breathe(leaky, near);
    const drips = s.events.filter((e) => e.kind === "drip");
    expect(drips.length).toBeGreaterThanOrEqual(2);
    expect(drips.every((d) => d.streamId === AMBIENT_ID)).toBe(true);
    expect(drips[1]!.atMs - drips[0]!.atMs).toBeGreaterThanOrEqual(2000);
    expect(s.legend.some((l) => l.includes("drip"))).toBe(true);
  });

  it("taps for a cache and thins a voice with a single point of failure", () => {
    const s = breathe(sample, near);
    expect(s.events.some((e) => e.kind === "tap")).toBe(true);
    const one: CloudGraph = {
      nodes: [user, { id: "lb", service: "elastic-load-balancing" }, { id: "vm", service: "ec2" }],
      edges: [{ from: "user", to: "lb" }, { from: "lb", to: "vm" }],
    };
    const two: CloudGraph = { ...one, nodes: one.nodes.map((n) => (n.id === "vm" ? { ...n, config: { replicas: 2 } } : n)) };
    const thin = breathe(one, near);
    const full = breathe(two, near);
    expect(thin.streams[0]!.thinned).toBe(true);
    expect(full.streams[0]!.thinned).toBe(false);
    const gain = (x: Score) => x.events.find((e) => e.kind === "pulse")!.gain;
    expect(gain(thin)).toBeLessThan(gain(full));
    expect(thin.events.some((e) => e.kind === "tap")).toBe(false);
  });

  it("keeps every event calm and folds many paths into at most four voices", () => {
    for (const s of [breathe(sample, near), breathe(sample, { ...near, spikeFactor: 10 }), breathe(wide, near)]) {
      expect(s.streams.length).toBeLessThanOrEqual(4);
      expect(s.legend.length).toBeLessThanOrEqual(4);
      expectCalm(s);
    }
    const w = breathe(wide, near);
    expect(w.streams).toHaveLength(4);
    expect(w.streams[3]!.paths).toBe(3);
    expect(w.streams[3]!.label).toMatch(/^the rest/);
  });

  it("compares before and after with a calm silence and says what changed", () => {
    const r = breatheWhatIf(sample, near, { kind: "scaleTraffic", factor: 10 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { score, before, summary } = r.comparison;
    const gapStart = before.durationMs;
    expect(score.events.some((e) => e.atMs >= gapStart && e.atMs < gapStart + 1500)).toBe(false);
    expect(summary.length).toBeGreaterThan(0);
    expect(summary.length).toBeLessThanOrEqual(4);
    expect(summary.join(" ")).toMatch(/speeds up/);
    expect(summary.join(" ")).toMatch(/stumbles/);
    expect(score.streams.length).toBeLessThanOrEqual(4);
    expectCalm(score);
    expect(compareBreath(before, before).summary[0]).toMatch(/keeps its pace/);
  });

  it("speaks without long dashes", () => {
    const r = breatheWhatIf(sample, near, { kind: "scaleTraffic", factor: 10 });
    const lines = [...breathe(sample, near).legend, ...(r.ok ? r.comparison.summary : [])];
    for (const l of lines) expect(LONG_DASH.test(l)).toBe(false);
  });
});
