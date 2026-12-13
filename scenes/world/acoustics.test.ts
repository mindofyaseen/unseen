import { describe, expect, it } from "vitest";
import { pitchFromY, pitchOf, slopeOf } from "./acoustics";

const space = { x: { min: -5, max: 5 }, y: { min: -2, max: 8 } } as Parameters<typeof slopeOf>[2];

describe("acoustics", () => {
  it("maps 110 Hz to 0, 440 Hz to 0.5 and 1760 Hz to 1, clamped", () => {
    expect(pitchOf(110)).toBe(0);
    expect(pitchOf(440)).toBeCloseTo(0.5, 6);
    expect(pitchOf(1760)).toBe(1);
    expect(pitchOf(5000)).toBe(1);
    expect(pitchOf(0)).toBe(0);
  });

  it("reads pitch from the cursor's height when there is no tone", () => {
    expect(pitchFromY(-2, space)).toBe(0);
    expect(pitchFromY(3, space)).toBeCloseTo(0.5, 6);
    expect(pitchFromY(20, space)).toBe(1);
  });

  it("measures slope in the plot's proportions", () => {
    expect(slopeOf([0, 0], [1, 0], space)).toBe(0);
    expect(slopeOf([0, 0], [1, 1], space)).toBeCloseTo(0.5, 6);
    expect(slopeOf([0, 0], [-1, -1], space)).toBeCloseTo(0.5, 6);
    expect(slopeOf([0, 0], [0.001, 5], space)!).toBeGreaterThan(0.99);
    expect(slopeOf([1, 0], [1, 3], space)).toBeNull();
  });
});
