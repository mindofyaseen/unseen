import { describe, expect, it } from "vitest";
import { assertTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { fixtures, parabola, sineCosine } from "@unseen/tactile-schema/fixtures";
import { circuitComponents, relationOf, reviewQuestions, scoreReview, shortedComponents } from "./questions";
import { curveDoc } from "./testdocs";
import { verifyTactileDoc } from "./verify";

const seriesDoc: TactileDocInput = {
  ...fixtures.parallelResistors,
  landmarks: [],
  elements: [
    { id: "n1", type: "node", at: [1, 1] },
    { id: "n2", type: "node", at: [1, 4] },
    { id: "n3", type: "node", at: [8, 4] },
    { id: "n4", type: "node", at: [8, 1] },
    { id: "bat", type: "edge", from: "n1", to: "n2", component: "battery", value: "9 V" },
    { id: "r1", type: "edge", from: "n2", to: "n3", component: "resistor", value: "100 ohm" },
    { id: "r2", type: "edge", from: "n3", to: "n4", component: "resistor", value: "200 ohm" },
    { id: "w", type: "edge", from: "n4", to: "n1", component: "wire" },
  ],
};

describe("circuit topology", () => {
  it("sees the fixture resistors as parallel", () => {
    const doc = assertTactileDoc(fixtures.parallelResistors);
    const comps = circuitComponents(doc);
    const [r1, r2] = comps.filter((c) => c.component === "resistor");
    expect(relationOf(r1!, r2!, comps)).toBe("parallel");
    expect(shortedComponents(doc)).toHaveLength(0);
  });

  it("sees a single loop as series", () => {
    const doc = assertTactileDoc(seriesDoc);
    const comps = circuitComponents(doc);
    expect(relationOf(comps[1]!, comps[2]!, comps)).toBe("series");
  });

  /** A loop of a battery and resistors, with more edges between its corners. */
  const loop = (n: number, extra: TactileDocInput["elements"] = []) => {
    const at = (i: number): [number, number] => [i, i % 2];
    const elements: TactileDocInput["elements"] = Array.from({ length: n + 1 }, (_, i) => ({ id: `n${i}`, type: "node" as const, at: at(i) }));
    elements.push({ id: "bat", type: "edge", from: `n${n}`, to: "n0", component: "battery", value: "9 V" });
    for (let i = 0; i < n; i++) elements.push({ id: `r${i + 1}`, type: "edge", from: `n${i}`, to: `n${i + 1}`, component: "resistor", value: `${i + 1}00 ohm` });
    return circuitComponents(assertTactileDoc({ ...seriesDoc, elements: [...elements, ...extra] }));
  };
  const relation = (comps: ReturnType<typeof loop>, a: string, b: string) => relationOf(comps.find((c) => c.id === a)!, comps.find((c) => c.id === b)!, comps);

  it("sees every pair of one loop as series, not only neighbours", () => {
    const comps = loop(4);
    expect(relation(comps, "r1", "r3")).toBe("series");
    expect(relation(comps, "r4", "r1")).toBe("series");
    expect(relation(comps, "r2", "r3")).toBe("series");
  });

  it("ends a series where the current can split", () => {
    const comps = loop(4, [{ id: "side", type: "edge", from: "n1", to: "n3", component: "resistor", value: "5 ohm" }]);
    expect(relation(comps, "r2", "r3")).toBe("series");
    expect(relation(comps, "r1", "r2")).toBe("neither");
    expect(relation(comps, "r1", "r4")).toBe("series"); // around the other way, through the battery
    // A voltmeter draws no current, so it does not split anything.
    expect(relation(loop(3, [{ id: "v", type: "edge", from: "n0", to: "n1", component: "voltmeter" }]), "r1", "r2")).toBe("series");
  });

  it("fails a resistor shorted by a parallel wire", () => {
    const d = structuredClone(seriesDoc);
    d.elements.push({ id: "w2", type: "edge", from: "n2", to: "n3", component: "wire" });
    const doc = assertTactileDoc(d);
    expect(shortedComponents(doc).map((c) => c.id)).toEqual(["r1"]);
    expect(verifyTactileDoc(doc).checks.some((c) => c.id === "circuit.shorted" && c.status === "fail")).toBe(true);
  });
});

describe("review questions", () => {
  it("asks about counts and the parallel relation without leaking ids", () => {
    const qs = reviewQuestions(assertTactileDoc(fixtures.parallelResistors));
    const rel = qs.find((q) => q.id.startsWith("rel-"))!;
    expect(rel).toMatchObject({ kind: "choice", expected: "parallel" });
    expect(rel.text).toContain("100 ohm resistor");
    expect(qs.find((q) => q.id === "count-resistor")).toMatchObject({ expected: 2 });
  });

  it("spells the plural of every component", () => {
    const parts = ["battery", "switch", "resistor"].map((component, i) => ({ id: `e${i}`, type: "edge" as const, from: "n1", to: "n2", component: component as "battery" }));
    const doc = assertTactileDoc({ ...seriesDoc, elements: [...seriesDoc.elements.slice(0, 2), ...parts] });
    expect(reviewQuestions(doc).map((q) => q.text).filter((s) => s.startsWith("How many"))).toEqual(["How many batteries are drawn in the diagram?", "How many switches are drawn in the diagram?", "How many resistors are drawn in the diagram?"]);
  });

  it("does not ask to count what cannot be counted", () => {
    const ask = (...exprs: string[]) => reviewQuestions(curveDoc(exprs, { y: [-2, 2] })).map((q) => q.id);
    expect(ask("sin(50*x)")).not.toContain("roots");
    expect(ask("max(0, x)")).not.toContain("roots");
    expect(ask("sin(x)", "sin(x)")).not.toContain("intersections");
    expect(ask("sin(x)")).toContain("roots");
  });

  it("asks about roots and the turning point of a parabola", () => {
    const qs = reviewQuestions(assertTactileDoc(parabola));
    expect(qs.find((q) => q.id === "roots")).toMatchObject({ expected: 2 });
    expect(qs.find((q) => q.id === "turning-kind")).toMatchObject({ expected: "lowest" });
    expect(qs.find((q) => q.id === "turning-x")).toMatchObject({ expected: 2 });
  });

  it("asks about intersections when there are several curves", () => {
    expect(reviewQuestions(assertTactileDoc(sineCosine)).find((q) => q.id === "intersections")).toMatchObject({ expected: 2 });
  });

  it("scores answers deterministically and ignores unsure ones", () => {
    const qs = reviewQuestions(assertTactileDoc(parabola));
    const all = scoreReview(qs, [
      { id: "roots", answer: "2" },
      { id: "turning-kind", answer: "Lowest point" },
      { id: "turning-x", answer: "x = 2.1" },
    ]);
    expect(all).toMatchObject({ agreement: 1, answered: 3, mismatches: [] });
    const some = scoreReview(qs, [
      { id: "roots", answer: "1" },
      { id: "turning-kind", answer: "unsure" },
    ]);
    expect(some.agreement).toBe(0);
    expect(some.answered).toBe(1);
    expect(some.mismatches[0]).toMatchObject({ id: "roots", expected: "2", got: "1" });
    expect(scoreReview(qs, []).agreement).toBeNull();
  });

  it("reads a number however the reviewer writes it", () => {
    const q = [{ id: "n", kind: "number" as const, text: "", expected: -3, tolerance: 0 }, { id: "i", kind: "integer" as const, text: "", expected: 2 }];
    const ok = (id: string, answer: string) => scoreReview(q, [{ id, answer }]).agreement === 1;
    for (const a of ["-3", "\u22123", "minus 3", "x = -3", "negative three", "It is at minus three."]) expect(ok("n", a), a).toBe(true);
    for (const a of ["2", "two", "There are two resistors.", "2.0"]) expect(ok("i", a), a).toBe(true);
    for (const a of ["3", "none", "2.5", "two or three"]) expect(ok("i", a), a).toBe(false);
  });

  it("rejects an answer that names both choices", () => {
    const qs = reviewQuestions(assertTactileDoc(fixtures.parallelResistors));
    const rel = qs.find((q) => q.id.startsWith("rel-"))!;
    expect(scoreReview(qs, [{ id: rel.id, answer: "series or parallel" }]).agreement).toBe(0);
  });
});
