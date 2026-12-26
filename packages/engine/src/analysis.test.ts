import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { curveStrokes, deriveFunctionLandmarks, findExtrema, findIntersections, findRoots, keyPoints, speakNumber, speakPoint } from "./analysis";
import { curveDoc, slider } from "./testdocs";

describe("findRoots", () => {
  it("finds crossing roots", () => {
    const roots = findRoots((x) => x * x - 4 * x + 3, -2, 6, { yScale: 10 });
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(1, 8);
    expect(roots[1]).toBeCloseTo(3, 8);
  });

  it("finds a touching root", () => {
    const roots = findRoots((x) => (x - 1.3) ** 2, -2, 4);
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeCloseTo(1.3, 5);
  });

  it("ignores poles of tan", () => {
    const roots = findRoots(Math.tan, 0.1, 3, { yScale: 4 });
    expect(roots).toHaveLength(0);
  });

  it("returns nothing when there is no root", () => {
    expect(findRoots((x) => x * x + 1, -5, 5)).toEqual([]);
  });

  it("reports where a flat stretch on the axis begins and ends, not every sample of it", () => {
    const flat = findRoots((x) => Math.max(0, x - 1 / 3), -10, 10);
    expect(flat).toHaveLength(2);
    expect(flat[0]).toBe(-10);
    expect(flat[1]).toBeCloseTo(1 / 3, 6);
    expect(findRoots(() => 0, -2, 3)).toEqual([-2, 3]);
  });

  it("counts a very flat touch as one root", () => {
    // Sine and its cubic Taylor polynomial differ by about x^5 / 120: almost nothing around 0.
    const roots = findRoots((x) => Math.sin(x) - x + x ** 3 / 6, -3, 3.1, { yScale: 5 });
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeCloseTo(0, 6);
  });

  it("works at any scale of y", () => {
    for (const size of [1e-12, 1, 1e9]) {
      const roots = findRoots((x) => size * (x - 1.25), -5, 5, { yScale: size * 10 });
      expect(roots, String(size)).toHaveLength(1);
      expect(roots[0]).toBeCloseTo(1.25, 9);
    }
  });
});

describe("findExtrema and intersections", () => {
  it("finds the vertex of a parabola", () => {
    const ex = findExtrema((x) => x * x - 4 * x + 3, -2, 6);
    expect(ex).toHaveLength(1);
    expect(ex[0]!.kind).toBe("min");
    expect(ex[0]!.at[0]).toBeCloseTo(2, 6);
    expect(ex[0]!.at[1]).toBeCloseTo(-1, 8);
  });

  it("finds no turning point on stairs, on a constant or in rounding noise", () => {
    expect(findExtrema(Math.floor, -3.5, 3.5)).toEqual([]);
    expect(findExtrema(() => 2, -3, 3)).toEqual([]);
    expect(findExtrema((x) => Math.sin(x) ** 2 + Math.cos(x) ** 2, -5, 5)).toEqual([]);
  });

  it("puts a flat top at its middle", () => {
    const tops = findExtrema((x) => Math.min(1, 3 * Math.sin(x)), 0, Math.PI);
    expect(tops).toHaveLength(1);
    expect(tops[0]!.kind).toBe("max");
    expect(tops[0]!.at[0]).toBeCloseTo(Math.PI / 2, 2);
    expect(tops[0]!.at[1]).toBe(1);
  });

  it("does not take a pole for a turning point", () => {
    const found = findExtrema((x) => x * x + 1 / (x - 3.0003), -4, 6, { yScale: 40 });
    expect(found.every((e) => Math.abs(e.at[1]) < 100)).toBe(true);
    expect(findExtrema(Math.tan, -4, 4, { yScale: 20 })).toEqual([]);
  });

  it("gives the two ends when both curves are the same", () => {
    expect(findIntersections(Math.sin, Math.sin, 0, 2)).toEqual([
      [0, 0],
      [2, Math.sin(2)],
    ]);
  });

  it("finds where sine meets cosine", () => {
    const pts = findIntersections(Math.sin, Math.cos, 0, 2 * Math.PI, { yScale: 3 });
    expect(pts).toHaveLength(2);
    expect(pts[0]![0]).toBeCloseTo(Math.PI / 4, 8);
    expect(pts[1]![0]).toBeCloseTo((5 * Math.PI) / 4, 8);
  });
});

describe("deriveFunctionLandmarks", () => {
  it("recomputes every parabola landmark from the math", () => {
    const lms = deriveFunctionLandmarks(assertTactileDoc(fixtures.parabola));
    const byKind = (k: string) => lms.filter((l) => l.kind === k);
    expect(byKind("vertex")).toHaveLength(1);
    expect(byKind("vertex")[0]!.at).toEqual([2, -1]);
    expect(byKind("root").map((l) => l.at[0])).toEqual([1, 3]);
    expect(byKind("intercept")[0]!.at).toEqual([0, 3]);
    expect(byKind("vertex")[0]!.say).toBe("Vertex at 2, minus 1");
  });

  it("follows param changes", () => {
    const doc = assertTactileDoc(fixtures.parabola);
    const lms = deriveFunctionLandmarks(doc, { c: 4 }); // (x - 2)^2: one touching root at 2
    expect(lms.filter((l) => l.kind === "root")).toHaveLength(1);
    expect(lms.find((l) => l.kind === "vertex")!.at).toEqual([2, 0]);
  });

  it("finds sine and cosine intersections and extrema", () => {
    const lms = deriveFunctionLandmarks(assertTactileDoc(fixtures.sineCosine));
    const xs = lms.filter((l) => l.kind === "intersection").map((l) => l.at[0]);
    expect(xs).toHaveLength(2);
    expect(xs[0]).toBeCloseTo(Math.PI / 4, 5);
  });
});

describe("deriveFunctionLandmarks on hard curves", () => {
  const says = (doc: Parameters<typeof deriveFunctionLandmarks>[0]) => deriveFunctionLandmarks(doc).map((l) => l.say);

  it("says where a curve lies on the axis and where it leaves it", () => {
    expect(says(curveDoc("max(0, x)"))).toEqual(["Lies on the x axis from x equals minus 10 to 0", "Leaves the x axis at x equals 0", "Crosses the y axis at 0"]);
    expect(says(curveDoc("0"))).toEqual(["Lies on the x axis from x equals minus 10 to 10", "Crosses the y axis at 0"]);
  });

  it("says once that two curves are the same", () => {
    const doc = curveDoc(["x + 20", "20 + x"], { y: [-10, 30] });
    expect(says(doc).filter((s) => /same/.test(s!))).toEqual(["f1 and f2 are the same from x equals minus 10 to 10"]);
  });

  it("names the first and the last of very many points, with their number", () => {
    const lms = deriveFunctionLandmarks(curveDoc("sin(50*x)", { y: [-2, 2] }));
    expect(lms.length).toBeLessThan(10);
    expect(lms.filter((l) => l.kind === "root").map((l) => l.say)).toEqual(["First of 319 roots, at x equals minus 9.99", "Last of 319 roots, at x equals 9.99"]);
  });

  it("stays inside the limits of the schema for many curves with long names", () => {
    const name = "the height of the ball above the ground in metres after it was thrown ".repeat(2).trim();
    const elements = Array.from({ length: 12 }, (_, i) => ({ id: `${"f".repeat(60)}${i}`, type: "function" as const, expr: `sin(3*x + ${i})`, label: name }));
    const lms = deriveFunctionLandmarks({ ...curveDoc("x"), elements });
    expect(lms.length).toBeLessThanOrEqual(200);
    expect(new Set(lms.map((l) => l.id)).size).toBe(lms.length);
    for (const l of lms) {
      expect(l.id.length, l.id).toBeLessThanOrEqual(64);
      expect(l.say!.length, l.say).toBeLessThanOrEqual(200);
    }
  });

  it("skips a curve it cannot read and still answers for the others", () => {
    const lms = deriveFunctionLandmarks({ ...curveDoc("x"), elements: [{ id: "bad", type: "function", expr: "x^^2" }, { id: "good", type: "function", expr: "x - 2" }] });
    expect(lms.map((l) => l.on![0])).toEqual(["good", "good"]);
  });
});

describe("keyPoints", () => {
  const ohm = (over = {}) =>
    curveDoc("x / r", {
      x: [0, 10],
      y: [0, 2],
      params: [slider("r", 10, 5, 50), slider("spare", 1)],
      landmarks: [{ id: "v6", kind: "custom", at: [6, 0.6], on: ["f1"], say: "At 6 volts, 0.6 amps flow through 10 ohms." }],
      ...over,
    });

  it("keeps the author's point and words on a curve, next to the computed ones", () => {
    expect(keyPoints(ohm()).map((l) => l.say)).toEqual(["Root at x equals 0", "Crosses the y axis at 0", "At 6 volts, 0.6 amps flow through 10 ohms."]);
  });

  it("moves the author's point with the curve and words it again when a slider changed the curve", () => {
    const moved = keyPoints(ohm(), { r: 20 }).find((l) => l.id === "v6")!;
    expect(moved.at).toEqual([6, 0.3]);
    expect(moved.say).toBe("At x 6, y 0.3");
    // Another slider leaves this curve, and so its words, alone.
    expect(keyPoints(ohm(), { spare: 3 }).find((l) => l.id === "v6")!.say).toContain("0.6 amps");
  });

  it("leaves the author's point out while the curve is not there", () => {
    expect(keyPoints(ohm(), { r: 5 }).find((l) => l.id === "v6")!.at).toEqual([6, 1.2]);
    const doc = curveDoc("sqrt(a - x)", { params: [slider("a", 8)], landmarks: [{ id: "p", kind: "custom", at: [4, 2], on: ["f1"], say: "The post." }] });
    expect(keyPoints(doc).some((l) => l.id === "p")).toBe(true);
    expect(keyPoints(doc, { a: 1 }).some((l) => l.id === "p")).toBe(false);
  });

  it("uses the author's words for a point the math finds too, and the math once a slider moved it", () => {
    const doc = curveDoc("x - a", { params: [slider("a", 2)], landmarks: [{ id: "land", kind: "root", at: [2, 0], on: ["f1"], say: "The ball lands here." }] });
    expect(keyPoints(doc).map((l) => l.say)).toEqual(["Crosses the y axis at minus 2", "The ball lands here."]);
    expect(keyPoints(doc, { a: 3 }).map((l) => l.say)).toEqual(["Crosses the y axis at minus 3", "Root at x equals 3"]);
  });

  it("drops a claimed root that the curve does not have", () => {
    const doc = curveDoc("x^2 + 1", { landmarks: [{ id: "r", kind: "root", at: [1, 0], on: ["f1"], say: "Root at 1." }] });
    expect(keyPoints(doc).map((l) => l.kind)).toEqual(["vertex", "intercept"]);
  });

  it("leaves points alone that belong to no curve or to a curve it cannot read", () => {
    const doc = curveDoc(["x", "x^^2"], {
      landmarks: [
        { id: "centre", kind: "custom", at: [1, 5], say: "The centre." },
        { id: "claim", kind: "max", at: [2, 7], on: ["f2"], say: "The top." },
      ],
    });
    expect(keyPoints(doc).map((l) => l.id)).toEqual(expect.arrayContaining(["centre", "claim"]));
  });

  it("lists them left to right, then bottom to top", () => {
    const at = keyPoints(curveDoc(["x^2 - 4", "4 - x^2"])).map((l) => l.at);
    expect(at).toEqual([...at].sort((p, q) => p[0] - q[0] || p[1] - q[1]));
  });
});

describe("curveStrokes", () => {
  const view = { min: -5, max: 5 };
  const ends = (f: (x: number) => number, a = -4, b = 4, n = 600) =>
    curveStrokes(f, a, b, view, n).map((s) => [s[0]!, s[s.length - 1]!].map((p) => p.map((v) => Math.round(v * 1000) / 1000 || 0)));

  it("is one stroke for a curve that stays in view", () => {
    expect(ends((x) => x / 2)).toEqual([[[-4, -2], [4, 2]]]);
  });

  it("starts and ends exactly on the edge of the view", () => {
    expect(ends((x) => x * x - 1)).toEqual([[[-2.449, 5], [2.449, 5]]]);
  });

  it("does not join the two sides of a pole or a step", () => {
    expect(ends((x) => 1 / x)).toEqual([[[-4, -0.25], [-0.2, -5]], [[0.2, 5], [4, 0.25]]]);
    expect(ends((x) => 1 / (x - 0.0013))).toHaveLength(2);
    expect(ends(Math.sign)).toEqual([[[-4, -1], [0, -1]], [[0, 1], [4, 1]]]);
    expect(ends(Math.floor, 0, 3)).toEqual([[[0, 0], [1, 0]], [[1, 1], [2, 1]], [[2, 2], [3, 2]]]);
  });

  it("keeps a steep curve whole, also when it crosses the whole view between two samples", () => {
    expect(ends((x) => 5 * Math.tanh(300 * x))).toHaveLength(1);
    expect(ends((x) => 5000 * x)).toEqual([[[-0.001, -5], [0.001, 5]]]);
  });

  it("leaves a gap where the curve is undefined", () => {
    expect(ends(Math.sqrt)).toEqual([[[0, 0], [4, 2]]]);
    expect(ends((x) => (Math.abs(x) < 1 ? Number.NaN : x))).toHaveLength(2);
  });
});

describe("speech formatting", () => {
  it("speaks negatives and rounds", () => {
    expect(speakNumber(-1)).toBe("minus 1");
    expect(speakNumber(0.70710678)).toBe("0.71");
    expect(speakNumber(-1e-12)).toBe("0");
    expect(speakPoint([2, -1])).toBe("2, minus 1");
  });

  it("keeps two figures of small numbers instead of saying 0", () => {
    expect(speakNumber(0.004)).toBe("0.004");
    expect(speakNumber(-0.01234)).toBe("minus 0.012");
    expect(speakNumber(0.05)).toBe("0.05");
  });

  it("speaks numbers no voice can read as digits", () => {
    expect(speakNumber(Number.NaN)).toBe("undefined");
    expect(speakNumber(Number.NEGATIVE_INFINITY)).toBe("minus infinity");
    expect(speakNumber(-1.234e21)).toBe("minus 1.23 times 10 to the power of 21");
    expect(speakNumber(1_500_000)).toBe("1500000");
  });
});
