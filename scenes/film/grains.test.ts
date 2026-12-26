import { describe, expect, it } from "vitest";
import { evenly, grainOffset, rng } from "./grains";

describe("the line's grains", () => {
  it("lie on the line, with a few fallen just below it and none above", () => {
    const r = rng(42);
    const offsets = Array.from({ length: 4000 }, () => grainOffset(r));
    const on = offsets.filter(([x, , z]) => Math.hypot(x, z) < 0.15);
    expect(on.length / offsets.length).toBeGreaterThan(0.8);
    const above = offsets.filter(([, , z]) => z < -0.15);
    const below = offsets.filter(([, , z]) => z > 0.15);
    expect(above).toHaveLength(0);
    expect(below.length).toBeGreaterThan(300);
  });

  it("are the same on every visit", () => {
    expect(grainOffset(rng(42))).toEqual(grainOffset(rng(42)));
  });

  it("are spaced evenly along a path, however uneven its own pace", () => {
    // A path that rushes at its end.
    const along = evenly((t) => [t ** 3 * 10, 0]);
    const at = [0, 0.25, 0.5, 0.75, 1].map((share) => along(share) ** 3 * 10);
    at.forEach((x, i) => expect(x).toBeCloseTo(i * 2.5, 1));
  });
});
