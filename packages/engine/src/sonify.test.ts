import { describe, expect, it } from "vitest";
import { DEFAULT_SONIFY, frequencyToY, gridCrossings, normalizedDistance, proximityGain, xToPan, yToFrequency } from "./sonify";
import { curveDoc } from "./testdocs";

const even = curveDoc("x").space;
/** Minutes across, counts per second up: one unit of x is worth 36 units of y on the page. */
const uneven = curveDoc("x", { x: [0, 25], y: [0, 900] }).space;

describe("normalizedDistance", () => {
  it("measures each axis against its own range, so units never mix", () => {
    expect(normalizedDistance([0, 0], [25, 900], uneven)).toBeCloseTo(1, 12);
    expect(normalizedDistance([0, 0], [25, 0], uneven)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(normalizedDistance([0, 0], [0, 900], uneven)).toBeCloseTo(Math.SQRT1_2, 12);
  });

  it("is the share of the diagonal when both axes have the same range", () => {
    expect(normalizedDistance([1, 1], [4, 5], even)).toBeCloseTo(5 / Math.hypot(20, 20), 12);
  });
});

describe("mapping to sound", () => {
  it("puts the bottom at the low note, the top at the high note and the middle one octave up", () => {
    expect(yToFrequency(-10, even)).toEqual({ hz: DEFAULT_SONIFY.lowHz, clipped: false });
    expect(yToFrequency(10, even)).toEqual({ hz: DEFAULT_SONIFY.highHz, clipped: false });
    expect(yToFrequency(0, even).hz).toBeCloseTo(440, 9);
    expect(yToFrequency(11, even)).toEqual({ hz: DEFAULT_SONIFY.highHz, clipped: true });
    expect(yToFrequency(Number.NaN, even).clipped).toBe(true);
    expect(frequencyToY(yToFrequency(3.7, even).hz, even)).toBeCloseTo(3.7, 9);
  });

  it("pans from the left ear to the right ear and stays there outside the plot", () => {
    expect(xToPan(-10, even)).toBeCloseTo(-0.9, 12);
    expect(xToPan(0, even)).toBeCloseTo(0, 12);
    expect(xToPan(50, even)).toBeCloseTo(0.9, 12);
  });

  it("is loudest on the shape and silent past its reach", () => {
    expect(proximityGain(0)).toBe(1);
    expect(proximityGain(0.15)).toBe(0);
    expect(proximityGain(Number.NaN)).toBe(0);
    expect(proximityGain(0.05)).toBeGreaterThan(proximityGain(0.1));
  });

  it("clicks once per grid line: not for the line left behind, yes for the line reached", () => {
    expect(gridCrossings(1, 3, 1)).toEqual([2, 3]);
    expect(gridCrossings(3, 1, 1)).toEqual([1, 2]);
    expect(gridCrossings(1, 1.5, undefined)).toEqual([]);
  });
});
