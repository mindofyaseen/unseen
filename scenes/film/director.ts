import { docFromEquations } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The Home film: one continuous shot driven only by scroll progress (0 to 1). Every value here is
 * a pure function of progress, so scrolling back replays the film exactly.
 */

export const FILM_X: readonly [number, number] = [-3, 3];
export const FILM_Y: readonly [number, number] = [-5, 6];
export const curveY = (x: number) => x * x - 4;

/** The example every chapter uses: y = x^2 - 4 from x = -3 to 3. */
/** The film's graph keeps this id wherever it travels, so a page can tell it is the same graph. */
export const FILM_DOC_ID = "film-parabola";

export function filmDoc(): TactileDoc {
  const made = docFromEquations({
    equations: ["x^2 - 4"],
    title: "Parabola",
    xRange: [...FILM_X],
    yRange: [...FILM_Y],
    id: FILM_DOC_ID,
  });
  if (!made.ok) throw new Error(made.error);
  return made.doc;
}

export type ChapterId = "listen" | "explore" | "make" | "learn" | "teach";

/**
 * The five chapters. `start` is where a chapter begins (the rail marks it from there); `jump` is its
 * completed pose, where a chapter link lands (Motion Guide, "Escape routes").
 */
export const CHAPTERS: readonly {
  id: ChapterId;
  title: string;
  start: number;
  jump: number;
}[] = [
  { id: "listen", title: "Hear", start: 0, jump: 0 },
  { id: "explore", title: "Find", start: 0.24, jump: 0.34 },
  { id: "make", title: "Touch", start: 0.36, jump: 0.565 },
  { id: "learn", title: "Learn", start: 0.6, jump: 0.7 },
  { id: "teach", title: "Teach", start: 0.78, jump: 0.948 },
];

/**
 * The key light's elevation in degrees (Motion Guide, "Light direction"): 58 while the page is read, 32
 * from the lift on, so the raking light reveals the relief.
 */
export const keyElevation = (p: number) => mix(58, 32, ease(span(p, W.lift)));

/**
 * What happens when, as fractions of the whole film (PLAN 5, "The calm cut"): one thing at a time, with
 * a rest after it. Nothing else moves between these windows.
 */
export const W = {
  /** The hero's scroll: the camera draws back from the point to the whole graph. */
  arrival: [0, 0.06],
  /** The point's way down its line to the lowest place, from the very first scroll. It never goes back. */
  listen: [0, 0.2],
  /** The point stays; the light of the sound runs on, up the other arm. */
  rise: [0.262, 0.314],
  /** The line of light becomes solid, and the page under it comes to light. */
  solid: [0.378, 0.426],
  light: [0.388, 0.434],
  /** The line rises out of the page. */
  lift: [0.44, 0.476],
  /** A reader's hand follows the ridge down to the point. */
  hand: [0.49, 0.545],
  /** The light goes out. */
  release: [0.585, 0.612],
  /** In the dark the camera turns around the point, unseen. */
  turnAround: [0.614, 0.634],
  /** The point's way through the dark, past the diagrams, to the class. */
  travel: [0.6, 0.8],
  /** The teacher's wave leaves the point. */
  teach: [0.815, 0.87],
  /** Each student's point finds its lowest place. */
  find: [0.885, 0.941],
  /** The class's points become one again. */
  converge: [0.96, 1],
} as const satisfies Record<string, readonly [number, number]>;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0 before the window, 1 after it, linear inside. */
export const span = (p: number, [a, b]: readonly [number, number]) =>
  clamp01((p - a) / (b - a));
/** Smooth start and stop (smoothstep). */
export const ease = (t: number) => t * t * (3 - 2 * t);
/** 0 before a, up to 1 at b, 1 until c, back to 0 at d (smooth). */
export const band = (a: number, b: number, c: number, d: number, p: number) =>
  ease(span(p, [a, b])) * (1 - ease(span(p, [c, d])));

export type Vec3 = [number, number, number];

/** World positions the director needs, from the relief plate (see scenes/relief/plate.ts). */
export interface Anchors {
  /** World x, z of a diagram point on the plate. */
  onPlate: (at: [number, number]) => [number, number];
  /** Height of the plate's paper face (top of the base) in world units. */
  paperY: number;
  /** Height the curve's ink reaches above the paper when fully lifted. */
  ridge: number;
}

export interface FilmState {
  progress: number;
  chapter: ChapterId;
  /** Diagram x of the orange point while it is on the parabola (Listen to Make). */
  pointX: number;
  /** World position of the orange point, all film long. */
  point: Vec3;
  /** 0 to 1: the point hides while the class's points take over, and returns at the end. */
  pointShow: number;
  /** What lies under the point: 0 night (it is a lamp), 1 lit paper (it is a printed mark). */
  ground: number;
  /** How far the lamp's light reaches over the paper, in world units. */
  lampReach: number;
  /** How strongly the lens softens what is out of focus, 0 to 1. */
  lens: number;
  /** How far curve particles stray from the true line, in world units. */
  spread: number;
  /** Relief height from 0.03 (flat ink) to 1 (full ridge). */
  lift: number;
  /** 0 particles only, 1 the solid printed plate. */
  solid: number;
  /** 0 dark world, 1 fully lit paper. */
  light: number;
  /** The reader's hand on the ridge: diagram x of its fingertip, and how much of its shadow is there. */
  hand: { x: number; show: number };
  camera: CameraPose;
  /**
   * How much the shot must fit its subject into the clear area, 0 to 1. The opening and the ending
   * are about the point alone, close to the paper, so they stay close on every screen (0); every
   * other shot holds a graph, a plate or the class, which must fit whole (1).
   */
  fit: number;
  /** The share of the picture's height the subject needs, 0 to 1 (see `framing`). */
  tall: number;
}

/** The film camera's vertical field of view, in degrees. */
export const FOV = 34;

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
}

export function chapterAt(p: number): ChapterId {
  let id: ChapterId = "listen";
  for (const c of CHAPTERS) if (p >= c.start) id = c.id;
  return id;
}

/** A moment's share of the scroll that follows the first screen: 0 where that screen has gone, 1 at the film's end. */
export const shareOf = (p: number) =>
  Math.max(0, (p - W.arrival[1]) / (1 - W.arrival[1]));

/** The share of the arm the point still has above the lowest place at p: 1 at first, 0 once it rests there. */
const above = (p: number) => 1 - down(span(p, W.listen));

/**
 * Where the orange point is on its line: with the first scroll it sets off from the left end, and it goes
 * down to the lowest place and stays there. On a visit where Play has left it somewhere else (`held`), it
 * goes down from there: always one way, never back (PLAN 5, "One flow").
 */
export function pointXAt(p: number, held: number | null = null): number {
  const from = held ?? FILM_X[0];
  return Math.sign(from) * armAt(above(p) * armShare(Math.abs(from)));
}

/** How far up the other arm the light has run: diagram x, from the lowest place to the right end. */
export const risenAt = (p: number) => armAt(ease(span(p, W.rise)));

/** The progress in [from, to] at which `rising` (which only rises) reaches `value`. */
function whenReached(
  rising: (p: number) => number,
  value: number,
  [from, to]: readonly [number, number],
): number {
  let [lo, hi] = [from, to];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (rising(mid) < value) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The progress at which the sound has drawn the line as far as diagram x. */
export const drawnAt = (x: number) =>
  x <= 0 ? whenReached(pointXAt, x, W.listen) : whenReached(risenAt, x, W.rise);

/**
 * The reader's hand on the printed ridge (PLAN 5, "The hand"): its fingertip follows the line from the
 * left end down to the point and rests there until the light goes out.
 */
export const handAt = (p: number): FilmState["hand"] => ({
  x: -armAt(1 - ease(span(p, W.hand))),
  show: band(W.hand[0] - 0.012, W.hand[0], W.release[0], W.release[1], p),
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A value that depends only on the plate, worked out the first time it is asked for. */
function oncePer<T>(make: (a: Anchors) => T): (a: Anchors) => T {
  const made = new WeakMap<Anchors, T>();
  return (a) => {
    if (!made.has(a)) made.set(a, make(a));
    return made.get(a)!;
  };
}
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const smooth = (a: number, b: number, v: number) =>
  ease(clamp01((v - a) / (b - a)));

/**
 * Distance covered for s from 0 to 1, from a speed profile: made once, so it is exact and always
 * increasing, and it ends at 1 whatever the profile's own scale is.
 */
function paced(speed: (s: number) => number): (s: number) => number {
  const n = 512;
  const table = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) table[i] = table[i - 1]! + speed((i - 0.5) / n);
  const total = table[n]!;
  return (s) => {
    const f = clamp01(s) * n;
    const i = Math.min(n - 1, Math.floor(f));
    return mix(table[i]!, table[i + 1]!, f - i) / total;
  };
}

/** On the printed plate a step of 1 in y is about half as long as a step of 1 in x. */
const Y_STEP = 0.5;
/** The share of an arm of the curve, from the vertex, that ends at diagram x (0 to 3): length along the line. */
const armShare = (x: number) => {
  const length = (v: number) => v * Math.hypot(1, v) + Math.asinh(v);
  return length(x) / length(FILM_X[1]);
};
/** Its inverse: the diagram x at the end of that share. */
const armAt = (() => {
  const n = 512;
  const end = FILM_X[1];
  const length = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const x = (end * (i - 0.5)) / n;
    length[i] = length[i - 1]! + Math.hypot(1, 2 * x * Y_STEP);
  }
  return (part: number) => {
    const want = clamp01(part) * length[n]!;
    let i = 0;
    while (i < n - 1 && length[i + 1]! < want) i++;
    return (
      (end * (i + (want - length[i]!) / (length[i + 1]! - length[i]!))) / n
    );
  };
})();

/**
 * The pace of the way down, in shares of the arm: it answers the first scroll at once, gathers speed as
 * the hero leaves and comes to rest at the lowest place.
 */
const down = paced(
  (t) => mix(0.34, 1, smooth(0.15, 0.5, t)) * (1 - smooth(0.62, 1, t)),
);

/** Night, then the lit page and its plate, then night again. */
export function lightAt(p: number): number {
  return ease(span(p, W.light)) * (1 - ease(span(p, W.release)));
}

/**
 * The Learn field: five real diagrams laid out beyond the plate's lower edge, in the direction the
 * camera faces once it has turned in the dark. The class grid lies beyond the last one.
 */
export const FIELD = {
  firstZ: 20,
  spacing: 12,
  side: 4.4,
  width: 6.4,
  lead: 12,
} as const;
export const FIELD_IDS = [
  "circuit",
  "molecule",
  "surface",
  "triangle",
  "chart",
] as const;
/**
 * Every page stands just to the right of the point's path (world -x is screen right), inside the
 * part of the screen the film's text leaves clear; alternate pages stand a little further out.
 */
export const fieldCenter = (k: number): [number, number] => [
  -(FIELD.side + (k % 2) * 0.9),
  FIELD.firstZ + k * FIELD.spacing,
];
export const GRID = { z: 88, cardW: 4.6, cardH: 3.5, gap: 1 } as const;
/** How far the teacher's wave lifts every graph in the class. */
export const LIFT = 3;

/** Where a graph point (x, y) sits on the class plate centred at `center` (the shaders' onCard). */
export function onCard(
  center: [number, number],
  x: number,
  y: number,
  paperY: number,
): Vec3 {
  return [
    center[0] - (x / 3) * 0.42 * GRID.cardW,
    paperY + 0.015,
    center[1] + ((y - 0.5) / 11) * 0.85 * GRID.cardH,
  ];
}

/**
 * The stretch of the film in which the point travels: from the vertex, in the dark, until it lands on the
 * teacher's sheet.
 */
export const TRAVEL: readonly [number, number] = W.travel;
/** Where the plate ends along the point's way out (its lower edge, in world z). */
const PLATE_EDGE_Z = 6.5;

/** How far the point leans toward each page it approaches: never quite the same twice, like a hand. */
const LEAN = [0.62, 0.84, 0.55, 0.76, 0.66];
/** How wide each lean is along the corridor, in world units. */
const LEAN_WIDTH = 5.5;

/**
 * The point's sideways line through the corridor (PLAN 5b, "the trail"): out past the plate's edge it
 * leans toward each page (the pages stand to -x) as it nears it, and swings back between them. On
 * the plate it stays on the printed axis line.
 */
function leanAt(z: number): number {
  const out = smooth(PLATE_EDGE_Z, PLATE_EDGE_Z + 4, z);
  let x = 0;
  for (let k = 0; k < FIELD_IDS.length; k++) {
    const d = (z - (fieldCenter(k)[1] - FIELD.lead / 2)) / LEAN_WIDTH;
    x -= LEAN[k % LEAN.length]! * Math.exp(-d * d);
  }
  return x * out;
}

/**
 * Distance along the way for s from 0 to 1: the speed starts almost still, rises to a cruise and
 * eases off again, so the point gathers speed, travels and lands.
 */
const cruise = paced(
  (s) => (0.05 + smooth(0, 0.36, s)) * (1 - smooth(0.78, 1, s)),
);

/**
 * Where the travelling point is: it eases into motion at the vertex, slides down the plate's axis
 * line, leaves the plate's edge, travels the corridor, leaning toward each page it passes, and lands on
 * the vertex of the teacher's graph. It never waits on the way, and it draws its trail as it goes.
 */
export function travelPath(p: number, a: Anchors): Vec3 {
  const [vx, vz] = a.onPlate([0, curveY(0)]);
  const [, landY, landZ] = teacherPoint(TRAVEL[1], a);
  const s = span(p, TRAVEL);
  const z = mix(vz, landZ, cruise(s));
  const onPlate = 1 - smooth(PLATE_EDGE_Z - 1, PLATE_EDGE_Z + 1, z);
  const above = mix(0.06, a.ridge + 0.02, onPlate);
  // On the plate it rides at the ridge's height, so it leaves the curve's vertex without a step.
  return [
    vx * (1 - smooth(0, 0.3, s)) + leanAt(z),
    mix(a.paperY + above, landY, smooth(landZ - 3, landZ, z)),
    z,
  ];
}

/** How far behind the Learn camera follows, in progress: a step behind, like someone walking after it. */
const FOLLOW_LAG = 0.007;
/** How much of the point's sideways lean the camera takes on, so the point visibly moves in the frame. */
const FOLLOW_SWAY = 0.4;

/**
 * Where the Learn camera follows from: the point a step earlier, swaying less than the point. As the
 * point gathers speed it moves ahead in the frame; as it leans toward a page it moves across it.
 */
export function followedAt(p: number, a: Anchors): Vec3 {
  const [x, y, z] = travelPath(Math.max(TRAVEL[0], p - FOLLOW_LAG), a);
  return [x * FOLLOW_SWAY, y, z];
}

const pings = oncePer((a) =>
  FIELD_IDS.map((_, k) =>
    whenReached(
      (p) => travelPath(p, a)[2],
      fieldCenter(k)[1] - FIELD.lead,
      TRAVEL,
    ),
  ),
);
/**
 * The progress of diagram k's ping: the point's sound reaches it while it is still FIELD.lead ahead,
 * so it lights up as you approach and you pass alongside it lit.
 */
export const fieldPing = (k: number, a: Anchors): number => pings(a)[k]!;

/** The teacher's point rides its own parabola's vertex, lifted with it when the teacher's wave starts. */
const teacherPoint = (p: number, a: Anchors): Vec3 =>
  onCard(
    [0, GRID.z],
    0,
    -4 + LIFT * smooth(TEACH_BORN, TEACH_BORN + 0.02, p),
    a.paperY,
  );

/** Where the class's points become one again: the teacher's point, on the centre plate. */
export const gathered = (a: Anchors): Vec3 => teacherPoint(1, a);

/** The orange point, all film long: on the parabola, then out through the field, then gathered. */
export function pointAt(p: number, a: Anchors): { pos: Vec3; show: number } {
  if (p >= W.converge[0]) return { pos: gathered(a), show: 1 };
  if (p <= TRAVEL[0]) {
    const x = pointXAt(p);
    const [px, pz] = a.onPlate([x, curveY(x)]);
    return { pos: [px, a.paperY + a.ridge * liftAt(p) + 0.02, pz], show: 1 };
  }
  if (p <= TRAVEL[1]) return { pos: travelPath(p, a), show: 1 };
  // Landed: it stays the teacher's point, and the class splits off it.
  return { pos: teacherPoint(p, a), show: 1 };
}

export const liftAt = (p: number) => mix(0.03, 1, ease(span(p, W.lift)));

/**
 * Which world the page's words belong to. They turn from pale to ink where both read equally well on
 * the picture behind them: the picture is bright long before the light is half on, because the eye
 * (and sRGB) see a fifth of the light as middle grey.
 */
export const worldAt = (p: number): "paper" | "dark" =>
  lightAt(p) >= 0.2 ? "paper" : "dark";

/**
 * How fully the class's sheets show. They come out of the dark around the point as it arrives, when the
 * camera has risen enough to see them all, and go before it comes down again.
 */
export const classShowAt = (p: number) => band(0.79, 0.813, 0.95, 0.968, p);

/**
 * What lies under the orange point: 0 night, 1 lit paper (PLAN 5b, "The point"). It is a lamp in the
 * dark and a printed mark on paper: on the lit page, and on the teacher's sheet, which is night too
 * until the teacher's wave lights it.
 */
export const groundAt = (p: number) =>
  Math.max(
    lightAt(p),
    classShowAt(p) * smooth(TEACH_BORN - 0.008, TEACH_BORN + 0.012, p),
  );

/**
 * How strongly the lens softens what is out of focus (it is always focused on the point): fully in the
 * two close shots, the first and the last, gently where a whole diagram or the class must be read.
 */
export const lensAt = (p: number) =>
  mix(
    0.2,
    1,
    Math.max(1 - ease(span(p, W.arrival)), ease(span(p, [0.975, 0.995]))),
  );

/**
 * How far the lamp's light reaches over the paper, in world units: a little further for a low note,
 * as the rings are wider for it.
 */
export const lampReachAt = (p: number) =>
  0.16 + (p < TRAVEL[0] ? 0.1 * lowness(curveY(pointXAt(p))) : 0.06);

/** How far the line's grains stray from it, in world units: loose close up, a clean line from afar. */
export const LINE_SPREAD = 0.02;
const spreadAt = (p: number) =>
  mix(0.16, LINE_SPREAD, ease(span(p, W.arrival)));

const DEGREE = Math.PI / 180;

/**
 * A shot, the way a hand holds a camera: what it looks at, from which side (0 is the page's lower edge,
 * -180 its top), from how high, both in degrees, and from how far. Between two shots the camera swings
 * on an arc around what it looks at, never through it.
 */
interface Shot {
  at: Vec3;
  side: number;
  height: number;
  distance: number;
}

/** The middle of the graph on the plate. */
const middle = (a: Anchors): Vec3 => {
  const [x, z] = a.onPlate([0, 0.5]);
  return [x, a.paperY, z];
};

/**
 * 6 to 43%. The graph: upright, from the front, its axis level, and perfectly still. The words say that
 * a lower line is a lower note, so lower must be lower on the screen. Scroll and Play share this shot.
 */
const graph = (_: number, a: Anchors): Shot => ({
  at: middle(a),
  side: 0,
  height: 80,
  distance: 22.5,
});

/**
 * 0 to 6%. A point in the dark, close and just above the paper; with the first scroll the camera draws
 * back from it to the whole graph. It looks away from the point only as far as it has drawn back, so the
 * point glides to its place in the picture and never leaves it, however narrow the screen is.
 */
function arrive(p: number, a: Anchors): Shot {
  const t = ease(span(p, W.arrival));
  const whole = graph(p, a);
  const point = pointAt(p, a).pos;
  const distance = Math.exp(mix(Math.log(2.75), Math.log(whole.distance), t));
  return {
    at: mix3(point, whole.at, (t * distance) / whole.distance),
    side: mix(10, whole.side, t),
    height: mix(35, whole.height, t),
    distance,
  };
}

/**
 * 48 to 61%. The print from the reader's side, held still: all of it, down to the last Braille dot, its
 * lowest place under the point. It looks at the middle of what is printed, which is wider than the graph.
 */
const made = (_: number, a: Anchors): Shot => {
  const [x, y, z] = middle(a);
  return { at: [x - 0.95, y, z + 0.5], side: -10, height: 38, distance: 28.6 };
};

/** 0 to 1: the light is out, and the picture leaves the print for the way. Nobody can see it. */
const leavingAt = (p: number) => smooth(W.release[1], 0.655, p);

/**
 * How much the picture is the print on the desk, 0 to 1. With its Braille labels the print is wider than the
 * graph, so while it lies there the picture has all the room beside the print's own words, and not only the
 * room beside the words of the whole film.
 */
export const printAt = (p: number) =>
  ease(span(p, W.lift)) * (1 - leavingAt(p));

/** Where a shot looks, seen from the camera: how far to the right of the point, and how far beyond it. */
const aside = ({ at, side }: Shot, [x, , z]: Vec3): [number, number] => {
  const [dx, dz] = [at[0] - x, at[2] - z];
  const turn = side * DEGREE;
  return [
    dx * Math.cos(turn) - dz * Math.sin(turn),
    -dx * Math.sin(turn) - dz * Math.cos(turn),
  ];
};

/**
 * 65 to 76%. Learn: behind and above the point as it travels. It looks ahead and a little toward the
 * pages (world -x), so the point and the page it approaches share the clear side of the screen.
 */
function follow(p: number, a: Anchors): Shot {
  const [x, y, z] = followedAt(p, a);
  return { at: [x - 2.4, y, z + 8], side: -184, height: 18, distance: 21 };
}

/**
 * 61 to 76%. The light is out and only the lamp is left. The camera turns around it to the way it will
 * take, and nobody can see it turn: a lamp looks the same from every side, and it keeps its place on the
 * screen. Then the camera follows it.
 */
function way(p: number, a: Anchors): Shot {
  const point = pointAt(p, a).pos;
  const [from, to] = [made(p, a), follow(p, a)];
  const k = leavingAt(p);
  if (k >= 1) return to;
  const side = mix(from.side, to.side, ease(span(p, W.turnAround)));
  const turn = side * DEGREE;
  const [right, beyond] = aside(from, point).map((v, i) =>
    mix(v, aside(to, point)[i]!, k),
  ) as [number, number];
  return {
    at: [
      point[0] + right * Math.cos(turn) - beyond * Math.sin(turn),
      mix(from.at[1], to.at[1], k),
      point[2] - right * Math.sin(turn) - beyond * Math.cos(turn),
    ],
    side,
    height: mix(from.height, to.height, k),
    distance: mix(from.distance, to.distance, k),
  };
}

/** 82 to 96%. The class from above, whole, with a very slow descent. */
function classroom(p: number, a: Anchors): Shot {
  const t = (p - 0.825) / 0.135;
  return {
    at: [0, a.paperY, GRID.z + 0.6],
    side: -184,
    height: 66 + t,
    distance: 38 - 3 * t,
  };
}

/** 100%. The opening's composition again: the class's points have become one, alone in the dark. */
const lastPoint = (_: number, a: Anchors): Shot => ({
  at: gathered(a),
  side: -190,
  height: 35,
  distance: 2.75,
});

/** How far the class's points have gathered (the student shader uses the same curve). */
export const homeFlight = (p: number) => ease(span(p, [W.converge[0], 0.995]));

/** The film's takes, in order. Between two of them the camera carries on (see `cameraAt`). */
const TAKES: readonly {
  from: number;
  to: number;
  shot: (p: number, a: Anchors) => Shot;
}[] = [
  { from: 0, to: W.arrival[1], shot: arrive },
  { from: W.arrival[1], to: W.lift[0], shot: graph },
  { from: W.lift[1], to: W.release[1], shot: made },
  { from: W.release[1], to: 0.765, shot: way },
  { from: 0.825, to: W.converge[0], shot: classroom },
  { from: 0.995, to: 1, shot: lastPoint },
];

/** A shot as plain numbers, so any two can be joined. The distance is a zoom: even steps look even. */
const numbers = ({ at, side, height, distance }: Shot): number[] => [
  ...at,
  side,
  height,
  Math.log(distance),
];

function poseOf([x, y, z, side, height, zoom]: number[]): CameraPose {
  const distance = Math.exp(zoom!);
  const flat = distance * Math.cos(height! * DEGREE);
  return {
    pos: [
      x! + Math.sin(side! * DEGREE) * flat,
      y! + Math.sin(height! * DEGREE) * distance,
      z! + Math.cos(side! * DEGREE) * flat,
    ],
    target: [x!, y!, z!],
  };
}

/** What joins two takes: the numbers it leaves and arrives with, and how fast each one is moving there. */
interface Join {
  start: number[];
  end: number[];
  leaving: number[];
  arriving: number[];
}

/** The joins between the takes, worked out once for each plate. */
const joins = oncePer((a): Join[] =>
  TAKES.slice(1).map((into, i) => {
    const from = TAKES[i]!;
    const speed = ({ shot }: (typeof TAKES)[number], p: number) => {
      const d = 1e-4;
      const after = numbers(shot(p + d, a));
      return numbers(shot(p - d, a)).map((v, k) => (after[k]! - v) / (2 * d));
    };
    return {
      start: numbers(from.shot(from.to, a)),
      end: numbers(into.shot(into.from, a)),
      leaving: speed(from, from.to),
      arriving: speed(into, into.from),
    };
  }),
);

/**
 * The camera at any progress (shot list, PLAN 5a): one hand holding one shot. Inside a take it follows
 * the take. Between two takes it carries on from the first with the speed it has and arrives in the
 * second with the speed that one needs (a cubic Hermite curve), so it rests only where a take rests.
 */
export function cameraAt(p: number, a: Anchors): CameraPose {
  const next = TAKES.findIndex((take) => p <= take.to);
  const k = next < 0 ? TAKES.length - 1 : next;
  const { from, shot } = TAKES[k]!;
  if (p >= from) return poseOf(numbers(shot(p, a)));
  const { start, end, leaving, arriving } = joins(a)[k - 1]!;
  const length = from - TAKES[k - 1]!.to;
  const t = 1 - (from - p) / length;
  return poseOf(
    start.map(
      (v, i) =>
        mix(v, end[i]!, ease(t)) +
        length * t * (1 - t) * ((1 - t) * leaving[i]! - t * arriving[i]!),
    ),
  );
}

/** The Play demo's camera: the film's own shot of the graph (PLAN 5, "Play is the same picture"). */
export const playCam = (a: Anchors): CameraPose => poseOf(numbers(graph(0, a)));

/** How much the shot must fit its subject (see FilmState.fit). */
export const fitAt = (p: number) =>
  smooth(...W.arrival, p) * (1 - homeFlight(p));

/** The graph and its print are wide and low; the pages and the class need the whole height. */
const tallAt = (p: number) => mix(0.6, 1, leavingAt(p));

export function filmState(progress: number, anchors: Anchors): FilmState {
  const p = clamp01(progress);
  return {
    progress: p,
    chapter: chapterAt(p),
    pointX: pointXAt(p),
    point: pointAt(p, anchors).pos,
    pointShow: pointAt(p, anchors).show,
    ground: groundAt(p),
    lampReach: lampReachAt(p),
    lens: lensAt(p),
    spread: spreadAt(p),
    lift: liftAt(p),
    solid: ease(span(p, W.solid)),
    light: lightAt(p),
    hand: handAt(p),
    camera: cameraAt(p, anchors),
    fit: fitAt(p),
    tall: tallAt(p),
  };
}

export interface Wave {
  /** World x, z of the source. */
  x: number;
  z: number;
  radius: number;
  /** Width of the bright rim. */
  band: number;
  strength: number;
}

/** How low a height sounds, 0 (highest) to 1 (lowest): low notes make wide, slow rings. */
export const lowness = (y: number) =>
  1 - clamp01((y - FILM_Y[0]) / (FILM_Y[1] - FILM_Y[0]));

/** A wave sent from height y of the parabola, `age` seconds old: a low note runs wider and faster. */
export const waveSize = (y: number, age: number) => {
  const low = lowness(y);
  return { radius: age * (1.2 + low * 1.6), band: 0.08 + low * 0.18 };
};

/** The opening's breath: one wave from the resting point every IDLE_PERIOD seconds, fading as it runs. */
export const IDLE_PERIOD = 2.4;
export const idleStrength = (phase: number) => 0.5 * (1 - phase) ** 2;

/** Listen's rings: one for every ninth of the way down, so they mark places on the line, not time. */
const NOTES = 9;
const notes = Array.from({ length: NOTES }, (_, k) =>
  drawnAt(-armAt(1 - (k + 1) / NOTES)),
);
const WAVE_LIFE = 0.04;
/** When the lowest place sends its one wide ring: just before the light runs on from there. */
export const LOWEST_RING = W.rise[0] - 0.008;

/** The teacher's wave: born at the grid's centre, reaching each plate in turn. */
export const TEACH_BORN: number = W.teach[0];
export const TEACH_SPEED = 2.4;
/** The progress at which the teacher's wave reaches a plate at distance d from the grid centre. */
export const teachArrival = (d: number) => TEACH_BORN + d / (100 * TEACH_SPEED);

/**
 * Every wavefront of the film, all functions of progress:
 * Listen, a ring at every note the point passes on its way down, the lowest the widest;
 * Explore, one wide ring from the lowest place, from where the light runs on;
 * the point's call into the dark as it sets off;
 * Learn, a ping from each diagram as the point passes it;
 * Teach, the teacher's wave across the class.
 * `held` is where Play has left the point (see `pointXAt`).
 */
export function filmWaves(
  progress: number,
  a: Anchors,
  held: number | null = null,
): Wave[] {
  const waves: Wave[] = [];
  const ring = (at: readonly number[], age: number, life: number, low = 1) => {
    if (age < 0 || age > life) return;
    waves.push({
      x: at[0]!,
      z: at[1]!,
      radius: age * 100 * mix(0.35, 1, low),
      band: mix(0.05, 0.22, low),
      strength: (1 - age / life) ** 2 * mix(0.6, 1.6, low ** 3),
    });
  };
  const onLine = (x: number) => a.onPlate([x, curveY(x)]);
  for (const born of notes) {
    const x = pointXAt(born, held);
    ring(onLine(x), progress - born, WAVE_LIFE, lowness(curveY(x)));
  }
  ring(onLine(0), progress - LOWEST_RING, 0.06);
  const call = W.turnAround[1];
  const [cx, , cz] = pointAt(call, a).pos;
  ring([cx, cz], progress - call, 0.06);
  for (let k = 0; k < FIELD_IDS.length; k++) {
    const age = progress - fieldPing(k, a);
    if (age < 0 || age > 0.035) continue;
    const [fx, fz] = fieldCenter(k);
    waves.push({
      x: fx,
      z: fz,
      radius: age * 100 * 1.8,
      band: 0.35,
      strength: 1.3 * (1 - age / 0.035) ** 2,
    });
  }
  const teach = progress - TEACH_BORN;
  if (teach >= 0 && teach < 0.08)
    waves.push({
      x: 0,
      z: GRID.z,
      radius: teach * 100 * TEACH_SPEED,
      band: 0.7,
      strength: 1.2 * (1 - teach / 0.08) ** 2,
    });
  return waves;
}
