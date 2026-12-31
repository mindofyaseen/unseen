import { describe, expect, it } from "vitest";
import { LONG_DASH } from "../catalog";
import { RUBRIC, RUBRIC_CONCEPTS, markByWords, rubricFor } from "./rubric";
import { HINT_RUNGS, hintFor } from "./hints";
import { MISSIONS } from "./missions";

describe("rubric", () => {
  it("covers twelve concepts with three or four points each", () => {
    expect(RUBRIC_CONCEPTS).toHaveLength(12);
    for (const c of RUBRIC_CONCEPTS) {
      const pts = RUBRIC[c].points;
      expect(pts.length).toBeGreaterThanOrEqual(3);
      expect(pts.length).toBeLessThanOrEqual(4);
      for (const p of pts) expect(p.text).not.toMatch(LONG_DASH);
    }
  });
  it("maps catalog concepts", () => {
    expect(rubricFor("compute-worker")).toBe("function");
    expect(rubricFor("archive")).toBe("backup");
    expect(rubricFor("cache")).toBe("cache");
    expect(rubricFor("dns")).toBeNull();
  });
  it("marks points by words", () => {
    expect(markByWords("cache", "It remembers the same question so the answer comes back fast.")).toEqual(["cache-repeat", "cache-fast"]);
    expect(markByWords("queue", "A line where jobs wait, so a rush is not dropped.")).toEqual(["queue-line", "queue-rush"]);
    expect(markByWords("cdn", "I do not know.")).toEqual([]);
    expect(markByWords("cache", "steady")).toEqual([]);
  });
});

describe("hints", () => {
  it("climbs three rungs", () => {
    const h = MISSIONS[0]!.hints;
    expect(HINT_RUNGS).toEqual([1, 2, 3]);
    expect(HINT_RUNGS.map((r) => hintFor(h, r))).toEqual(h);
  });
});
