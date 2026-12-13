import { describe, expect, it } from "vitest";
import { stationPan } from "./WorldSound";

describe("stationPan", () => {
  it("spreads the stations from left to right without hard panning", () => {
    const pans = [0, 1, 2, 3, 4].map((i) => stationPan(i, 5));
    expect(pans[0]).toBe(-0.8);
    expect(pans[2]).toBe(0);
    expect(pans[4]).toBe(0.8);
    for (let i = 1; i < pans.length; i++) expect(pans[i]!).toBeGreaterThan(pans[i - 1]!);
  });

  it("centres a single station", () => {
    expect(stationPan(0, 1)).toBe(0);
  });
});
