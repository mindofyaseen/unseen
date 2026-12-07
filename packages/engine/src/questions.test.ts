import { describe, expect, it } from "vitest";
import { assertTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { fixtures, parabola, sineCosine } from "@unseen/tactile-schema/fixtures";
import { circuitComponents, relationOf, reviewQuestions, scoreReview, shortedComponents } from "./questions";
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

  it("rejects an answer that names both choices", () => {
    const qs = reviewQuestions(assertTactileDoc(fixtures.parallelResistors));
    const rel = qs.find((q) => q.id.startsWith("rel-"))!;
    expect(scoreReview(qs, [{ id: rel.id, answer: "series or parallel" }]).agreement).toBe(0);
  });
});
