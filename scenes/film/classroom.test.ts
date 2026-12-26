import { describe, expect, it } from "vitest";
import {
  CLASS_FUNCTIONS,
  FIND_AT,
  SEARCH,
  SEATS,
  STUDENTS,
  TEACHER_SEAT,
  classFunctionGlsl,
  lowestX,
  startX,
} from "./classroom";
import { FILM_X, FILM_Y, GRID, LIFT, W } from "./director";

describe("the class's graphs", () => {
  it("keeps the film's parabola for the teacher, lowest at the vertex", () => {
    expect(CLASS_FUNCTIONS[0]!.name).toBe("parabola");
    expect(lowestX(CLASS_FUNCTIONS[0]!.f)).toBeCloseTo(0, 6);
  });

  it("gives every student a different shape whose lowest point is on the plate after the lift", () => {
    const names = new Set(CLASS_FUNCTIONS.map((c) => c.name));
    expect(names.size).toBe(CLASS_FUNCTIONS.length);
    for (const c of CLASS_FUNCTIONS) {
      const y = c.f(lowestX(c.f)) + LIFT;
      expect(y).toBeGreaterThanOrEqual(-5);
      expect(y).toBeLessThanOrEqual(6);
    }
  });

  it("starts every search on the plate, away from the answer", () => {
    for (const c of CLASS_FUNCTIONS)
      for (const reach of [1.4, 2.1, 2.8]) {
        const x = startX(c.f, reach);
        expect(x).toBeGreaterThanOrEqual(FILM_X[0]);
        expect(x).toBeLessThanOrEqual(FILM_X[1]);
        expect(c.f(x) + LIFT).toBeLessThanOrEqual(FILM_Y[1]);
        expect(Math.abs(x - lowestX(c.f))).toBeGreaterThan(0.5);
      }
  });

  it("seats the class three to a row with the teacher's sheet at the centre", () => {
    expect(new Set(SEATS.map(([x]) => x)).size).toBe(3);
    expect(new Set(SEATS.map(([, z]) => z)).size).toBe(3);
    expect(SEATS[TEACHER_SEAT]).toEqual([0, GRID.z]);
    expect(STUDENTS).toHaveLength(8);
  });

  it("lets every student find the lowest point at its own moment, evenly spread", () => {
    expect(FIND_AT).toHaveLength(STUDENTS.length);
    const at = [...FIND_AT].sort((a, b) => a - b);
    expect(at[0]).toBeCloseTo(W.find[0], 6);
    expect(at.at(-1)! + SEARCH).toBeCloseTo(W.find[1], 6);
    for (let i = 1; i < at.length; i++)
      expect(at[i]! - at[i - 1]!).toBeGreaterThan(0.004);
  });

  it("generates one GLSL branch per graph", () => {
    expect(classFunctionGlsl.match(/if \(i </g)).toHaveLength(
      CLASS_FUNCTIONS.length,
    );
  });
});
