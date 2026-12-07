import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { BlindfoldChallenge, DEFAULT_CHALLENGES, scoreFromError } from "./challenge";
import { keyToAction } from "./keymap";
import { frequencyToY } from "./sonify";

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
    expect(r.summary).toContain("The vertex is at 2, minus 1");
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
