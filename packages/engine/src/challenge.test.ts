import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { BlindfoldChallenge, DEFAULT_CHALLENGES, TRAIL_LIMIT, curvePoints, describeTrail, pathTones, scoreFromError } from "./challenge";
import { keyToAction } from "./keymap";
import { frequencyToY } from "./sonify";
import { curveDoc } from "./testdocs";

describe("scoreFromError", () => {
  it("is 100 when exact, 0 when far, and monotonic", () => {
    expect(scoreFromError(0)).toBe(100);
    expect(scoreFromError(0.01)).toBe(100);
    expect(scoreFromError(0.2)).toBe(0);
    let last = 101;
    for (let e = 0; e <= 0.25; e += 0.005) {
      const s = scoreFromError(e);
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
  });
});

describe("BlindfoldChallenge", () => {
  const make = () => new BlindfoldChallenge(assertTactileDoc(fixtures.parabola), DEFAULT_CHALLENGES["fixture-parabola"]!);

  it("never announces landmarks during the challenge", () => {
    const c = make();
    const said: string[] = [];
    const cues: string[] = [];
    c.explorer.on("speech", (s) => said.push(s.text));
    c.explorer.on("cue", (q) => cues.push(q.kind));
    c.start(0);
    for (let i = 0; i < 80; i++) c.explorer.command({ type: "move", dx: 1 });
    c.explorer.command({ type: "nextLandmark" });
    expect(said.join(" ")).not.toMatch(/vertex|root/i);
    expect(cues).not.toContain("landmark");
  });

  it("scores a perfect guess at the vertex", () => {
    const c = make();
    c.start(1_000);
    c.explorer.command({ type: "moveTo", x: 2 });
    const r = c.lock(13_500);
    expect(r.score).toBe(100);
    expect(r.rating).toBe("perfect");
    expect(r.durationMs).toBe(12_500);
    expect(r.summary).toBe("Perfect. You found it without seeing anything. The lowest point is at 2, minus 1. You chose 2, minus 1.");
  });

  it("takes either meeting of two waves that meet twice, and shows the wave the guess was made on", () => {
    const at = (x: number, turns = 0) => {
      const c = new BlindfoldChallenge(assertTactileDoc(fixtures.sineCosine), DEFAULT_CHALLENGES["fixture-sine-cosine"]!);
      c.start(0);
      for (let i = 0; i < turns; i++) c.command({ type: "nextElement" });
      c.command({ type: "moveTo", x });
      return { r: c.lock(1), curve: c.targetCurve(3) };
    };
    const first = at(Math.PI / 4);
    expect(first.r.score).toBe(100);
    expect(first.r.target.at[0]).toBeCloseTo(0.785, 2);
    const second = at((5 * Math.PI) / 4);
    expect(second.r.score).toBe(100);
    expect(second.r.target.at[0]).toBeCloseTo(3.927, 2);
    expect(second.r.summary).toContain("The meeting point is at 3.93");
    expect(at(3.5).r.target.at[0]).toBeCloseTo(3.927, 2);
    // On the sine the curve starts at 0, on the cosine at 1.
    expect(first.curve[0]![1]).toBeCloseTo(0);
    expect(at(Math.PI / 4, 1).curve[0]![1]).toBeCloseTo(1);
  });

  it("scores a nearby guess lower and a far guess at zero", () => {
    const near = make();
    near.start(0);
    near.explorer.command({ type: "moveTo", x: 2.5 });
    const r1 = near.lock(1);
    expect(r1.score).toBeGreaterThan(50);
    expect(r1.score).toBeLessThan(100);

    const far = make();
    far.start(0);
    far.explorer.command({ type: "moveTo", x: -2 });
    expect(far.lock(1).score).toBe(0);
  });

  it("locks once", () => {
    const c = make();
    c.start(0);
    const a = c.lock(5);
    c.explorer.command({ type: "moveTo", x: 2 });
    expect(c.lock(10)).toBe(a);
  });

  it("can be solved by listening alone: follow the pitch down to its lowest point", () => {
    // A simulated listener that only hears pitch, never sees coordinates.
    const c = make();
    c.start(0);
    let lowestHz = Infinity;
    let stepsSinceLowest = 0;
    let bestStep = 0;
    let step = 0;
    c.explorer.on("tone", (t) => {
      step++;
      if (t.clipped) return; // off the chart: the listener hears the muffled "clipped" sound and keeps going
      if (t.hz < lowestHz) {
        lowestHz = t.hz;
        bestStep = step;
        stepsSinceLowest = 0;
      } else stepsSinceLowest++;
    });
    while (stepsSinceLowest < 5) c.explorer.command({ type: "move", dx: 1 });
    for (let i = step; i > bestStep; i--) c.explorer.command({ type: "move", dx: -1 });
    const r = c.lock(20_000);
    expect(r.score).toBeGreaterThanOrEqual(95);
    expect(frequencyToY(lowestHz, c.doc.space)).toBeCloseTo(-1, 1);
  });

  it("records the trail from start to lock, thinned to the limit", () => {
    const c = make();
    c.explorer.command({ type: "move", dx: 1 }); // before start: not recorded
    c.start(0);
    const first = c.trail[0]!;
    for (let i = 0; i < 40; i++) c.explorer.command({ type: "move", dx: 1 });
    const r = c.lock(5_000);
    expect(r.trail[0]).toEqual(first);
    expect(r.trail.length).toBe(41);
    expect(r.trail[r.trail.length - 1]).toEqual(r.guess);
    c.explorer.command({ type: "move", dx: 1 }); // after lock: not recorded
    expect(c.trail.length).toBe(41);

    const long = make();
    long.start(0);
    for (let i = 0; i < 2_000; i++) long.explorer.command({ type: "move", dx: i % 160 < 80 ? 1 : -1 });
    const lr = long.lock(1);
    expect(lr.trail.length).toBeLessThanOrEqual(TRAIL_LIMIT);
    expect(lr.trail[lr.trail.length - 1]).toEqual(lr.guess);
  });

  it("gives the real curve and plays paths with the explorer's mapping", () => {
    const c = make();
    const curve = c.targetCurve(50);
    expect(curve).toHaveLength(50);
    const tones = pathTones(curve, c.doc.space);
    const lowest = tones.reduce((a, b) => (b.hz < a.hz ? b : a));
    expect(frequencyToY(lowest.hz, c.doc.space)).toBeCloseTo(c.target.at[1], 0);
    expect(tones[0]!.pan).toBeLessThan(0);
    expect(tones[tones.length - 1]!.pan).toBeGreaterThan(0);
    expect(pathTones([[0, Number.NaN]], c.doc.space)).toEqual([]);
  });

  it("refuses landmark jumps, the description and another mode, so the round stays a search by ear along the curve", () => {
    const c = make();
    const said: string[] = [];
    c.explorer.on("speech", (s) => said.push(s.text));
    c.start(0);
    const before = c.explorer.position;
    expect(c.command({ type: "nextLandmark" })).toBe(false);
    expect(c.command({ type: "describe" })).toBe(false);
    expect(c.command({ type: "toggleMode" })).toBe(false);
    expect(c.explorer.currentMode).toBe("trace");
    expect(c.explorer.position).toEqual(before);
    expect(said.join(" ")).toMatch(/Find it by listening/);
    expect(c.command({ type: "move", dx: 1 })).toBe(true);
    c.lock(1);
    expect(c.command({ type: "move", dx: 1 })).toBe(false);
  });

  it("describes a trail in words", () => {
    expect(describeTrail([[0, 0]])).toMatch(/did not move/);
    expect(describeTrail([[-2, 0], [0, 0], [1, 0]])).toMatch(/minus 2 to x equals 1, without turning back/);
    expect(describeTrail([[-2, 0], [1, 0], [0, 0], [2, 0]])).toMatch(/turned back 2 times/);
  });

  it("reveals the curve as it was played, with the slider values it was opened with", () => {
    const doc = curveDoc("a*x^2 - 4", { params: [{ id: "a", label: "a", value: 1, min: -3, max: 3, step: 0.5 }] });
    const c = new BlindfoldChallenge(doc, { target: "root", name: "crossing", prompt: "p", timeLimitSec: 30 }, { params: { a: 0.25 } });
    c.start(0);
    c.explorer.command({ type: "moveTo", x: 4 });
    expect(c.lock(1).score).toBe(100);
    for (const [x, y] of c.targetCurve()) expect(y).toBeCloseTo(0.25 * x * x - 4, 9);
    // Without values it is the document's own curve.
    for (const [x, y] of curvePoints(doc)) expect(y).toBeCloseTo(x * x - 4, 9);
  });

  it("scores by share of each axis when the units differ", () => {
    const hill = curveDoc("900 - 9*(x - 10)^2", { x: [0, 20], y: [0, 1000] });
    const at = (x: number) => {
      const c = new BlindfoldChallenge(hill, { target: "vertex", name: "top", prompt: "p", timeLimitSec: 30 });
      c.start(0);
      c.explorer.command({ type: "moveTo", x });
      return c.lock(1).score;
    };
    expect(at(10)).toBe(100);
    expect(at(13)).toBeLessThan(50); // 81 lower, but 3 of 20 to the side
  });

  it("refuses a diagram without the target landmark", () => {
    expect(() => new BlindfoldChallenge(assertTactileDoc(fixtures.parallelResistors), DEFAULT_CHALLENGES["fixture-parabola"]!)).toThrow(/no vertex/);
  });
});

describe("keyToAction", () => {
  it("maps arrows by mode and modifiers", () => {
    expect(keyToAction({ key: "ArrowRight" }, "trace")).toEqual({ kind: "command", command: { type: "move", dx: 1, scale: "normal" } });
    expect(keyToAction({ key: "ArrowLeft", shiftKey: true }, "trace")).toEqual({ kind: "command", command: { type: "move", dx: -1, scale: "fine" } });
    expect(keyToAction({ key: "ArrowUp" }, "trace")).toEqual({ kind: "command", command: { type: "nextElement" } });
    expect(keyToAction({ key: "ArrowUp", ctrlKey: true }, "free")).toEqual({ kind: "command", command: { type: "move", dy: 1, scale: "coarse" } });
    expect(keyToAction({ key: "L", shiftKey: true }, "trace")).toEqual({ kind: "command", command: { type: "prevLandmark" } });
    expect(keyToAction({ key: " " }, "trace")).toEqual({ kind: "lock" });
  });

  it("lets unknown keys and Alt shortcuts pass through", () => {
    expect(keyToAction({ key: "Tab" }, "trace")).toBeNull();
    expect(keyToAction({ key: "ArrowRight", altKey: true }, "trace")).toBeNull();
  });
});
