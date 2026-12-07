import { describe, expect, it } from "vitest";
import { loudnessBalance, quantizeToScale } from "./audio";

const PENTA = new Set([0, 2, 4, 7, 9]);
const pitchClass = (hz: number) => (((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12);

describe("quantizeToScale", () => {
  it("keeps scale notes and snaps others to the nearest pentatonic note", () => {
    expect(quantizeToScale(440)).toBeCloseTo(440); // A
    expect(quantizeToScale(261.63)).toBeCloseTo(261.63, 1); // C
    expect(pitchClass(quantizeToScale(466.16))).toBe(9); // A sharp goes to A
  });

  it("always lands on the scale and preserves order across the sonification range", () => {
    let prev = 0;
    for (let hz = 220; hz <= 880; hz *= 1.01) {
      const q = quantizeToScale(hz);
      expect(PENTA.has(pitchClass(q))).toBe(true);
      expect(Math.abs(Math.log2(q / hz))).toBeLessThan(2 / 12); // within two semitones
      expect(q).toBeGreaterThanOrEqual(prev); // up stays up
      prev = q;
    }
  });
});

describe("loudnessBalance", () => {
  it("is 1 at 220 Hz and lower for higher notes, never below 0.55", () => {
    expect(loudnessBalance(220)).toBe(1);
    expect(loudnessBalance(880)).toBeCloseTo(0.7);
    expect(loudnessBalance(10000)).toBe(0.55);
  });
});
