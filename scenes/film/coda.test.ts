import { describe, expect, it } from "vitest";
import { STUDENTS } from "./classroom";
import {
  HOMING,
  WAVE_AT,
  arrivalAt,
  arrivals,
  PRINT,
  codaAt,
  homeClock,
  printedWithin,
  sheetAt,
  stillCoda,
} from "./coda";
import { GRID } from "./director";

const steps = Array.from({ length: 201 }, (_, i) => i / 200);

describe("the coda, after the film", () => {
  it("lets the words leave before the wave is sent, so no text stands half on night, half on paper", () => {
    expect(codaAt(0).words).toBe(1);
    for (const c of steps) {
      const { words, wave } = codaAt(c);
      if (wave > 0) expect(words).toBe(0);
    }
    expect(codaAt(WAVE_AT).words).toBe(0);
  });

  it("shows the finished sheet as soon as the words are gone where nothing moves", () => {
    for (const c of steps) {
      const { words, wave } = codaAt(stillCoda(c));
      expect(wave === 0 || wave === 1).toBe(true);
      expect(words === 0).toBe(wave === 1);
    }
  });

  it("brings the point to the middle and lets it breathe in before the wave", () => {
    expect(codaAt(WAVE_AT)).toMatchObject({ centred: 1, breath: 1, wave: 0 });
  });

  it("only ever moves one way, without a step, and ends with a finished sheet to rest on", () => {
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [codaAt(steps[i - 1]!), codaAt(steps[i]!)];
      expect(b.wave).toBeGreaterThanOrEqual(a.wave);
      expect(b.wave - a.wave).toBeLessThan(0.03);
      expect(b.centred).toBeGreaterThanOrEqual(a.centred);
    }
    for (const c of [0.88, 0.94, 1]) expect(codaAt(c).wave).toBe(1);
  });
});

describe("the class comes home", () => {
  const at = STUDENTS.map(([x, z]) => arrivalAt(Math.hypot(x, z - GRID.z)));

  it("has every point home before the film ends", () => {
    for (const p of at) {
      expect(p).toBeGreaterThan(HOMING.start);
      expect(p).toBeLessThan(1);
    }
  });

  it("feels each arrival: a pulse and a ring that fade, and more light held with each one", () => {
    const first = Math.min(...at);
    const none = arrivals(first - 0.001, at, { x: 0, z: 0 }, 10);
    expect(none).toEqual({ held: 0, pulse: 0, rings: [] });
    const now = arrivals(first + 0.0001, at, { x: 0, z: 0 }, 10);
    expect(now.pulse).toBeGreaterThan(0.9);
    expect(now.rings.length).toBeGreaterThan(0);
    const later = arrivals(1, at, { x: 0, z: 0 }, 10);
    expect(later.held).toBeCloseTo(1, 6);
  });

  it("lets the last ring run out in the coda, before the point breathes in", () => {
    const calm = arrivals(homeClock(1, 0.2), at, { x: 0, z: 0 }, 10);
    expect(calm.rings).toHaveLength(0);
    expect(calm.pulse).toBe(0);
    expect(calm.held).toBeCloseTo(1, 6);
  });
});

describe("the sheet", () => {
  const screens = [
    { w: 1440, h: 900 },
    { w: 768, h: 1024 },
    { w: 375, h: 812 },
    { w: 320, h: 568 },
    { w: 2560, h: 1080 },
  ];

  it("starts at the point in the middle of the screen, flat on the paper", () => {
    for (const view of screens) {
      const g = sheetAt(0.0001, [0, 0, view.w, view.h], view);
      expect(g.x).toBeCloseTo(view.w / 2, 6);
      expect(g.y).toBeCloseTo(view.h / 2, 6);
      expect(g.ry / g.rx).toBeCloseTo(0.58, 2);
    }
  });

  it("covers every corner when the wave has run", () => {
    for (const view of screens) {
      const g = sheetAt(1, [0, 0, view.w, view.h], view);
      for (const [cx, cy] of [
        [0, 0],
        [view.w, 0],
        [0, view.h],
        [view.w, view.h],
      ] as const)
        expect(
          ((cx - g.x) / g.rx) ** 2 + ((cy - g.y) / g.ry) ** 2,
        ).toBeLessThan(1);
    }
  });

  it("keeps the whole parabola on the screen, and above the directory once that has come up", () => {
    for (const view of screens) {
      const alone = sheetAt(1, [0, 0, view.w, view.h], view);
      expect(alone.scale * PRINT.width).toBeLessThanOrEqual(view.w * 0.8 + 1);
      expect(alone.y - alone.scale * PRINT.height).toBeGreaterThan(0);
    }
    const directory = 480;
    const g = sheetAt(1, [0, 0, 1440, directory], { w: 1440, h: 900 });
    expect(g.y).toBeLessThan(directory - 24);
    expect(g.y - g.scale * PRINT.height).toBeGreaterThan(24);
  });

  it("prints the parabola from the point outward, exactly where the wave has passed", () => {
    expect(printedWithin(0)).toBe(0);
    let last = 0;
    for (let d = 5; d < 500; d += 5) {
      const share = printedWithin(d);
      expect(share).toBeGreaterThanOrEqual(last);
      last = share;
    }
    // The far ends are as far from the point as the corner of its box, and no further.
    const corner = Math.hypot(PRINT.width / 2, PRINT.height);
    expect(printedWithin(corner - 1)).toBeLessThan(1);
    expect(printedWithin(corner + 1)).toBe(1);
    // It is whole well before the wave has reached the corners of the screen.
    for (const view of screens)
      expect(sheetAt(1, [0, 0, view.w, view.h], view).printed).toBe(1);
  });
});
