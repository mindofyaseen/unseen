import { describe, expect, it } from "vitest";
import { SEATS } from "./classroom";
import { FIELD_IDS } from "./director";
import { classStill, diagramsStill, plateStill, type Place } from "./stills";

/** The places a path goes through. */
const places = (d: string): Place[] =>
  [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [
    Number(x),
    Number(y),
  ]);
const lowest = (d: string): Place =>
  places(d).reduce((low, q) => (q[1] > low[1] ? q : low));
const within = (box: Place, [x, y]: Place) =>
  x >= 0 && y >= 0 && x <= box[0] && y <= box[1];

describe("the still figures are the film's own pictures", () => {
  it("shows the print whole, the point at the lowest place of its curve and the finger on it", () => {
    const { box, sheet, curve, point, hand } = plateStill();
    for (const q of places(sheet)) expect(within(box, q)).toBe(true);
    const low = lowest(curve);
    expect(Math.abs(point[1] - low[1])).toBeLessThan(0.02 * box[1]);
    expect(Math.abs(point[0] - low[0])).toBeLessThan(0.05 * box[0]);
    const tip = places(hand[0]!.d)[0]!;
    expect(Math.hypot(tip[0] - point[0], tip[1] - point[1])).toBeLessThan(
      0.05 * box[0],
    );
  });

  it("shows the whole class, every point at the lowest place of its own graph", () => {
    const { box, sheets } = classStill();
    expect(sheets).toHaveLength(SEATS.length);
    expect(new Set(sheets.map((s) => s.curve)).size).toBe(SEATS.length);
    for (const { sheet, curve, point } of sheets) {
      for (const q of places(sheet)) expect(within(box, q)).toBe(true);
      expect(point[1]).toBeGreaterThan(lowest(curve)[1] - 1);
    }
  });

  it("shows five real diagrams in two rows, none touching the next", () => {
    const { box, diagrams } = diagramsStill();
    expect(diagrams).toHaveLength(FIELD_IDS.length);
    let end = 0;
    for (const [k, d] of diagrams.entries()) {
      const at = places(d);
      if (k === 3) end = 0;
      expect(at.length).toBeGreaterThan(3);
      for (const q of at) expect(within(box, q)).toBe(true);
      expect(Math.min(...at.map(([x]) => x))).toBeGreaterThan(end);
      end = Math.max(...at.map(([x]) => x));
    }
  });
});
