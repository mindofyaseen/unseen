import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { Explorer, type CueEvent, type Speech, type ToneFrame } from "./explorer";
import { DEFAULT_SONIFY } from "./sonify";

function record(explorer: Explorer) {
  const cues: CueEvent[] = [];
  const speech: Speech[] = [];
  const tones: ToneFrame[] = [];
  explorer.on("cue", (c) => cues.push(c));
  explorer.on("speech", (s) => speech.push(s));
  explorer.on("tone", (t) => tones.push(t));
  return { cues, speech, tones };
}

const parabola = () => assertTactileDoc(fixtures.parabola);

describe("Explorer in trace mode", () => {
  it("starts at the left edge of the curve in trace mode", () => {
    const e = new Explorer(parabola());
    expect(e.currentMode).toBe("trace");
    expect(e.position).toEqual([-2, 15]);
  });

  it("maps lower y to lower pitch and left to right pan", () => {
    const e = new Explorer(parabola());
    e.command({ type: "moveTo", x: 0 }); // y = 3
    const high = e.tone();
    e.command({ type: "moveTo", x: 2 }); // y = -1, the vertex
    const low = e.tone();
    expect(low.hz).toBeLessThan(high.hz);
    expect(low.hz).toBeGreaterThanOrEqual(DEFAULT_SONIFY.lowHz);
    expect(low.pan).toBeGreaterThan(high.pan);
  });

  it("clicks when the curve crosses the x axis and chimes at landmarks", () => {
    const e = new Explorer(parabola());
    const { cues, speech } = record(e);
    e.command({ type: "moveTo", x: 0.5 });
    e.command({ type: "moveTo", x: 1.5 }); // crosses root at 1
    expect(cues.map((c) => c.kind)).toContain("x-axis");
    expect(cues.some((c) => c.kind === "landmark" && c.landmark?.kind === "root")).toBe(true);
    expect(speech.at(-1)?.text).toBe("Root at x equals 1");
  });

  it("jumps between landmarks in x order", () => {
    const e = new Explorer(parabola());
    const { speech } = record(e);
    e.command({ type: "nextLandmark" });
    e.command({ type: "nextLandmark" });
    e.command({ type: "nextLandmark" });
    expect(speech.map((s) => s.text)).toEqual([
      "Crosses the y axis at 3",
      "Root at x equals 1",
      "Vertex at 2, minus 1",
    ]);
    expect(e.position).toEqual([2, -1]);
  });

  it("buzzes at the boundary and stays inside", () => {
    const e = new Explorer(parabola());
    const { cues } = record(e);
    e.command({ type: "move", dx: -1 });
    expect(cues.map((c) => c.kind)).toContain("boundary");
    expect(e.position[0]).toBe(-2);
  });

  it("moves in fine and coarse steps", () => {
    const e = new Explorer(parabola());
    e.command({ type: "moveTo", x: 0 });
    e.command({ type: "move", dx: 1 });
    expect(e.position[0]).toBeCloseTo(0.1, 10); // range 8 / 80
    e.command({ type: "move", dx: 1, scale: "fine" });
    expect(e.position[0]).toBeCloseTo(0.12, 10);
    e.command({ type: "move", dx: -1, scale: "coarse" });
    expect(e.position[0]).toBeCloseTo(-0.38, 10);
  });

  it("re-sonifies live when a param changes, like a teacher moving a slider", () => {
    const e = new Explorer(parabola());
    e.command({ type: "moveTo", x: 2 });
    const before = e.tone().hz;
    const lms: number[] = [];
    e.on("landmarks", ({ landmarks }) => lms.push(landmarks.length));
    e.command({ type: "setParam", id: "c", value: 7 }); // y at vertex becomes 3
    expect(e.position).toEqual([2, 3]);
    expect(e.tone().hz).toBeGreaterThan(before);
    expect(e.landmarks.find((l) => l.kind === "vertex")!.at).toEqual([2, 3]);
    expect(e.landmarks.filter((l) => l.kind === "root")).toHaveLength(0);
    expect(lms).toHaveLength(1);
    e.command({ type: "setParam", id: "c", value: 999 }); // clamped to max 10
    expect(e.params.c).toBe(10);
  });

  it("switches between curves", () => {
    const e = new Explorer(assertTactileDoc(fixtures.sineCosine));
    const { speech } = record(e);
    expect(e.focusedElementId).toBe("sin");
    e.command({ type: "nextElement" });
    expect(e.focusedElementId).toBe("cos");
    expect(speech.at(-1)?.text).toBe("Now tracing cosine");
    expect(e.position[1]).toBeCloseTo(1, 10);
  });

  it("answers where am I and describe", () => {
    const e = new Explorer(parabola());
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 2 });
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)).toEqual({ text: "On parabola at x 2, y minus 1", priority: "assertive" });
    e.command({ type: "describe" });
    expect(speech.at(-1)?.text).toContain("Parabola y = x^2 - 4x + 3.");
  });
});

describe("Explorer in free mode", () => {
  it("in free mode a circuit gets louder near a component", () => {
    const e = new Explorer(assertTactileDoc(fixtures.parallelResistors), { mode: "free" });
    expect(e.currentMode).toBe("free");
    e.command({ type: "moveTo", x: 4, y: 2 }); // on R1
    const on = e.tone();
    e.command({ type: "moveTo", x: 6, y: 2 }); // between resistors
    const between = e.tone();
    expect(on.gain).toBeGreaterThan(between.gain);
    expect(on.timbre).toBe("sawtooth"); // resistors buzz
  });

  it("describes the element under the cursor", () => {
    const e = new Explorer(assertTactileDoc(fixtures.parallelResistors), { mode: "free" });
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 8, y: 2 });
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)?.text).toContain("on R2, resistor 200 ohm");
  });

  it("refuses trace mode when there is no curve", () => {
    const e = new Explorer(assertTactileDoc(fixtures.parallelResistors), { mode: "free" });
    const { speech } = record(e);
    e.command({ type: "setMode", mode: "trace" });
    expect(e.currentMode).toBe("free");
    expect(speech.at(-1)?.text).toContain("needs a curve");
    // T skips trace and goes on to walk mode.
    e.command({ type: "toggleMode" });
    expect(e.currentMode).toBe("walk");
  });

  it("a failing listener never breaks navigation", () => {
    const e = new Explorer(parabola());
    e.on("tone", () => {
      throw new Error("ui bug");
    });
    const original = console.error;
    console.error = () => {};
    try {
      expect(() => e.command({ type: "moveTo", x: 1 })).not.toThrow();
    } finally {
      console.error = original;
    }
    expect(e.position[0]).toBe(1);
  });
});

describe("sampleCurve (ADR-040)", () => {
  it("samples the traced curve across the x range with the cursor index", () => {
    const explorer = new Explorer(assertTactileDoc(structuredClone(fixtures.parabola)));
    const s = explorer.sampleCurve(40)!;
    expect(s.ys).toHaveLength(40);
    expect(s.cursor).toBe(0);
    expect(s.ys.filter(Number.isFinite).length).toBeGreaterThan(30);
  });
});
