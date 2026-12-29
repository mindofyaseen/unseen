import { describe, expect, it } from "vitest";
import { assertTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { parabola, parallelResistors } from "@unseen/tactile-schema/fixtures";
import { categoryConfidence, contentCategories, GEOMETRY_PHOTO_REASON } from "./categories";

const base = (subject: string, elements: unknown[]): TactileDoc =>
  assertTactileDoc({
    schema: "unseen.tactile/v1",
    id: "t",
    meta: { title: "t", subject, source: { kind: "photo" } },
    space: { dimensions: 2, x: { min: 0, max: 10 }, y: { min: 0, max: 10 } },
    elements,
  });

const triangle = base("math.geometry", [{ id: "abc", type: "polygon", points: [[0, 0], [4, 0], [0, 3]] }]);
const graph = assertTactileDoc(parabola);
const circuit = assertTactileDoc(parallelResistors);

describe("the kinds of content", () => {
  it("finds a shape, a graph and a circuit", () => {
    expect(contentCategories(triangle)).toEqual(["geometry"]);
    expect(contentCategories(graph)).toEqual(["function"]);
    expect(contentCategories(circuit)).toEqual(["circuit"]);
  });

  it("does not call shapes beside a function geometry", () => {
    const doc = base("math.functions", [
      { id: "f", type: "function", expr: "x^2" },
      { id: "s", type: "segment", from: [0, 0], to: [1, 1] },
    ]);
    expect(contentCategories(doc)).toEqual(["function"]);
  });

  it("calls a closed curve a shape and an open one a graph", () => {
    expect(contentCategories(base("math", [{ id: "c", type: "curve", points: [[0, 0], [1, 1], [2, 0]], closed: true }]))).toEqual(["geometry"]);
    expect(contentCategories(base("math", [{ id: "c", type: "curve", points: [[0, 0], [1, 1]] }]))).toEqual(["function"]);
  });

  it("calls bars of a chart a chart, and a tree other", () => {
    expect(contentCategories(base("math.statistics", [{ id: "b", type: "polygon", points: [[0, 0], [1, 0], [1, 5], [0, 5]] }]))).toEqual(["chart"]);
    const tree = base("cs.trees", [
      { id: "a", type: "node", at: [0, 0] },
      { id: "b", type: "node", at: [1, 1] },
      { id: "e", type: "edge", from: "a", to: "b" },
    ]);
    expect(contentCategories(tree)).toEqual(["other"]);
  });

  it("finds a circuit and a shape together", () => {
    const doc = base("physics.circuits", [
      { id: "a", type: "node", at: [0, 0] },
      { id: "b", type: "node", at: [1, 0] },
      { id: "r", type: "edge", from: "a", to: "b", component: "resistor", value: "10 ohm" },
      { id: "box", type: "polygon", points: [[0, 0], [1, 0], [1, 1]] },
    ]);
    expect(contentCategories(doc)).toEqual(["geometry", "circuit"]);
  });
});

describe("per kind confidence", () => {
  it("never calls a shape from a photo more than low, and caps a shape only diagram at medium", () => {
    const r = categoryConfidence(triangle, "high");
    expect(r.categories).toEqual([{ category: "geometry", level: "low", reason: GEOMETRY_PHOTO_REASON, suggest: "exact_input" }]);
    expect(r).toMatchObject({ overall: "medium", geometry: true });
    expect(categoryConfidence(triangle, "low").overall).toBe("low");
  });

  it("leaves graphs and circuits exactly as the check left them", () => {
    for (const doc of [graph, circuit]) {
      for (const level of ["high", "medium", "low"] as const) {
        const r = categoryConfidence(doc, level);
        expect(r.overall).toBe(level);
        expect(r.geometry).toBe(false);
        expect(r.categories[0]!.level).toBe(level);
        expect(r.categories[0]!.suggest).toBe(level === "high" ? undefined : "verify_by_teacher");
      }
    }
  });

  it("keeps the overall level of a mixed diagram, with geometry still low", () => {
    const doc = base("physics.circuits", [
      { id: "a", type: "node", at: [0, 0] },
      { id: "b", type: "node", at: [1, 0] },
      { id: "r", type: "edge", from: "a", to: "b", component: "resistor" },
      { id: "s", type: "segment", from: [0, 0], to: [1, 1] },
    ]);
    const r = categoryConfidence(doc, "high");
    expect(r.overall).toBe("high");
    expect(r.categories.map((c) => [c.category, c.level])).toEqual([
      ["geometry", "low"],
      ["circuit", "high"],
    ]);
  });

  it("writes entries the schema accepts", () => {
    const r = categoryConfidence(triangle, "high");
    expect(() => assertTactileDoc({ ...triangle, meta: { ...triangle.meta, categoryConfidence: r.categories } })).not.toThrow();
  });
});
