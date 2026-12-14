import { describe, expect, it } from "vitest";
import { cameraFor, OVERVIEW, railT, scrollProgress, STATIONS } from "./stations";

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

describe("camera rail (ADR-049)", () => {
  it("maps the overview to the start of the rail and the last station to the end", () => {
    expect(railT(-1)).toBe(0);
    expect(railT(STATIONS.length - 1)).toBe(1);
    expect(railT(1.5)).toBeCloseTo(2.5 / STATIONS.length, 9);
    expect(railT(-5)).toBe(0);
    expect(railT(99)).toBe(1);
  });

  it("reads scroll progress from section centres", () => {
    const centres = [100, 500, 900, 1300, 1700, 2100];
    expect(scrollProgress(centres, 50)).toBe(-1);
    expect(scrollProgress(centres, 500)).toBe(0);
    expect(scrollProgress(centres, 700)).toBeCloseTo(0.5, 9);
    expect(scrollProgress(centres, 300)).toBeCloseTo(-0.5, 9);
    expect(scrollProgress(centres, 5000)).toBe(4);
    expect(scrollProgress([], 10)).toBe(-1);
  });
});

