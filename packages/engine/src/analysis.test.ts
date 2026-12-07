import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { deriveFunctionLandmarks, findExtrema, findIntersections, findRoots, speakNumber, speakPoint } from "./analysis";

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
});

describe("findExtrema and intersections", () => {
  it("finds the vertex of a parabola", () => {
    const ex = findExtrema((x) => x * x - 4 * x + 3, -2, 6);
    expect(ex).toHaveLength(1);
    expect(ex[0]!.kind).toBe("min");
    expect(ex[0]!.at[0]).toBeCloseTo(2, 6);
    expect(ex[0]!.at[1]).toBeCloseTo(-1, 8);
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

describe("speech formatting", () => {
  it("speaks negatives and rounds", () => {
    expect(speakNumber(-1)).toBe("minus 1");
    expect(speakNumber(0.70710678)).toBe("0.71");
    expect(speakNumber(-0.0001)).toBe("0");
    expect(speakPoint([2, -1])).toBe("2, minus 1");
  });
});
