import { filmAnchors } from "./anchors";
import { evenly, grainOffset, rng } from "./grains";
import {
  FILM_X,
  FOV,
  IDLE_PERIOD,
  cameraAt,
  curveY,
  filmState,
  idleStrength,
  lampReachAt,
  pointAt,
  waveSize,
  type Anchors,
  type Vec3,
} from "./director";

/**
 * The film's first frame as numbers for the page (PLAN 5b, "Before the film starts"): the page draws
 * it before the canvas can, so both must come from the same camera, the same curve and the same wave.
 * Everything is measured from the point, in thousandths of the canvas height: the opening shot keeps
 * its distance on every screen, so one drawing fits them all.
 */
export interface Opening {
  /** The parabola as the opening camera sees it, from the point outward. */
  curve: string;
  /** One breath, in equal steps: the wave's ellipse, how bright it is and how far along the curve it is. */
  breath: {
    cy: number;
    rx: number;
    ry: number;
    light: number;
    /** The stretch of the curve the wave is lighting, as distances along the drawn path. */
    lit: readonly [number, number];
  }[];
  /** The lamp's light on the paper: an ellipse, its colour under the bead, and how it fades outward. */
  pool: { rx: number; ry: number; colour: string; fade: Fade };
  /** The grains of the line beside the lamp, one short stroke each, and how the lamp's light on them fades. */
  warm: { grains: string; end: [number, number]; fade: Fade };
}

/** Stops of a gradient: offset (0 at the lamp, 1 where the light has gone) and opacity. */
type Fade = readonly { at: number; opacity: number }[];

const UNIT = 1000;
const STEPS = 12;
/** Parts of the curve and of the wave nearer to the camera than this are out of the picture. */
const NEAR = 0.35;

export function opening(a: Anchors = filmAnchors()): Opening {
  const { pos: eye, target } = cameraAt(0, a);
  const lamp = pointAt(0, a).pos;
  const see = lens(eye, target);

  // The curve, from the lamp outward, until it runs out of the picture.
  const line: { at: [number, number]; far: number }[] = [];
  for (let i = 0; i <= 400; i++) {
    const x = FILM_X[0] + (i / 400) * 3;
    const [wx, wz] = a.onPlate([x, curveY(x)]);
    const p = see([wx, a.paperY, wz]);
    if (p.depth < NEAR || Math.abs(p.y) > 1.2 * UNIT) break;
    line.push({
      at: [p.x, p.y],
      far: Math.hypot(wx - lamp[0], wz - lamp[2]),
    });
  }
  const along: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1]!.at;
    const [x1, y1] = line[i]!.at;
    along.push(along[i - 1]! + Math.hypot(x1 - x0, y1 - y0));
  }
  const reached = (far: number) => {
    const i = line.findIndex((q) => q.far >= far);
    return i < 0 ? along.at(-1)! : along[i]!;
  };

  const breath = Array.from({ length: STEPS + 1 }, (_, k) => {
    const phase = k / STEPS;
    const { radius, band } = waveSize(curveY(FILM_X[0]), phase * IDLE_PERIOD);
    const ring = circle(see, lamp, a.paperY, radius);
    return {
      ...ring,
      // The film adds light before the screen's gamma; the page draws after it.
      light: round((idleStrength(phase) / idleStrength(0)) ** 0.45, 3),
      lit: [
        round(reached(Math.max(0, radius - band))),
        round(reached(radius + band)),
      ] as const,
    };
  });

  // The same light the shaders draw (scenes/film/shaders.ts, "lampLight"), as the screen shows it.
  const reach = lampReachAt(0);
  const falloff = (d: number, wide: number) =>
    (1 + (d / (reach * wide)) ** 2) ** -2;
  const poolEnd = 1.1;
  const edge = circle(see, lamp, a.paperY, poolEnd);
  const under = onScreen(falloff(0, 1.2));
  const night = onScreen(0);
  const lineEnd = line.findIndex((q) => q.far >= 1.4);
  const end = line[lineEnd < 0 ? line.length - 1 : lineEnd]!;
  return {
    curve: line
      .filter((_, i) => i % 8 === 0)
      .map(({ at: [x, y] }, i) => `${i ? "L" : "M"}${round(x)} ${round(y)}`)
      .join(""),
    breath,
    pool: {
      rx: edge.rx,
      ry: edge.ry,
      colour: `rgb(${under.map((v) => Math.round(v * 255)).join(" ")})`,
      fade: fade((o) => {
        const now = onScreen(falloff(o * poolEnd, 1.2));
        return (now[0] - night[0]) / (under[0] - night[0]);
      }),
    },
    warm: {
      grains: grains(see, a),
      end: [round(end.at[0]), round(end.at[1])],
      fade: fade((o) => falloff(o * end.far, 3) ** 0.45),
    },
  };
}

/**
 * Grains of the line near the lamp, laid as the film lays them and as many as it shows there, at the
 * resting spread of the opening. One path, short to send: in order along the line, in whole units,
 * each grain a dot placed from the one before.
 */
function grains(see: ReturnType<typeof lens>, a: Anchors): string {
  const r = rng(42);
  const { spread } = filmState(0, a);
  const stretch = 0.75;
  const along = evenly((t) => {
    const x = FILM_X[0] + t * stretch;
    return a.onPlate([x, curveY(x)]);
  });
  const places = Array.from({ length: 900 }, () => r()).sort((m, n) => m - n);
  let d = "";
  let from = [0, 0];
  for (const place of places) {
    const x = FILM_X[0] + along(place) * stretch;
    const [wx, wz] = a.onPlate([x, curveY(x)]);
    const [ox, , oz] = grainOffset(r);
    const p = see([wx + ox * spread, a.paperY, wz + oz * spread]);
    if (p.depth < NEAR || Math.abs(p.y) > UNIT) continue;
    const at = [Math.round(p.x), Math.round(p.y)];
    d += `${d ? "m" : "M"}${at[0]! - from[0]!} ${at[1]! - from[1]!}h0`;
    from = at;
  }
  return d;
}

const fade = (light: (o: number) => number): Fade =>
  [0, 0.04, 0.08, 0.14, 0.22, 0.32, 0.45, 0.62, 0.8, 1].map((at) => ({
    at,
    opacity: round(light(at) * (1 - at ** 3), 3),
  }));

/** Lamplight of this strength on the night's paper, as the screen shows it (sRGB, 0 to 1). */
function onScreen(light: number): [number, number, number] {
  const night = [0.01842, 0.01872, 0.01998];
  const lamp = [0.085, 0.03825, 0.02295];
  const lit = night.map((n, i) => n + lamp[i]! * light);
  const low = Math.min(...lit);
  // The film's neutral tone mapping below its shoulder, then sRGB.
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
  return lit.map((v) => {
    const c = Math.max(0, v - offset);
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  }) as [number, number, number];
}

const round = (v: number, places = 1) => {
  const k = 10 ** places;
  return Math.round(v * k) / k + 0;
};

/** Where the film's camera sees a world point, from the middle of the picture, in UNITs of its height. */
export function lens(eye: Vec3, target: Vec3) {
  const f = unit(sub(target, eye));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const scale = UNIT / (2 * Math.tan((FOV * Math.PI) / 360));
  return (q: Vec3) => {
    const v = sub(q, eye);
    const depth = dot(v, f);
    return {
      x: (dot(v, r) / depth) * scale,
      y: (-dot(v, u) / depth) * scale,
      depth,
    };
  };
}

/** A circle on the paper round the lamp: seen from the opening camera it is an upright ellipse. */
function circle(
  see: ReturnType<typeof lens>,
  lamp: Vec3,
  y: number,
  radius: number,
): { cy: number; rx: number; ry: number } {
  let left = 0;
  let top = 0;
  let bottom = 0;
  // Never further than the paper in front of the camera.
  const r = Math.min(radius, 2.9);
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * 2 * Math.PI;
    const p = see([lamp[0] + Math.cos(t) * r, y, lamp[2] + Math.sin(t) * r]);
    left = Math.max(left, Math.abs(p.x));
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  return {
    cy: round((top + bottom) / 2),
    rx: round(left),
    ry: round((bottom - top) / 2),
  };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
