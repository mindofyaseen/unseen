import { describe, expect, it } from "vitest";
import { cacheComparison, drillBriefing, drillParts, runDrillFix } from "./cloud";

describe("demo cloud stops", () => {
  it("hears the wait shrink once a cache sits beside the worker", () => {
    const c = cacheComparison();
    expect(c.summary.length).toBeGreaterThan(0);
    expect(c.summary.join(" ")).toMatch(/echo comes sooner/);
    expect(c.score.events.length).toBeGreaterThan(0);
  });

  it("briefs the first crisis and the demo fix solves it", () => {
    expect(drillBriefing().length).toBeGreaterThan(0);
    expect(drillParts().length).toBeGreaterThan(1);
    const r = runDrillFix();
    expect(r.solved).toBe(true);
    expect(r.why).toMatch(/^Calm again\./);
    expect(r.debrief.length).toBeGreaterThan(0);
  });
});
