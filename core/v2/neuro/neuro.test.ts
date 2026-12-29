import { SOUND_LIBRARY, type SoundSpec } from "@unseen/engine";
import { Element, LandmarkKind, type Space } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { PAUSE, compileProsody, type ProsodyPart } from "../prosody/prosody";
import {
  CALM,
  DisclosureGate,
  ELEMENT_TIMBRE,
  LANDMARK_TIMBRE,
  MAX_STREAMS,
  MIN_STREAM_SEMITONES,
  PredictionGate,
  SAFE_BAND,
  STRUCTURAL_PAUSE,
  assertBreaths,
  assignStreams,
  auditLibrary,
  auditSound,
  chunkFacts,
  encodeElement,
  encodePoint,
  hzOfMel,
  isPentatonic,
  melOf,
  separationScore,
  spokenBreaths,
  timbreKey,
  withStructuralPauses,
} from "./index";

const space: Space = { dimensions: 2, x: { min: -10, max: 10 }, y: { min: 0, max: 100 } };

describe("cross-modal encoder", () => {
  it("round trips Mel and Hz", () => {
    for (const hz of [180, 261.63, 440, 1000, 1200]) expect(hzOfMel(melOf(hz))).toBeCloseTo(hz, 6);
  });

  it("maps y to a rising pitch inside the safe band, linear in Mel", () => {
    let last = -Infinity;
    const mels: number[] = [];
    for (let i = 0; i <= 100; i++) {
      const p = encodePoint([0, i], space);
      expect(p.hz).toBeGreaterThan(last);
      expect(p.hz).toBeGreaterThanOrEqual(SAFE_BAND.lowHz);
      expect(p.hz).toBeLessThanOrEqual(SAFE_BAND.highHz);
      expect(p.clipped).toBe(false);
      last = p.hz;
      mels.push(p.mel);
    }
    expect(encodePoint([0, 0], space).hz).toBeCloseTo(180, 9);
    expect(encodePoint([0, 100], space).hz).toBeCloseTo(1200, 9);
    const step = mels[1]! - mels[0]!;
    for (let i = 1; i < mels.length; i++) expect(mels[i]! - mels[i - 1]!).toBeCloseTo(step, 9);
  });

  it("uses the engine's pan for x", () => {
    expect(encodePoint([-10, 50], space).pan).toBeCloseTo(-0.9);
    expect(encodePoint([10, 50], space).pan).toBeCloseTo(0.9);
    expect(encodePoint([0, 50], space).pan).toBeCloseTo(0);
  });

  it("clamps and flags points outside the axes", () => {
    const high = encodePoint([0, 250], space);
    expect(high).toMatchObject({ clipped: true, clippedAxis: { x: false, y: true }, hz: 1200 });
    const left = encodePoint([-50, 10], space);
    expect(left.clippedAxis).toEqual({ x: true, y: false });
    expect(left.pan).toBeCloseTo(-0.9);
    const bad = encodePoint([0, Number.NaN], space);
    expect(bad.clipped).toBe(true);
    expect(bad.hz).toBe(180);
  });

  it("rejects a band that is upside down", () => {
    expect(() => encodePoint([0, 0], space, { lowHz: 900, highHz: 200 })).toThrow();
  });

  it("gives every element type and every landmark kind its own timbre, never sawtooth", () => {
    const types = Element.options.map((o) => o.shape.type.value);
    const el = types.map((t) => timbreKey(encodeElement({ element: t }).timbre));
    expect(new Set(el).size).toBe(types.length);
    expect(types).toHaveLength(9);
    const lm = LandmarkKind.options.map((k) => timbreKey(encodeElement({ landmark: k }).timbre));
    expect(new Set(lm).size).toBe(LandmarkKind.options.length);
    for (const t of [...Object.values(ELEMENT_TIMBRE), ...Object.values(LANDMARK_TIMBRE)]) {
      expect(["sine", "triangle"]).toContain(t.wave);
      expect(t.harmonics[0]).toBe(1);
    }
    const withPlace = encodeElement({ landmark: "max" }, [5, 75], space);
    expect(withPlace.point?.pan).toBeGreaterThan(0);
  });
});

describe("working memory chunker", () => {
  it("never puts more than four facts in a breath", () => {
    for (let n = 0; n <= 40; n++) {
      const facts = Array.from({ length: n }, (_, i) => `Fact ${i + 1}`);
      for (const max of [1, 2, 3, 4, 7, 100]) {
        const breaths = chunkFacts(facts, max);
        expect(breaths.flat()).toEqual(facts);
        for (const b of breaths) {
          expect(b.length).toBeGreaterThan(0);
          expect(b.length).toBeLessThanOrEqual(Math.min(4, max));
        }
        expect(() => assertBreaths(breaths)).not.toThrow();
      }
    }
  });

  it("balances breaths and drops empty facts", () => {
    expect(chunkFacts(["a", "b", "c", "d", "e"]).map((b) => b.length)).toEqual([3, 2]);
    expect(chunkFacts(["a", " ", "", "b"])).toEqual([["a", "b"]]);
  });

  it("refuses a breath that is too full or empty", () => {
    expect(() => assertBreaths([["a", "b", "c", "d", "e"]])).toThrow(/most is 4/);
    expect(() => assertBreaths([[]])).toThrow(/empty/);
  });

  it("speaks breaths with a long pause between them", () => {
    const parts = spokenBreaths(chunkFacts(["One", "Two.", "Three", "Four", "Five", "Six"]));
    expect(parts).toEqual([
      { text: "One. Two. Three.", pauseMs: PAUSE.long, depth: 0 },
      { text: "Four. Five. Six.", pauseMs: 0, depth: 0 },
    ]);
  });

  it("holds structural pauses in 250 to 500 ms and keeps the long pause before equals", () => {
    const structure = new Set(["the fraction", "over", "end fraction", "the quantity", "end quantity", "to the power of", "end power", "end root", "end", "squared", "cubed"]);
    for (const src of ["(x + 1)/(x - 1) = y^(2 + n)", "sqrt(x + 1) + (a + b)^2", "a/b = c", "(2x)^(n - 1) - 3"]) {
      const parts = withStructuralPauses(compileProsody(src));
      parts.forEach((p, i) => {
        const next = parts[i + 1];
        if (!next) return expect(p.pauseMs).toBe(0);
        if (next.text === "equals") return expect(p.pauseMs).toBe(PAUSE.long);
        const isBoundary = p.pauseMs > 0 && (structure.has(p.text) || structure.has(next.text) || p.depth !== next.depth);
        if (isBoundary || p.text === "the fraction") {
          expect(p.pauseMs, `${src}: ${p.text}`).toBeGreaterThanOrEqual(STRUCTURAL_PAUSE.minMs);
          expect(p.pauseMs, `${src}: ${p.text}`).toBeLessThanOrEqual(STRUCTURAL_PAUSE.maxMs);
        }
      });
    }
  });

  it("lifts a short structural pause and lowers a long one, without changing other parts", () => {
    const parts: ProsodyPart[] = [
      { text: "the fraction", pauseMs: 200, depth: 0 },
      { text: "a", pauseMs: 900, depth: 1 },
      { text: "over", pauseMs: 0, depth: 0 },
      { text: "b", pauseMs: 200, depth: 1 },
      { text: "plus", pauseMs: 0, depth: 1 },
      { text: "c", pauseMs: 0, depth: 1 },
    ];
    const out = withStructuralPauses(parts);
    expect(out.map((p) => p.pauseMs)).toEqual([250, 500, 0, 200, 0, 0]);
    expect(parts[0]!.pauseMs).toBe(200);
  });
});

describe("progressive disclosure gate", () => {
  it("opens the layers in order", () => {
    const gate = new DisclosureGate();
    expect(gate.request("s1", 1).allowed).toBe(true);
    expect(gate.request("s1", 2)).toMatchObject({ allowed: false, reason: "needs-layer-1", suggest: 1 });
    expect(gate.markHeard("s1", 3).allowed).toBe(false);
    expect(gate.hasHeard("s1", 3)).toBe(false);
    gate.markHeard("s1", 1);
    expect(gate.request("s1", 2).allowed).toBe(true);
    expect(gate.request("s1", 3)).toMatchObject({ allowed: false, reason: "needs-layer-2", suggest: 2 });
    gate.markHeard("s1", 2);
    expect(gate.request("s1", 3).allowed).toBe(true);
    expect(gate.request("s2", 2).allowed).toBe(false);
  });

  it("lets a power user skip layer 2 but never the shape", () => {
    const gate = new DisclosureGate({ powerUser: true });
    expect(gate.request("s", 3)).toMatchObject({ allowed: false, reason: "needs-layer-1" });
    gate.markHeard("s", 1);
    expect(gate.request("s", 3).allowed).toBe(true);
    gate.setPowerUser(false);
    expect(gate.request("s", 3).allowed).toBe(false);
  });

  it("saves and loads its state", () => {
    const gate = new DisclosureGate();
    gate.markHeard("s", 1);
    gate.markHeard("s", 2);
    const json = JSON.parse(JSON.stringify(gate));
    const back = DisclosureGate.fromJSON(json);
    expect(back.toJSON()).toEqual({ powerUser: false, heard: { s: [1, 2] } });
    expect(back.request("s", 3).allowed).toBe(true);
    back.reset("s");
    expect(back.request("s", 2).allowed).toBe(false);
    expect(() => DisclosureGate.fromJSON({ powerUser: "yes", heard: {} })).toThrow();
  });
});

describe("prediction gate", () => {
  it("refuses to reveal before a guess", () => {
    const g = new PredictionGate();
    g.ask({ id: "q1", kind: "numeric", truth: 10, tolerance: 1 });
    expect(g.reveal("q1").ok).toBe(false);
    expect(g.predict("q1", 10.5)).toEqual({ ok: true, value: "predicted" });
    const r = g.reveal("q1");
    expect(r).toEqual({ ok: true, value: { prediction: 10.5, truth: 10, error: 0.5, withinTolerance: true } });
    expect(g.stage("q1")).toBe("revealed");
    expect(g.predict("q1", 3).ok).toBe(false);
  });

  it("allows a skip only after enough hints", () => {
    const g = new PredictionGate({ skipAfterHints: 2 });
    g.ask({ id: "q", kind: "choice", truth: "up", options: ["up", "down"] });
    expect(g.skip("q").ok).toBe(false);
    g.hint("q");
    const one = g.skip("q");
    expect(one.ok).toBe(false);
    if (!one.ok) expect(one.reason).toMatch(/1 more hint\./);
    g.hint("q");
    expect(g.skip("q")).toEqual({ ok: true, value: "skipped" });
    expect(g.reveal("q")).toEqual({ ok: true, value: { prediction: null, truth: "up", error: null, withinTolerance: false } });
  });

  it("judges choices without case and rejects bad items", () => {
    const g = new PredictionGate();
    g.ask({ id: "c", kind: "choice", truth: "Left", options: ["Left", "Right"] });
    g.predict("c", " left ");
    expect(g.reveal("c")).toMatchObject({ ok: true, value: { error: 0, withinTolerance: true } });
    expect(() => g.ask({ id: "x", kind: "choice", truth: "up", options: ["a", "b"] })).toThrow();
    expect(g.predict("c", Number.NaN).ok).toBe(false);
    expect(g.reveal("missing").ok).toBe(false);
  });

  it("sums up prediction and retention across items", () => {
    const g = new PredictionGate({ skipAfterHints: 0 });
    g.ask({ id: "a", kind: "numeric", truth: 10, tolerance: 1 });
    g.ask({ id: "b", kind: "numeric", truth: 4, tolerance: 0 });
    g.ask({ id: "c", kind: "choice", truth: "up", options: ["up", "down"] });
    g.predict("a", 15);
    g.predict("b", 4);
    g.skip("c");
    for (const id of ["a", "b", "c"]) g.reveal(id);
    expect(g.recall("a", 10).ok).toBe(true);
    g.recall("b", 4);
    g.recall("c", "up");
    const s = g.summary();
    expect(s).toMatchObject({ items: 3, predicted: 2, skipped: 1, revealed: 3, recalled: 3 });
    expect(s.predictionHitRate).toBeCloseTo(0.5);
    expect(s.meanNumericError).toBeCloseTo(0.25);
    expect(s.recallHitRate).toBeCloseTo(1);
    expect(s.retentionDelta).toBeCloseTo(1 - 1 / 3);
    const back = PredictionGate.fromJSON(JSON.parse(JSON.stringify(g)));
    expect(back.summary()).toEqual(s);
  });

  it("refuses recall before the reveal", () => {
    const g = new PredictionGate();
    g.ask({ id: "a", kind: "numeric", truth: 1, tolerance: 0 });
    expect(g.recall("a", 1).ok).toBe(false);
    expect(new PredictionGate().summary().retentionDelta).toBeNull();
  });
});

describe("auditory streams", () => {
  it("gives 1 to 4 streams distinct cues that do not merge", () => {
    for (let n = 1; n <= MAX_STREAMS; n++) {
      const r = assignStreams(n);
      if (!r.ok) throw new Error("expected streams");
      const s = r.streams;
      expect(s).toHaveLength(n);
      expect(new Set(s.map((v) => timbreKey(v.timbre))).size).toBe(n);
      expect(new Set(s.map((v) => v.modulationHz)).size).toBe(n);
      expect(new Set(s.map((v) => v.panOffset)).size).toBe(n);
      for (const v of s) {
        expect(v.baseHz).toBeGreaterThanOrEqual(SAFE_BAND.lowHz);
        expect(v.baseHz).toBeLessThanOrEqual(SAFE_BAND.highHz);
      }
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const semis = Math.abs(12 * Math.log2(s[i]!.baseHz / s[j]!.baseHz));
          expect(semis).toBeGreaterThanOrEqual(MIN_STREAM_SEMITONES);
          expect(separationScore(s[i]!, s[j]!).willMerge).toBe(false);
        }
    }
    expect(assignStreams(2)).toEqual(assignStreams(2));
  });

  it("keeps ids and labels and refuses more than four", () => {
    const r = assignStreams([{ id: "f", label: "f of x" }, { id: "g" }]);
    expect(r.ok && r.streams.map((s) => [s.id, s.label])).toEqual([["f", "f of x"], ["g", undefined]]);
    const many = assignStreams(5);
    expect(many).toMatchObject({ ok: false, error: "too-many-streams", count: 5 });
    if (!many.ok) expect(many.advice).toMatch(/turns/);
    expect(() => assignStreams([{ id: "a" }, { id: "a" }])).toThrow();
  });

  it("scores two identical streams as merging", () => {
    const r = assignStreams(1);
    if (!r.ok) throw new Error("expected streams");
    const s = r.streams[0]!;
    expect(separationScore(s, s)).toMatchObject({ willMerge: true, score: 0 });
    const close = { ...s, baseHz: s.baseHz * 2 ** (1 / 12) };
    expect(separationScore(s, close).cues.pitch).toBe(false);
  });
});

describe("calm audio", () => {
  it("passes every sound of the library", () => {
    expect(auditLibrary()).toEqual({});
    for (const spec of Object.values(SOUND_LIBRARY)) expect(auditSound(spec)).toEqual([]);
  });

  it("knows the pentatonic notes", () => {
    for (const hz of [98, 130.81, 164.81, 196, 261.63, 440, 1046.5]) expect(isPentatonic(hz), String(hz)).toBe(true);
    for (const hz of [116.5, 185, 277.18, 349.23]) expect(isPentatonic(hz), String(hz)).toBe(false);
  });

  it("flags the old buzz, gong and harsh blip", () => {
    const base = { label: "Old", meaning: "Old.", group: "explore", wet: 0 } as const;
    const buzz: SoundSpec = { ...base, layers: [{ kind: "tone", at: 0, hz: 110, wave: "sawtooth", attack: 0.005, decay: 0.16, gain: 0.12 }, { kind: "tone", at: 0, hz: 116.5, wave: "sawtooth", attack: 0.005, decay: 0.16, gain: 0.12 }] };
    const rules = (s: SoundSpec) => new Set(auditSound(s).map((i) => i.rule));
    expect([...rules(buzz)]).toEqual(expect.arrayContaining(["harsh-wave", "beating", "off-scale"]));
    const gong: SoundSpec = { ...base, layers: [{ kind: "fm", at: 0, hz: 98, ratio: 1.41, index: 4, decay: 2, gain: 0.3 }] };
    expect([...rules(gong)]).toEqual(expect.arrayContaining(["low-rumble", "fm-index", "too-long"]));
    const loud: SoundSpec = { ...base, layers: [{ kind: "tone", at: 0, hz: 440, wave: "sine", attack: 0.001, decay: 0.2, gain: 0.3 }, { kind: "tone", at: 0, hz: 659.25, wave: "sine", attack: 0.001, decay: 0.2, gain: 0.3 }, { kind: "noise", at: 0, centerHz: 900, q: 4, decay: 0.05, gain: 0.9 }] };
    expect([...rules(loud)]).toEqual(expect.arrayContaining(["attack", "stack-gain", "noise-gain"]));
    expect(CALM.maxPeakGain).toBeLessThan(0.5);
  });
});
