import {
  brailleDots,
  dashPattern,
  type PageItem,
  type TactilePage,
} from "@unseen/braille";
import {
  DEFAULT_HEIGHTS,
  dashed,
  simplifyLine,
  type ReliefHeights,
} from "@unseen/relief";
import { MM_PER_UNIT } from "./plate";

/**
 * How far every place on a plate is from what is raised on it, baked once per plate. The plate's material
 * draws the light on the rim of a line and the shadow at its foot from this, on every device (Motion
 * Guide, "Light and still versions": one baked shadow). It is made from the page's own items, with the
 * same numbers as the file you print, so neither can ever leave the line they belong to.
 */
export interface RidgeField {
  /** Two bytes a texel, from the top of the page: the distance to the lines, then to anything raised. */
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** The distances a byte can hold, in world units: from inside an edge (negative) to outside it. */
export const REACH: readonly [number, number] = [-0.1, 0.3];

/**
 * From this height above the paper a raised thing is one of the drawing's own lines, which are cobalt.
 * Axes, ticks, textures and Braille stand lower, and are ink. In world units.
 */
export const LINE_HEIGHT = 0.09;

const TEXELS_PER_MM = 3;
const [INSIDE, OUTSIDE] = REACH.map((v) => v * MM_PER_UNIT) as [number, number];
/** The parts of the printed shapes that `pageToStl` keeps to itself, in mm. */
const RING_WIDTH = 0.9;
const BRAILLE_RADIUS = 0.8;
/** A printed dot narrows toward its top: this much of its radius is left there. */
const DOT_TOP = 0.7;

type Point = readonly [number, number];

const heightOf = (item: PageItem): number =>
  item.kind === "braille"
    ? DEFAULT_HEIGHTS.braille
    : (("heightMm" in item ? item.heightMm : undefined) ??
      ("role" in item
        ? DEFAULT_HEIGHTS[item.role as keyof ReliefHeights]
        : undefined) ??
      DEFAULT_HEIGHTS.outline);

export function ridgeField(page: TactilePage): RidgeField {
  const width = Math.round(page.widthMm * TEXELS_PER_MM);
  const height = Math.round(page.heightMm * TEXELS_PER_MM);
  const lines = new Float32Array(width * height).fill(OUTSIDE);
  const all = new Float32Array(width * height).fill(OUTSIDE);

  /** Keeps the smaller distance everywhere within reach of a shape: these points (in mm), `r` thick. */
  const stamp = (
    into: readonly Float32Array[],
    points: readonly Point[],
    r: number,
    distance: (x: number, y: number) => number,
  ) => {
    const pad = r + OUTSIDE;
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    const first = (v: number) =>
      Math.max(0, Math.floor((v - pad) * TEXELS_PER_MM));
    const last = (v: number, end: number) =>
      Math.min(end - 1, Math.ceil((v + pad) * TEXELS_PER_MM));
    const [i0, i1] = [first(Math.min(...xs)), last(Math.max(...xs), width)];
    const [j0, j1] = [first(Math.min(...ys)), last(Math.max(...ys), height)];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = distance((i + 0.5) / TEXELS_PER_MM, (j + 0.5) / TEXELS_PER_MM);
        const k = j * width + i;
        for (const layer of into) if (d < layer[k]!) layer[k] = d;
      }
  };
  const segment = (
    into: readonly Float32Array[],
    a: Point,
    b: Point,
    r: number,
  ) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = dx * dx + dy * dy || 1;
    stamp(into, [a, b], r, (x, y) => {
      const along = ((x - a[0]) * dx + (y - a[1]) * dy) / length;
      const t = along < 0 ? 0 : along > 1 ? 1 : along;
      const [ex, ey] = [x - a[0] - t * dx, y - a[1] - t * dy];
      return Math.sqrt(ex * ex + ey * ey) - r;
    });
  };
  const circle = (
    into: readonly Float32Array[],
    c: Point,
    r: number,
    ring = 0,
  ) =>
    stamp(into, [c], r + ring, (x, y) => {
      const [ex, ey] = [x - c[0], y - c[1]];
      const d = Math.sqrt(ex * ex + ey * ey) - r;
      return ring ? Math.abs(d) - ring : d;
    });

  for (const item of page.items) {
    if (item.kind === "print") continue;
    const isLine = heightOf(item) / MM_PER_UNIT >= LINE_HEIGHT;
    const into = isLine ? [lines, all] : [all];
    if (item.kind === "line") {
      const points = item.closed
        ? [...item.points, item.points[0]!]
        : item.points;
      const kept = simplifyLine(points, 0.05);
      const dash = dashPattern(item.style);
      for (const piece of dash ? dashed(kept, dash) : [kept])
        for (let i = 0; i + 1 < piece.length; i++)
          segment(into, piece[i]!, piece[i + 1]!, item.width / 2);
    } else if (item.kind === "dot" && item.hollow)
      circle(into, item.at, item.r, RING_WIDTH / 2);
    else if (item.kind === "dot") {
      // It has its foot in one map and the rim of its top in the other.
      circle([all], item.at, item.r);
      if (isLine) circle([lines], item.at, item.r * DOT_TOP);
    } else if (item.kind === "area")
      stamp(into, item.points, 0, (x, y) => toPolygon(item.points, x, y));
    else
      for (const dot of brailleDots(item.text, item.at))
        circle(into, dot, BRAILLE_RADIUS);
  }

  const data = new Uint8Array(width * height * 2);
  const byte = (d: number) =>
    Math.round((255 * (Math.max(INSIDE, d) - INSIDE)) / (OUTSIDE - INSIDE));
  for (let k = 0; k < lines.length; k++) {
    data[k * 2] = byte(lines[k]!);
    data[k * 2 + 1] = byte(all[k]!);
  }
  return { data, width, height };
}

/** Distance from a place to the edge of a polygon, negative inside it. */
function toPolygon(points: readonly Point[], x: number, y: number): number {
  let nearest = Infinity;
  let within = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i]!;
    const [bx, by] = points[j]!;
    const [dx, dy] = [bx - ax, by - ay];
    const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const t = Math.min(1, Math.max(0, along));
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    if (ay > y !== by > y && x < (dx * (y - ay)) / dy + ax) within = !within;
  }
  return within ? -nearest : nearest;
}
