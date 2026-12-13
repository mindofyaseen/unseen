import { describe, expect, it } from "vitest";
import { cameraFor, OVERVIEW, STATIONS } from "./stations";

describe("world stations (ADR-043)", () => {
  it("has five stations with unique ids, spread along the table from left to right", () => {
    expect(STATIONS).toHaveLength(5);
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(5);
    const xs = STATIONS.map((s) => s.at[0]);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("looks at each station from above and in front", () => {
    STATIONS.forEach((s, i) => {
      const { position, target } = cameraFor(i);
      expect(target[0]).toBe(s.at[0]);
      expect(position[1]).toBeGreaterThan(target[1]);
      expect(position[2]).toBeGreaterThan(target[2]);
    });
  });

  it("shows the whole table with no station and clamps out of range indexes", () => {
    expect(cameraFor(null)).toBe(OVERVIEW);
    expect(cameraFor(99).target[0]).toBe(STATIONS[4]!.at[0]);
    expect(cameraFor(-3).target[0]).toBe(STATIONS[0]!.at[0]);
  });
});
