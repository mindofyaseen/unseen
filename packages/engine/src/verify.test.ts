import { describe, expect, it } from "vitest";
import { assertTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { fixtures, parabola } from "@unseen/tactile-schema/fixtures";
import { processTactileDoc } from "./process";
import { verifyTactileDoc } from "./verify";

const verify = (d: TactileDocInput) => verifyTactileDoc(assertTactileDoc(d));
const ids = (d: TactileDocInput) => verify(d).checks.map((c) => `${c.id}:${c.status}`);

describe("verifyTactileDoc", () => {
  it("gives every fixture high confidence", () => {
    for (const f of Object.values(fixtures)) {
      const r = verify(f);
      expect(r.confidence, JSON.stringify(r.checks)).toBe("high");
      expect(r.summary.fail).toBe(0);
    }
  });

  it("catches a model that put the vertex in the wrong place and corrects it", () => {
    const bad = structuredClone(parabola);
    bad.landmarks = [{ id: "v", kind: "vertex", at: [3, -2], on: ["f1"] }];
    const r = verify(bad);
    expect(r.confidence).toBe("medium");
    expect(ids(bad)).toContain("landmark.mismatch:warn");
    expect(processTactileDoc(assertTactileDoc(bad)).doc.landmarks.find((l) => l.kind === "vertex")!.at).toEqual([2, -1]);
  });

  it("accepts min or max where the math calls it a vertex", () => {
    const d = structuredClone(parabola);
    d.landmarks = [{ id: "m", kind: "min", at: [2, -1], on: ["f1"] }];
    expect(ids(d)).toContain("landmark.match:pass");
  });

  it("judges a claimed point on each axis by itself when the units differ", () => {
    const decay = (at: [number, number]): TactileDocInput => ({
      ...structuredClone(parabola),
      params: [],
      space: { dimensions: 2, x: { min: 0, max: 25 }, y: { min: 0, max: 900 } },
      elements: [
        { id: "a", type: "function", expr: "800*0.5^(x/5)" },
        { id: "b", type: "function", expr: "200 + 40*x" },
      ],
      landmarks: [{ id: "x1", kind: "intersection", at, on: ["a", "b"] }],
    });
    expect(ids(decay([5.03, 400]))).toContain("landmark.match:pass");
    expect(ids(decay([8, 400]))).toContain("landmark.mismatch:warn");
  });

  it("fails equations with unknown names or bad syntax", () => {
    const d1 = structuredClone(parabola);
    d1.elements = [{ id: "f1", type: "function", expr: "k*x^2" }];
    expect(ids(d1)).toContain("function.variables:fail");
    const d2 = structuredClone(parabola);
    d2.elements = [{ id: "f1", type: "function", expr: "x^^2" }];
    expect(verify(d2).confidence).toBe("low");
  });

  it("fails a curve that never enters the axes", () => {
    const d = structuredClone(parabola);
    d.params = [];
    d.landmarks = [];
    d.elements = [{ id: "f1", type: "function", expr: "x^2 + 100" }];
    expect(ids(d)).toContain("function.visible:fail");
  });

  it("flags points outside the axes", () => {
    const d = structuredClone(parabola);
    d.elements.push({ id: "p", type: "point", at: [50, 50] });
    expect(ids(d)).toContain("geometry.bounds:fail"); // 1 of 2 points outside
    for (let i = 0; i < 8; i++) d.elements.push({ id: `q${i}`, type: "point", at: [i - 1, 0] });
    expect(ids(d)).toContain("geometry.bounds:warn"); // 1 of 10 outside
  });

  it("allows labels such as titles in the margins", () => {
    const d = structuredClone(parabola);
    d.elements.push({ id: "title", type: "label", at: [2, 8.5], text: "y = x^2 - 4x + 3" });
    expect(ids(d)).not.toContain("geometry.bounds:warn");
  });

  it("checks circuits: split pieces, open loops, missing sources and values", () => {
    const open: TactileDocInput = structuredClone(fixtures.parallelResistors);
    open.elements = open.elements.filter((e) => !["w1", "w4", "bat"].includes(e.id));
    open.elements.push({ id: "r3", type: "edge", from: "nA", to: "nB", component: "resistor" });
    const checks = ids(open);
    expect(checks).toContain("circuit.connected:warn");
    expect(checks).toContain("circuit.source:warn");
    expect(checks).toContain("circuit.values:warn");
  });
});
