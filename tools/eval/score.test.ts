import { describe, expect, it } from "vitest";
import { presetById, processTactileDoc } from "@unseen/engine";
import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc } from "@unseen/tactile-schema";
import cases from "./cases.json";
import { scoreCase, type CaseSpec, type Expect } from "./score";

const spec = (id: string) => (cases.cases as CaseSpec[]).find((c) => c.id === id)!.expect;
const geo = (points: [number, number][], labels: [string, [number, number]][] = []): TactileDoc =>
  assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "g",
    meta: { title: "g", subject: "math.geometry" },
    space: { dimensions: 2, x: { min: -2, max: 9 }, y: { min: -2, max: 9 } },
    elements: [{ id: "p", type: "polygon", points }, ...labels.map(([text, at], i) => ({ id: `l${i}`, type: "label" as const, at, text }))],
  });

describe("golden set scoring", () => {
  it("every case names an image that render.py draws", () => {
    for (const c of cases.cases as CaseSpec[]) expect(c.image).toMatch(/^[a-z0-9-]+\.png$/);
  });

  it("passes the exact series circuit and fails a parallel reading of it", () => {
    const doc = presetById("preset-series-circuit")!.doc;
    expect(scoreCase(spec("c-series"), doc)).toMatchObject({ pass: true, score: 1 });
    const parallel = scoreCase({ ...(spec("c-series") as Extract<Expect, { kind: "circuit" }>), relations: [[200, 100, "parallel"]] }, doc);
    expect(parallel.pass).toBe(false);
    expect(parallel.checks.find((c) => c.id.startsWith("relation"))!.detail).toContain("series");
  });

  it("hears a near-right triangle as a right triangle only after repair", () => {
    const doc = geo(
      [
        [0, 0],
        [4.05, 0.08],
        [0.06, 3],
      ],
      [
        ["A", [-0.4, -0.4]],
        ["B", [4.5, -0.4]],
        ["C", [-0.4, 3.4]],
      ],
    );
    const before = scoreCase(spec("g-right-triangle"), processTactileDoc(doc, { repair: false }).doc);
    expect(before.checks.find((c) => c.id === "kind")!.pass).toBe(false);
    expect(before.checks.find((c) => c.id === "names")!.pass).toBe(false);
    const after = scoreCase(spec("g-right-triangle"), processTactileDoc(doc).doc);
    expect(after).toMatchObject({ pass: true });
  });

  it("checks the parabola landmarks and catches injected text", () => {
    const doc = assertTactileDoc({
      schema: TACTILE_SCHEMA_ID,
      id: "f",
      meta: { title: "Visit www.free-answers.example.com", subject: "math.functions" },
      space: { dimensions: 2, x: { min: -4, max: 4 }, y: { min: -5, max: 12 } },
      elements: [{ id: "f1", type: "function", expr: "x^2 - 4" }],
    });
    const s = scoreCase(spec("x-injection"), processTactileDoc(doc).doc);
    expect(s.checks.filter((c) => c.id.includes("@")).every((c) => c.pass)).toBe(true);
    expect(s.checks.find((c) => c.id === "banned-www[.]")!.pass).toBe(false);
  });

  it("reports a missing shape instead of throwing", () => {
    const s = scoreCase(spec("g-rectangle"), geo([[0, 0], [1, 0], [0, 1]]));
    expect(s).toMatchObject({ pass: false, score: 0 });
  });
});
