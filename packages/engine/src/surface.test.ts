import { describe, expect, it } from "vitest";
import { SURFACE_PRESETS, buildSurface, type Surface } from "./surface";

const make = (expr: string, n?: number): Surface => {
  const r = buildSurface({ expr, n });
  if (!r.ok) throw new Error(r.error);
  return r.surface;
};

describe("hearing a 3D surface", () => {
  it("finds the shape of every preset", () => {
    const shapes = Object.fromEntries(SURFACE_PRESETS.map((p) => [p.id, make(p.expr).shape()]));
    expect(shapes).toEqual({ bowl: "bowl", dome: "dome", saddle: "saddle", waves: "waves", plane: "plane", hills: "waves" });
    expect(make("3").shape()).toBe("flat");
    expect(make("x^2 + y").shape()).toBe("slope");
  });

  it("locates the extremes and speaks them", () => {
    const s = make("4 - x^2 - y^2");
    expect(s.n).toBe(21);
    expect([s.highest.x, s.highest.y, s.highest.z]).toEqual([0, 0, 4]);
    expect(s.zMin).toBe(-4);
    const text = s.describe();
    expect(text).toContain("a dome");
    expect(text).toContain("z equals 4 minus x squared minus y squared");
    expect(text).toContain("The highest point is at x 0, y 0");
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });

  it("plays height as pitch and x as stereo", () => {
    const s = make("x + y/2");
    const row = s.rowTones(10);
    expect(row).toHaveLength(21);
    for (let k = 1; k < row.length; k++) expect(row[k]!.hz).toBeGreaterThan(row[k - 1]!.hz);
    expect(row[0]!.pan).toBeLessThan(0);
    expect(row[20]!.pan).toBeGreaterThan(0);
    const col = s.columnTones(0);
    expect(col.every((t) => t.pan === col[0]!.pan)).toBe(true);
    expect(s.tone(20, 20).hz).toBeGreaterThan(s.tone(0, 0).hz);
  });

  it("says which way is uphill", () => {
    const s = make("x + y/2");
    expect(s.uphill(10, 10)).toMatch(/^Uphill is (to the right|up and to the right)/);
    expect(make("x^2 + y^2").uphill(10, 10)).toBe("It is nearly level here.");
    expect(make("-y").uphill(5, 5)).toBe("Uphill is down.");
    expect(s.describePoint(20, 0)).toMatch(/^x 2, y minus 2, height 1\./);
  });

  it("refuses what it cannot build and handles holes", () => {
    expect(buildSurface({ expr: "x + a" })).toMatchObject({ ok: false, error: expect.stringContaining("only x and y") });
    expect(buildSurface({ expr: "x +* y" }).ok).toBe(false);
    expect(buildSurface({ expr: "x", x: [1, 1] }).ok).toBe(false);
    expect(buildSurface({ expr: "sqrt(-1 - x^2)" }).ok).toBe(false);
    const hole = make("1 / (x^2 + y^2)");
    expect(hole.point(10, 10)).toBeNull();
    expect(hole.tone(10, 10).active).toBe(false);
    expect(hole.describePoint(10, 10)).toContain("not defined");
    expect(make("x", 8).n).toBe(9);
    expect(make("x", 1000).n).toBe(41);
    expect(make("x").nearest(0.05, -2)).toEqual({ i: 10, j: 0 });
  });
});
