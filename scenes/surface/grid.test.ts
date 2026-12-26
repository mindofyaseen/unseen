import { buildSurface, type Surface } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import {
  contours,
  drawnAt,
  project,
  sliceDoc,
  surfaceDrawing,
  worldAt,
} from "./grid";

const make = (expr: string, n = 9): Surface => {
  const r = buildSurface({ expr, n });
  if (!r.ok) throw new Error(r.error);
  return r.surface;
};

describe("surface grid rules", () => {
  it("puts the lowest sample at height 0 and the highest at the top", () => {
    const s = make("x^2 + y^2");
    expect(worldAt(s, s.lowest.i, s.lowest.j)![1]).toBeCloseTo(0);
    expect(worldAt(s, s.highest.i, s.highest.j)![1]).toBeCloseTo(1.6);
  });
  it("never bridges an undefined sample with a contour", () => {
    const s = make("sqrt(1 - x^2 - y^2)");
    expect(s.z.flat().filter((v) => v == null).length).toBeGreaterThan(0);
    for (const v of contours(s)) expect(Number.isFinite(v)).toBe(true);
  });
  it("makes a row slice that reads like a curve and splits at gaps", () => {
    const s = make("x + y");
    const doc = sliceDoc(s, { kind: "row", index: 4 });
    expect(doc.elements).toHaveLength(1);
    expect(doc.elements[0]!.type).toBe("curve");
    const gappy = make("sqrt(1 - x^2 - y^2)");
    const mid = (gappy.n - 1) / 2;
    const d = sliceDoc(gappy, { kind: "row", index: 0 });
    expect(
      d.elements.every((e) => e.type === "curve" || e.type === "label"),
    ).toBe(true);
    expect(
      sliceDoc(gappy, { kind: "row", index: mid }).elements.length,
    ).toBeGreaterThan(0);
  });
});

describe("the fixed view", () => {
  it("draws the front lower than the back and height upward", () => {
    const front = project([0, 0, 2]);
    const back = project([0, 0, -2]);
    const top = project([0, 1.6, 0]);
    expect(front[1]).toBeGreaterThan(back[1]);
    expect(front[2]).toBeGreaterThan(back[2]);
    expect(top[1]).toBeLessThan(project([0, 0, 0])[1]);
  });
  it("draws every defined cell, far ones first, and splits lines at gaps", () => {
    const s = make("x^2 + y^2");
    const d = surfaceDrawing(s);
    expect(d.cells).toHaveLength((s.n - 1) ** 2);
    expect(d.rows).toHaveLength(s.n);
    const gappy = make("sqrt(1 - x^2 - y^2)");
    const g = surfaceDrawing(gappy);
    expect(g.cells.length).toBeLessThan((gappy.n - 1) ** 2);
    expect(
      g.rows.some((r) => (r.match(/M/g) ?? []).length > 1) ||
        g.rows.some((r) => r === ""),
    ).toBe(true);
    expect(drawnAt(gappy, 0, 0)).toBeNull();
  });
});
