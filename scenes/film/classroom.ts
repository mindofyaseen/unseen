import { FILM_X, FILM_Y, GRID, LIFT, W } from "./director";

/** One student's graph in the Teach scene: written once, used by the CPU (targets) and the GPU (drawing). */
export interface ClassFunction {
  name: string;
  f: (x: number) => number;
  glsl: string;
}

/**
 * The class's graphs. The teacher's plate (index 0) keeps the film's parabola; every student gets a
 * different shape. The teacher's wave lifts each by 3, and each student finds that graph's lowest point.
 */
export const CLASS_FUNCTIONS: readonly ClassFunction[] = [
  { name: "parabola", f: (x) => x * x - 4, glsl: "x * x - 4.0" },
  {
    name: "sine",
    f: (x) => 2 * Math.sin(1.6 * x) - 2,
    glsl: "2.0 * sin(1.6 * x) - 2.0",
  },
  {
    name: "cosine",
    f: (x) => -2.5 * Math.cos(x) - 1.5,
    glsl: "-2.5 * cos(x) - 1.5",
  },
  { name: "absolute value", f: (x) => Math.abs(x) - 3, glsl: "abs(x) - 3.0" },
  {
    name: "inverse tangent",
    f: (x) => 2 * Math.atan(x) - 1,
    glsl: "2.0 * atan(x) - 1.0",
  },
  {
    name: "quartic",
    f: (x) => 0.125 * x ** 4 - x * x - 1,
    glsl: "0.125 * x * x * x * x - x * x - 1.0",
  },
  {
    name: "double cosine",
    f: (x) => 2 * Math.cos(2 * x) - 2,
    glsl: "2.0 * cos(2.0 * x) - 2.0",
  },
  {
    name: "dip",
    f: (x) => -4 / (1 + x * x) + 0.5,
    glsl: "-4.0 / (1.0 + x * x) + 0.5",
  },
  {
    name: "shifted parabola",
    f: (x) => (x - 1) ** 2 - 4.5,
    glsl: "(x - 1.0) * (x - 1.0) - 4.5",
  },
  {
    name: "wave on a bowl",
    f: (x) => 1.5 * Math.sin(x) + 0.4 * x * x - 3,
    glsl: "1.5 * sin(x) + 0.4 * x * x - 3.0",
  },
  {
    name: "cubic",
    f: (x) => x ** 3 / 6 - x - 1,
    glsl: "x * x * x / 6.0 - x - 1.0",
  },
  {
    name: "fast sine",
    f: (x) => 1.8 * Math.sin(2.4 * x) - 1.2,
    glsl: "1.8 * sin(2.4 * x) - 1.2",
  },
  {
    name: "exponential",
    f: (x) => Math.exp(0.5 * x) - 3.5,
    glsl: "exp(0.5 * x) - 3.5",
  },
  {
    name: "rippled bowl",
    f: (x) => 0.6 * x * x + Math.sin(3 * x) - 3,
    glsl: "0.6 * x * x + sin(3.0 * x) - 3.0",
  },
  {
    name: "tilted wave",
    f: (x) => -1.5 * Math.cos(1.5 * x) - 0.5 * x - 1.5,
    glsl: "-1.5 * cos(1.5 * x) - 0.5 * x - 1.5",
  },
];

/** The graph's lowest point on the plate, x from -3 to 3 (the student's target). */
export function lowestX(f: (x: number) => number): number {
  let best = FILM_X[0];
  let low = Infinity;
  for (let i = 0; i <= 600; i++) {
    const x = FILM_X[0] + ((FILM_X[1] - FILM_X[0]) * i) / 600;
    const y = f(x);
    if (y < low) {
      low = y;
      best = x;
    }
  }
  return best;
}

/**
 * Where a student starts searching: `reach` from the plate's middle, on the far side from the lowest
 * point. If the graph has left the plate there once the teacher's wave has lifted it, the start moves
 * along the graph toward the lowest point until it is back on it: a point is never off its paper.
 */
export function startX(f: (x: number) => number, reach: number): number {
  const lowest = lowestX(f);
  const top = FILM_Y[1] - 0.4;
  let x = lowest > 0 ? -reach : reach;
  const step = Math.sign(lowest - x) * 0.05;
  while (f(x) + LIFT > top && (lowest - x) * step > 0) x += step;
  return x;
}

/**
 * The class: nine sheets, three to a row, so all of it fits the picture's side of the screen and can be
 * taken in at a glance, on every device.
 */
export const SEATS: readonly (readonly [number, number])[] = Array.from(
  { length: 9 },
  (_, i) => [
    ((i % 3) - 1) * (GRID.cardW + GRID.gap),
    GRID.z + (Math.floor(i / 3) - 1) * (GRID.cardH + GRID.gap),
  ],
);
/** The sheet in the middle is the teacher's, where every point gathers. */
export const TEACHER_SEAT = 4;
export const STUDENTS = SEATS.filter((_, i) => i !== TEACHER_SEAT);

/** Which of CLASS_FUNCTIONS each sheet shows: the film's parabola in the middle, its own for each student. */
export const GRAPHS: readonly number[] = SEATS.map((_, i) =>
  i === TEACHER_SEAT
    ? 0
    : 1 + ((i < TEACHER_SEAT ? i : i - 1) % (CLASS_FUNCTIONS.length - 1)),
);

/** How long a student needs from the start of the search to the lowest point, in progress. */
export const SEARCH = 0.022;
/**
 * When each student starts toward the lowest point of its graph, in progress, in the order of STUDENTS:
 * mixed by hand, so it never runs along a row, and in even steps, so no two are heard together. The
 * picture and the sound both read it here.
 */
export const FIND_AT: readonly number[] = [4, 1, 6, 2, 5, 7, 0, 3].map(
  (turn) => W.find[0] + (turn / 7) * (W.find[1] - W.find[0] - SEARCH),
);

/** GLSL: the graph with index i at x, generated from CLASS_FUNCTIONS so the two never disagree. */
export const classFunctionGlsl = /* glsl */ `
float classFn(float i, float x) {
${CLASS_FUNCTIONS.map((c, i) => `  ${i ? "else " : ""}if (i < ${i}.5) return ${c.glsl};`).join("\n")}
  return ${CLASS_FUNCTIONS[0]!.glsl};
}
`;
