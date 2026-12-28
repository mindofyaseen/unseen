import { describe, expect, it } from "vitest";
import { FEATURE_COSTS, OUTPUT_COSTS, studyMetrics } from "./costs";

describe("impact and cost transparency (4.4)", () => {
  it("gives every number a source", () => {
    for (const l of [...FEATURE_COSTS, ...OUTPUT_COSTS]) expect(l.source.length, l.what).toBeGreaterThan(5);
  });
  it("never invents study numbers", () => {
    expect(studyMetrics().every((m) => m.value === "pending")).toBe(true);
    expect(studyMetrics({ sessions: 3 })[0]!.value).toBe(3);
  });
});
