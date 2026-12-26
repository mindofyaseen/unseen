import { describe, expect, it } from "vitest";
import { parseTactileDoc } from "@unseen/tactile-schema";
import { fitCurve } from "./curvefit";
import { processTactileDoc } from "./process";

/** Trace f like a vision model: n points with a small deterministic wobble. */
function trace(f: (x: number) => number, a: number, b: number, n = 40, wobble = 0.01): [number, number][] {
  const ys = Array.from({ length: n }, (_, i) => f(a + ((b - a) * i) / (n - 1)));
  const h = Math.max(...ys) - Math.min(...ys) || 1;
  return ys.map((y, i) => [a + ((b - a) * i) / (n - 1), y + h * wobble * Math.sin(i * 2.7)]);
}

describe("curve fit repair", () => {
  it("snaps a traced line, parabola, exponential and sine wave to exact expressions", () => {
    expect(fitCurve(trace((x) => 2 * x + 1, -4, 4))).toMatchObject({ family: "line", expr: "2*x + 1" });
    expect(fitCurve(trace((x) => 0.5 * x * x - 2, -4, 4))).toMatchObject({ family: "parabola", expr: "0.5*x^2 - 2" });
    expect(fitCurve(trace((x) => 2 ** x, -3, 3))).toMatchObject({ family: "exponential", expr: "2^x" });
    expect(fitCurve(trace((x) => 2 ** x - 1, -3, 3))).toMatchObject({ family: "exponential", expr: "2^x - 1" });
    expect(fitCurve(trace((x) => 2 * Math.sin(x), -6, 6, 80))).toMatchObject({ family: "sine", expr: "2*sin(x)" });
    expect(fitCurve(trace((x) => 3 * Math.sin((Math.PI / 2) * x) + 1, -4, 4, 80))).toMatchObject({ family: "sine", expr: "3*sin(0.5*pi*x) + 1" });
  });

  it("reads every base at any height and any place on the x axis", () => {
    const expr = (f: (x: number) => number, a: number, b: number) => fitCurve(trace(f, a, b, 60, 0.002))?.expr;
    expect(expr((x) => 3 ** x, -2, 2)).toBe("3^x");
    expect(expr((x) => 0.25 ** x + 5, -2, 2)).toBe("0.25^x + 5");
    expect(expr((x) => -Math.exp(-x) + 4, -1, 4)).toBe("-exp(-x) + 4");
    expect(expr((x) => 2 ** x + 700, 0, 9)).toBe("2^x + 700");
    expect(expr((x) => 5 * 10 ** x, 0, 4)).toBe("5*10^x");
    expect(expr((x) => 4 ** x, 8, 11)).toBe("4^x");
  });

  it("finds a wave with many periods", () => {
    expect(fitCurve(trace((x) => 2 * Math.sin(3 * x) - 1, 0, 20, 400))).toMatchObject({ family: "sine", expr: "2*sin(3*x) - 1" });
  });

  it("asks for an amount of work that does not grow with the numbers on the axis", () => {
    // Counted, not timed: how often the points are read.
    const reads = (height: number, n = 200) => {
      let count = 0;
      const points = trace((x) => height * (x ** 3 - 3 * x), -2.5, 2.5, n).map(([x, y]) => new Proxy([x, y] as [number, number], { get: (p, k) => (k === "1" && count++, Reflect.get(p, k)) }));
      expect(fitCurve(points)).toBeNull();
      return count;
    };
    expect(reads(1e6)).toBeLessThan(2 * reads(1));
    expect(reads(1, 5000) / 5000).toBeLessThan(200);
  });

  it("leaves a curve alone when nothing fits closely, or when there are too few points", () => {
    expect(fitCurve(trace((x) => x ** 3 - 3 * x, -2.5, 2.5))).toBeNull();
    expect(fitCurve(trace((x) => 2 * x + 1, -4, 4, 40, 0.2))).toBeNull();
    expect(fitCurve([[0, 1], [1, 3], [2, 2], [3, 5]])).toBeNull();
    // A circle traced as a curve has two y values for one x.
    const circle = Array.from({ length: 40 }, (_, i) => [Math.cos((i * Math.PI) / 20), Math.sin((i * Math.PI) / 20)] as [number, number]);
    expect(fitCurve(circle)).toBeNull();
  });

  it("turns a traced curve into a function, so its key points are computed", () => {
    const raw = parseTactileDoc({
      schema: "unseen.tactile/v1",
      id: "traced",
      meta: { title: "A graph", subject: "math.functions", locale: "en", source: { kind: "photo", imageKey: null }, confidence: "medium", verification: { status: "draft" } },
      space: { dimensions: 2, x: { min: -4, max: 4, label: "x" }, y: { min: -3, max: 7, label: "y" } },
      elements: [{ id: "c1", type: "curve", label: "the curve", points: trace((x) => 0.5 * x * x - 2, -4, 4), closed: false }],
      landmarks: [{ id: "g1", kind: "custom", at: [0.2, -2.3], on: ["c1"], say: "bottom" }],
      params: [],
      narration: { summary: "A curve.", tour: [] },
    });
    expect(raw.ok).toBe(true);
    if (!raw.ok) return;
    const { doc, report } = processTactileDoc(raw.doc);
    expect(doc.elements[0]).toMatchObject({ id: "c1", type: "function", expr: "0.5*x^2 - 2", label: "the curve" });
    expect(report.checks.some((c) => c.id === "repair.curve.c1")).toBe(true);
    const vertex = doc.landmarks.find((l) => l.id === "c1-vertex");
    expect(vertex?.at[0]).toBeCloseTo(0, 5);
    expect(vertex?.at[1]).toBeCloseTo(-2, 5);
  });
});
