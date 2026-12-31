import { describe, expect, it } from "vitest";
import { simulate } from "../simulator";
import { MISSIONS } from "./missions";
import { FACTS_MAX_CHARS, coachFacts, partIds } from "./facts";

const plan = MISSIONS[0]!.plan;

describe("coachFacts", () => {
  it("says every part and link", () => {
    const text = coachFacts(plan);
    expect(text).toContain("Part shelf: Recorded lessons.");
    expect(text).toContain("Nearby copies sends to Recorded lessons.");
    expect(text.split("\n")).toHaveLength(plan.nodes.length + plan.edges.length);
  });
  it("adds the numbers and a bottleneck when metrics are given", () => {
    const m = simulate(plan, { rps: 50000, regions: [{ name: "main", share: 1, distanceClass: "same" }] });
    const text = coachFacts(plan, m);
    expect(text).toMatch(/Cost: /);
    if (m.bottlenecks.length) expect(text).toMatch(/Bottleneck at /);
  });
  it("clips long plans at a line break", () => {
    const big = { nodes: Array.from({ length: 60 }, (_, i) => ({ id: `w${i}`, service: "lambda" })), edges: [] };
    const text = coachFacts(big);
    expect(text.length).toBeLessThanOrEqual(FACTS_MAX_CHARS);
    expect(text.endsWith(".")).toBe(true);
    expect(partIds(plan)[0]).toBe("visitor");
  });
});
