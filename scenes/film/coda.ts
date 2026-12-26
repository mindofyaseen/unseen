import type { Rect } from "../stage/framing";
import {
  FILM_X,
  TEACH_BORN,
  clamp01,
  curveY,
  ease,
  span,
  teachArrival,
  type Wave,
} from "./director";

/**
 * The film's end (PLAN 5b, "The last wave"): the class's points come home, then a further stretch of
 * scroll after 100 percent, the coda, in which the gathered point turns the dark into paper. Like the
 * film, every value here is a pure function of scroll, so scrolling back takes the paper away again.
 */

/** Stretches of the coda, as fractions of it. */
const C = {
  /** The words and the rail leave, and the picture comes to the middle of the screen. */
  leave: [0, 0.2],
  /** The lamp draws in its light. */
  breath: [0.2, 0.34],
  /** The last wave runs from the point to the corners of the screen. */
  wave: [0.34, 0.86],
} as const satisfies Record<string, readonly [number, number]>;

/** The moment the last wave leaves the point. */
export const WAVE_AT = C.wave[0];
/** The words are gone this far into the coda. */
const WORDS_GONE = C.leave[1] / 1.6;

/**
 * The coda where nothing moves (no motion wanted, or no canvas to draw the lamp): the words leave, and
 * the finished sheet is there at once.
 */
export const stillCoda = (c: number) => (c < WORDS_GONE ? c : 1);

export interface Coda {
  /** How much of the last words still shows, 1 to 0. */
  words: number;
  /** How far the picture has come from beside the words to the middle of the screen, 0 to 1. */
  centred: number;
  /** How far the lamp has drawn in its light before the wave, 0 to 1. */
  breath: number;
  /** How far the last wave has run: 0 not sent, 1 the whole screen is paper. */
  wave: number;
}

export function codaAt(c: number): Coda {
  return {
    words: 1 - ease(span(c, [0, WORDS_GONE])),
    centred: ease(span(c, C.leave)),
    breath: ease(span(c, C.breath)),
    // It leaves slowly, like a breath out, and gathers speed as it opens.
    wave: span(c, C.wave) ** 1.7,
  };
}

/** How the class's points fly home (the student shader draws them with these same numbers). */
export const HOMING = {
  /** When they set out: as their sheets go dark, a little before the camera comes down, so they meet in
      the picture and not beside it. */
  start: 0.952,
  /** How much later the further ones follow, for each part of the teacher's wave that had to reach them. */
  after: 0.3,
  /** How long each one flies. */
  flight: 0.02,
} as const;

/** When the point of a student this far from the teacher has joined the gathered point. */
export const arrivalAt = (distance: number) =>
  HOMING.start +
  (teachArrival(distance) - TEACH_BORN) * HOMING.after +
  HOMING.flight;

/** How long an arrival is felt, in progress. */
const PULSE = 0.012;

/**
 * The clock of the homecoming: the film's progress, which the coda carries on, so the last ring runs out
 * instead of standing still when the film has reached its end.
 */
export const homeClock = (p: number, c: number) => p + c * 0.1;

/**
 * What the arrivals do to the gathered point: `held` is how much of the class it holds (0 to 1), `pulse`
 * how strongly the last one is still felt, and `rings` the small wave each one sends. `near` is the
 * camera's distance to the point, so the rings keep their size on the screen as it comes down.
 */
export function arrivals(
  p: number,
  at: readonly number[],
  point: { x: number; z: number },
  near: number,
): { held: number; pulse: number; rings: Wave[] } {
  let held = 0;
  let pulse = 0;
  const rings: Wave[] = [];
  for (const t of at) {
    if (p < t) continue;
    held += 1 / at.length;
    const age = (p - t) / PULSE;
    if (age >= 1) continue;
    pulse = Math.max(pulse, (1 - age) ** 2);
    rings.push({
      ...point,
      radius: near * (0.02 + 0.16 * age),
      band: near * 0.012,
      strength: 0.7 * (1 - age) ** 2,
    });
  }
  return { held: Math.min(1, held), pulse, rings };
}

/** Height over width of the parabola the whole site draws: 6 across, 9 up, in its usual plot. */
export const PRINT = { width: 566, height: 351 } as const;

/**
 * The printed parabola as a path, from its left end to its right, with the point on the middle of the
 * bottom edge, and how much of it lies within a distance of the point: the wave prints it as it passes.
 */
export const { path: PRINT_PATH, within: printedWithin } = (() => {
  const steps = 96;
  const at = (i: number): [number, number] => {
    const x = FILM_X[0] + ((FILM_X[1] - FILM_X[0]) * i) / steps;
    const rise = (curveY(x) - curveY(0)) / (curveY(FILM_X[1]) - curveY(0));
    return [(i / steps) * PRINT.width, (1 - rise) * PRINT.height];
  };
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const [x, y] = at(i);
    return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join("");
  // One arm, from the point outward: how far each place is from the point, and along the line.
  const far = [0];
  const along = [0];
  const [px, py] = at(steps / 2);
  for (let i = 1; i <= steps / 2; i++) {
    const [x, y] = at(steps / 2 + i);
    const [x0, y0] = at(steps / 2 + i - 1);
    far.push(Math.hypot(x - px, y - py));
    along.push(along[i - 1]! + Math.hypot(x - x0, y - y0));
  }
  const within = (distance: number): number => {
    const i = far.findIndex((d) => d >= distance);
    if (i < 0) return 1;
    if (i === 0) return 0;
    const t = (distance - far[i - 1]!) / (far[i]! - far[i - 1]!);
    return (along[i - 1]! + (along[i]! - along[i - 1]!) * t) / along.at(-1)!;
  };
  return { path, within };
})();

/** The camera ends low over the paper, so a circle on it is this much flatter on the screen. */
const TILT = 0.58;

/** The finished picture on the screen, in CSS pixels. */
export interface Sheet {
  /** The point: the lowest place of the printed parabola, and the middle of the wave. */
  x: number;
  y: number;
  /** The wave's edge, an upright ellipse; paper lies inside it. */
  rx: number;
  ry: number;
  /** How flat the paper still lies: it stands up to face the reader as the wave opens. */
  tilt: number;
  /** The printed parabola's size against PRINT; it stands on the point. */
  scale: number;
  /** How much of the parabola the wave has printed so far, from the point outward, 0 to 1. */
  printed: number;
}

/**
 * Where the sheet is on the screen. `clear` is the picture's area: the whole screen while the wave runs,
 * then what the directory leaves of it. The picture moves up to stand above the directory; where the
 * directory needs the whole screen (a phone) the picture keeps its size and leaves at the top.
 */
export function sheetAt(
  wave: number,
  clear: Rect,
  view: { w: number; h: number },
): Sheet {
  const room = clear[3] - clear[1];
  const under = ease(clamp01((1 - clear[3] / view.h) / 0.3));
  const mix = (a: number, b: number) => a + (b - a) * under;
  const x = (clear[0] + clear[2]) / 2;
  // Never nearer to the directory than the mark needs to stand clear of it.
  const y = Math.min(clear[1] + room * mix(0.5, 0.84), clear[3] - 56 * under);
  const height = Math.min(
    Math.max(room * mix(0.4, 0.66), view.h * 0.26),
    (view.w * 0.8 * PRINT.height) / PRINT.width,
  );
  const tilt = TILT + (1 - TILT) * ease(clamp01(wave / 0.7));
  const corner = Math.hypot(Math.max(x, view.w - x), Math.max(y, view.h - y));
  const rx = corner * 1.03 * wave;
  return {
    x,
    y,
    rx,
    ry: rx * tilt,
    tilt,
    scale: height / PRINT.height,
    // Curve and wave lie on the same paper, so they flatten together: what counts is the way across it.
    printed: printedWithin((rx * PRINT.height) / height),
  };
}
