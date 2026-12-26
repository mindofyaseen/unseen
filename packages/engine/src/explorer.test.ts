import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { Explorer, type CueEvent, type Speech, type ToneFrame } from "./explorer";
import { presets } from "./presets";
import { DEFAULT_SONIFY } from "./sonify";
import { curveDoc, slider } from "./testdocs";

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

describe("key points in the Explorer", () => {
  it.each(presets().map((p) => [p.doc.id, p.doc] as const))("L reaches every key point of %s, Shift+L goes back the same way", (_id, doc) => {
    const e = new Explorer(doc, { mode: "free" });
    const places = new Set(e.landmarks.map((l) => l.at.join()));
    const press = (type: "nextLandmark" | "prevLandmark") =>
      Array.from(places, () => {
        e.command({ type });
        return e.position.join();
      });
    const forward = press("nextLandmark");
    expect(new Set(forward)).toEqual(places);
    expect(press("prevLandmark")).toEqual([...forward.slice(0, -1).reverse(), forward.at(-1)]);
  });

  it("says everything about one place in one message with one chime", () => {
    const e = new Explorer(curveDoc("x^2"));
    const { cues, speech } = record(e);
    e.command({ type: "nextLandmark" });
    expect(speech.map((s) => s.text)).toEqual(["Root at x equals 0. Vertex at 0, 0. Crosses the y axis at 0."]);
    expect(cues.filter((c) => c.kind === "landmark")).toHaveLength(1);
    speech.length = cues.length = 0;
    e.command({ type: "moveTo", x: -5 });
    e.command({ type: "moveTo", x: 5 });
    expect(speech.map((s) => s.text)).toEqual(["Root at x equals 0. Vertex at 0, 0. Crosses the y axis at 0."]);
    expect(cues.filter((c) => c.kind === "landmark")).toHaveLength(1);
  });

  it("names the points of one big step in the order they were passed", () => {
    const e = new Explorer(curveDoc("(x - 2) * (x + 2)"));
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 3 });
    speech.length = 0;
    e.command({ type: "moveTo", x: -3 });
    expect(speech.map((s) => s.text)).toEqual(["Root at x equals 2. Vertex at 0, minus 4. Crosses the y axis at minus 4. Root at x equals minus 2."]);
  });

  it("speaks a point its author put on a curve", () => {
    const doc = curveDoc("800 * 0.5^(x / 5)", {
      x: [0, 25],
      y: [0, 900],
      landmarks: [{ id: "half", kind: "custom", at: [5, 400], on: ["f1"], say: "One half life, 5 minutes: 400." }],
    });
    const e = new Explorer(doc);
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 5 });
    expect(speech.at(-1)?.text).toBe("One half life, 5 minutes: 400.");
  });

  it("does not take a far point for a near one when the axes have different units", () => {
    // One step of 0.3 minutes is far along x, though only a few counts up.
    const doc = curveDoc("10 + x", { x: [0, 25], y: [0, 9000], landmarks: [{ id: "p", kind: "custom", at: [12, 22], say: "The middle." }] });
    const e = new Explorer(doc, { mode: "free" });
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 9, y: 19 });
    expect(speech).toEqual([]);
    e.command({ type: "moveTo", x: 12.1, y: 60 });
    expect(speech.at(-1)?.text).toBe("The middle.");
  });

  it("counts key points in the description", () => {
    const e = new Explorer(curveDoc("x - 1"));
    const { speech } = record(e);
    e.command({ type: "describe" });
    expect(speech.at(-1)?.text).toContain("2 key points. Press L to visit them.");
    const empty = new Explorer(curveDoc("x + 1", { x: [1, 2], y: [0, 5] }));
    const heard = record(empty).speech;
    empty.command({ type: "nextLandmark" });
    expect(heard.at(-1)?.text).toBe("No key points here.");
  });
});

describe("key points while following a curve", () => {
  const half = curveDoc("sqrt(25 - x^2)", {
    x: [-6, 6],
    y: [-6, 6],
    landmarks: [
      { id: "centre", kind: "custom", at: [0, 0], say: "The centre." },
      { id: "p", kind: "custom", at: [3, 4], say: "Three, four." },
      { id: "far", kind: "custom", at: [-3, 0], on: ["f1"], say: "Named on the curve." },
    ],
  });
  /** What L says, once round. */
  const round = (e: Explorer) => {
    const { speech } = record(e);
    for (let i = 0; i < 12; i++) e.command({ type: "nextLandmark" });
    return new Set(speech.map((s) => s.text));
  };

  it("are the points on it: the centre of a circle is not, and is met in free mode", () => {
    const said = round(new Explorer(half));
    expect(said).not.toContain("The centre.");
    expect(said).toContain("Three, four."); // names no curve, but lies on this one
    expect(said).toContain("Named on the curve.");
    expect(round(new Explorer(half, { mode: "free" }))).toContain("The centre.");
  });

  it("are not told either when the point only passes above or below them", () => {
    const e = new Explorer(half);
    e.command({ type: "moveTo", x: -1 });
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 1 });
    expect(speech.map((s) => s.text).join(" ")).not.toContain("The centre.");
  });

  it("are one stop where the author rounded a number that the math finds in full", () => {
    const bell = curveDoc("0.3989423 * exp(-x^2 / 2)", {
      x: [-4, 4],
      y: [0, 0.45],
      landmarks: [{ id: "mean", kind: "max", at: [0, 0.3989], on: ["f1"], say: "The mean." }],
    });
    expect(round(new Explorer(bell))).toEqual(new Set(["The mean. Crosses the y axis at 0.399."]));
  });
});

describe("axis clicks", () => {
  const clicks = (expr: string, from: number, to: number) => {
    const e = new Explorer(curveDoc(expr));
    e.command({ type: "moveTo", x: from });
    const { cues } = record(e);
    e.command({ type: "moveTo", x: to });
    return cues.map((c) => c.kind).filter((k) => k.endsWith("-axis"));
  };

  it("clicks when it lands on an axis from either side, and not again when it leaves", () => {
    expect(clicks("5", -1, 0)).toEqual(["y-axis"]);
    expect(clicks("5", 1, 0)).toEqual(["y-axis"]);
    expect(clicks("5", 0, 1)).toEqual([]);
    expect(clicks("x - 2", 3, 2)).toEqual(["x-axis"]);
    expect(clicks("x - 2", 1, 2)).toEqual(["x-axis"]);
  });

  it("does not click for a jump over the axis, such as the pole of 1/x", () => {
    expect(clicks("1/x", -1, 1)).toEqual(["y-axis"]);
    expect(clicks("floor(x) + 0.5", -0.5, 0.5)).toEqual(["y-axis"]);
  });
});

describe("steps", () => {
  it("land exactly on round numbers, however many there were", () => {
    const e = new Explorer(curveDoc("1/x", { x: [-3, 3] }));
    e.command({ type: "home" });
    for (let i = 0; i < 40; i++) e.command({ type: "move", dx: 1 });
    expect(e.position[0]).toBe(0);
    const { speech } = record(e);
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)?.text).toBe("On f1 at x 0, where it is undefined");
  });

  it("say the figures a short axis needs", () => {
    const e = new Explorer(curveDoc("x / 50", { x: [0, 0.2], y: [0, 0.005] }));
    e.command({ type: "moveTo", x: 0.105 });
    const { speech } = record(e);
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)?.text).toBe("On f1 at x 0.105, y 0.0021");
  });
});

describe("a long jump", () => {
  it("tells how many points it passed and names only the place it came to", () => {
    const e = new Explorer(curveDoc("sin(x)", { x: [0, 10], y: [-2, 2] }));
    const { cues, speech } = record(e);
    e.command({ type: "moveTo", x: 9.42 });
    expect(speech.map((s) => s.text)).toEqual(["Passed 5 key points. Root at x equals 9.42."]);
    expect(cues.filter((c) => c.kind === "landmark")).toHaveLength(1);
  });
});

describe("free mode on a curve that jumps", () => {
  it("does not hear a line where there is none", () => {
    // 1/x comes from below and goes on above: nothing joins the two at x = 0.
    const e = new Explorer(curveDoc("1/x"), { mode: "free" });
    e.command({ type: "moveTo", x: 0, y: 0 });
    expect(e.tone().active).toBe(true); // near both branches, on neither
    const at0 = e.tone().gain;
    e.command({ type: "moveTo", x: 1, y: 1 });
    expect(e.tone().gain).toBeCloseTo(1, 2);
    expect(at0).toBeLessThan(0.5);
    const { speech } = record(e);
    e.command({ type: "moveTo", x: 0, y: 5 });
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)?.text).toBe("At x 0, y 5, on f1, a curve");
    e.command({ type: "moveTo", x: 0, y: 1 });
    e.command({ type: "whereAmI" });
    expect(speech.at(-1)?.text).toBe("At x 0, y 1, near f1, a curve");
  });
});

describe("opening a diagram", () => {
  it("opens with the given slider values, inside each slider's range", () => {
    const doc = curveDoc("a*x - 4", { params: [slider("a", 1, 0, 4)] });
    const e = new Explorer(doc, { params: { a: 2, nope: 7 } });
    expect(e.params).toEqual({ a: 2 });
    expect(e.position).toEqual([-10, -24]);
    expect(e.landmarks.find((l) => l.kind === "root")!.at).toEqual([2, 0]);
    expect(new Explorer(doc, { params: { a: 99 } }).params.a).toBe(4);
  });

  it("opens when one equation cannot be read and says which curve is silent", () => {
    const doc = curveDoc(["x^^2", "x"]);
    const e = new Explorer(doc);
    expect(e.focusedElementId).toBe("f2");
    const { speech } = record(e);
    e.command({ type: "describe" });
    expect(speech.at(-1)?.text).toContain("f1 has no sound: its equation cannot be read.");
    expect(new Explorer(curveDoc("x^^2")).currentMode).toBe("free");
  });
});

describe("moving between parts in free mode", () => {
  it("visits every part of a circuit once per round", () => {
    const doc = assertTactileDoc(fixtures.parallelResistors);
    const e = new Explorer(doc, { mode: "free" });
    const seen: (string | null)[] = [];
    e.on("cursor", (c) => seen.push(c.elementId));
    for (let i = 0; i < doc.elements.length; i++) e.command({ type: "nextElement" });
    expect(new Set(seen).size).toBe(doc.elements.length);
    seen.length = 0;
    for (let i = 0; i < doc.elements.length; i++) e.command({ type: "prevElement" });
    expect(new Set(seen).size).toBe(doc.elements.length);
  });

  it("stops at the middle of a part, not at its end", () => {
    const doc = curveDoc("x", { elements: [{ id: "s", type: "segment", from: [0, 0], to: [4, 2] }] });
    const e = new Explorer(doc);
    e.command({ type: "nextElement" });
    expect(e.position).toEqual([2, 1]);
  });

  it("calls a dot a junction in a circuit and a node in other diagrams", () => {
    const dots = [
      { id: "a", type: "node" as const, at: [0, 0] as [number, number], label: "A" },
      { id: "b", type: "node" as const, at: [4, 0] as [number, number], label: "B" },
    ];
    const say = (component?: "resistor") => {
      const doc = curveDoc("x", { elements: [...dots, { id: "e", type: "edge", from: "a", to: "b", ...(component ? { component } : {}) }] });
      const e = new Explorer(doc, { mode: "free" });
      const { speech } = record(e);
      e.command({ type: "moveTo", x: 0, y: 0 });
      e.command({ type: "whereAmI" });
      return speech.at(-1)!.text;
    };
    expect(say("resistor")).toContain("A, a junction");
    expect(say()).toContain("A, a node");
  });
});
