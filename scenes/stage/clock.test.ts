import { describe, expect, it } from "vitest";
import { stepBetween } from "./clock";

describe("the time between two frames", () => {
  it("is the real time, in seconds", () => {
    expect(stepBetween(1000, 1016.7)).toBeCloseTo(0.0167, 6);
  });

  it("never lets anything jump after a stall", () => {
    expect(stepBetween(1000, 9000)).toBe(0.1);
  });

  it("never runs backwards, whatever the browser says", () => {
    // After a lost graphics context the next frame can carry a time from before the stage was built again.
    expect(stepBetween(2500, 1000)).toBe(0);
    // An ease with a step like that would run away from its goal instead of reaching it.
    let ink = 0;
    for (const now of [1000, 1017, 1034])
      ink += (1 - ink) * (1 - Math.exp(-stepBetween(2500, now) * 6));
    expect(ink).toBeGreaterThanOrEqual(0);
  });
});
