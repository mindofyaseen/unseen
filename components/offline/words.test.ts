import { describe, expect, it } from "vitest";
import { counted, savedOn, spokenSize } from "./words";

describe("counts, sizes and days as a narrator says them", () => {
  it("says one of a thing and many", () => {
    expect([0, 1, 2].map((n) => counted(n, "step"))).toEqual([
      "0 steps",
      "1 step",
      "2 steps",
    ]);
  });

  it("says a size in one unit", () => {
    expect(spokenSize(1_234_567)).toBe("1.2 megabytes");
    expect(spokenSize(999_900)).toBe("1.0 megabytes");
    expect(spokenSize(340_200)).toBe("340 kilobytes");
    expect(spokenSize(1000)).toBe("1 kilobyte");
    expect(spokenSize(0)).toBe("1 kilobyte");
  });

  it("says the learner's own day, with the time when two copies need telling apart", () => {
    const iso = new Date(2026, 11, 22, 9, 5).toISOString();
    expect(savedOn(iso)).toBe("22 December 2026");
    expect(savedOn(iso, true)).toBe("22 December 2026 at 09:05");
  });
});
