import type { Surface } from "@unseen/engine";
import { assertTactileDoc, type TactileDoc } from "@unseen/tactile-schema";

/** The surface's footprint in world units, and its tallest height above the footprint. */
export const SIZE = 4;
export const HEIGHT = 1.6;

export type Slice = { kind: "row" | "column"; index: number };

/** World position of grid point (i, j): x across, y away from the viewer, z up. Null where undefined. */
export function worldAt(
  s: Surface,
  i: number,
  j: number,
): [number, number, number] | null {
  const v = s.z[j]?.[i];
  if (v == null) return null;
  const span = s.zMax - s.zMin;
  const h = span > 0 ? ((v - s.zMin) / span) * HEIGHT : HEIGHT / 2;
  return [(i / (s.n - 1) - 0.5) * SIZE, h, (0.5 - j / (s.n - 1)) * SIZE];
}

/**
 * Contour lines by marching squares, at `levels` evenly spaced heights. A cell with an undefined
 * corner is skipped, so a contour never crosses a gap in the surface.
 */
export function contours(s: Surface, levels = 8): Float32Array {
  const out: number[] = [];
  const span = s.zMax - s.zMin;
  if (!(span > 0)) return new Float32Array();
  for (let k = 1; k <= levels; k++) {
    const level = s.zMin + (span * k) / (levels + 1);
    for (let j = 0; j + 1 < s.n; j++)
      for (let i = 0; i + 1 < s.n; i++) {
        const corners: [number, number][] = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const zs = corners.map(([a, b]) => s.z[b]![a]);
        if (zs.some((v) => v == null)) continue;
        const pts: [number, number, number][] = [];
        for (let e = 0; e < 4; e++) {
          const z0 = zs[e]!;
          const z1 = zs[(e + 1) % 4]!;
          if (z0 < level === z1 < level) continue;
          const t = (level - z0) / (z1 - z0);
          const [a0, b0] = corners[e]!;
          const [a1, b1] = corners[(e + 1) % 4]!;
          const fi = a0 + (a1 - a0) * t;
          const fj = b0 + (b1 - b0) * t;
          pts.push([
            (fi / (s.n - 1) - 0.5) * SIZE,
            ((level - s.zMin) / span) * HEIGHT + 0.004,
            (0.5 - fj / (s.n - 1)) * SIZE,
          ]);
        }
        if (pts.length >= 2) out.push(...pts[0]!, ...pts[1]!);
        if (pts.length === 4) out.push(...pts[2]!, ...pts[3]!);
      }
  }
  return new Float32Array(out);
}

/**
 * A row or column as a flat diagram (Design Plan, "Show the slice"): z against x (a row) or against y
 * (a column), drawn by the Lab's still figure and read exactly like a curve. Split where the surface
 * has no value, never joined across.
 */
export function sliceDoc(s: Surface, slice: Slice): TactileDoc {
  const along = slice.kind === "row" ? s.xs : s.ys;
  const fixed =
    slice.kind === "row"
      ? `y = ${round(s.ys[slice.index]!)}`
      : `x = ${round(s.xs[slice.index]!)}`;
  const runs: [number, number][][] = [[]];
  for (let b = 0; b < s.n; b++) {
    const v =
      slice.kind === "row" ? s.z[slice.index]![b] : s.z[b]![slice.index];
    if (v == null) {
      if (runs.at(-1)!.length) runs.push([]);
      continue;
    }
    runs.at(-1)!.push([along[b]!, v]);
  }
  const curves = runs.filter((r) => r.length >= 2);
  const pad = (s.zMax - s.zMin) * 0.08 || 1;
  return assertTactileDoc({
    schema: "unseen.tactile/v1",
    id: `slice-${slice.kind}-${slice.index}`,
    meta: {
      title: `Slice at ${fixed}`,
      subject: "math.surfaces",
      locale: "en",
      source: { kind: "equation" },
      confidence: "high",
      verification: { status: "draft" },
    },
    space: {
      dimensions: 2,
      x: {
        min: along[0]!,
        max: along.at(-1)!,
        label: slice.kind === "row" ? "x" : "y",
      },
      y: { min: s.zMin - pad, max: s.zMax + pad, label: "z" },
    },
    elements: curves.length
      ? curves.map((points, k) => ({
          id: `slice${k}`,
          type: "curve" as const,
          label: `z along ${slice.kind === "row" ? "x" : "y"} at ${fixed}`,
          points,
        }))
      : [
          {
            id: "empty",
            type: "label" as const,
            text: "No value here",
            at: [along[0]!, s.zMin],
          },
        ],
    narration: {
      summary: `The surface cut at ${fixed}: height z along ${slice.kind === "row" ? "x" : "y"}.`,
      tour: [],
    },
  });
}

const round = (v: number) =>
  String(Math.round(v * 100) / 100).replace("-", "\u2212");

// ---------------------------------------------------------------- the fixed view

type V3 = [number, number, number];
const EL = (34 * Math.PI) / 180;
const AZ = (30 * Math.PI) / 180;
const DIR: V3 = [
  Math.sin(AZ) * Math.cos(EL),
  Math.sin(EL),
  Math.cos(AZ) * Math.cos(EL),
];
const RIGHT: V3 = [Math.cos(AZ), 0, -Math.sin(AZ)];
const UP: V3 = [
  -Math.sin(AZ) * Math.sin(EL),
  Math.cos(EL),
  -Math.cos(AZ) * Math.sin(EL),
];
/** The broad key light: from the north-west (top left of the screen), 52 degrees up (Motion Guide). */
const KEY: V3 = (() => {
  const e = (52 * Math.PI) / 180;
  return [
    -Math.cos(e) * Math.SQRT1_2,
    Math.sin(e),
    -Math.cos(e) * Math.SQRT1_2,
  ];
})();
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A world point on the page: the fixed view of the Motion Guide (34 degrees up, 30 degrees round),
 * drawn without perspective so it never moves or distorts while someone explores. Returns page x and
 * y (y down) and depth (larger is nearer).
 */
export function project(p: V3): [number, number, number] {
  return [dot(p, RIGHT), -dot(p, UP), dot(p, DIR)];
}

export interface SurfaceDrawing {
  /** The SVG viewBox around the whole surface, with a margin. */
  view: [number, number, number, number];
  /** Each grid cell as a filled quad, far ones first, with how much key light it catches (0 to 1). */
  cells: { d: string; light: number }[];
  /** One path per row (y fixed) and per column (x fixed), split where the surface has no value. */
  rows: string[];
  columns: string[];
  /** All contour segments as one path. */
  contours: string;
}

const fmt = (v: number) => (Math.round(v * 1000) / 1000).toString();
const pathOf = (pts: ([number, number] | null)[]) => {
  let d = "";
  let pen = false;
  for (const p of pts) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${fmt(p[0])} ${fmt(p[1])}`;
    pen = true;
  }
  return d;
};

/** Where grid point (i, j) is drawn, or null where the surface has no value. */
export function drawnAt(
  s: Surface,
  i: number,
  j: number,
): [number, number] | null {
  const w = worldAt(s, i, j);
  if (!w) return null;
  const [x, y] = project(w);
  return [x, y];
}

/** Everything the surface figure draws, from the surface alone. */
export function surfaceDrawing(s: Surface): SurfaceDrawing {
  const cells: { d: string; light: number; depth: number }[] = [];
  for (let j = 0; j + 1 < s.n; j++)
    for (let i = 0; i + 1 < s.n; i++) {
      const c = [
        worldAt(s, i, j),
        worldAt(s, i + 1, j),
        worldAt(s, i + 1, j + 1),
        worldAt(s, i, j + 1),
      ];
      if (c.some((p) => !p)) continue;
      const [a, b, , d] = c as [V3, V3, V3, V3];
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n: V3 = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
      const len = Math.hypot(...n) || 1;
      const light = Math.max(0, dot([n[0] / len, n[1] / len, n[2] / len], KEY));
      const pts = (c as V3[]).map((p) => project(p));
      const depth = pts.reduce((sum, p) => sum + p[2], 0) / 4;
      cells.push({
        d: `${pathOf(pts.map((p) => [p[0], p[1]]))}Z`,
        light,
        depth,
      });
    }
  cells.sort((a, b) => a.depth - b.depth);
  const rows = Array.from({ length: s.n }, (_, j) =>
    pathOf(Array.from({ length: s.n }, (_, i) => drawnAt(s, i, j))),
  );
  const columns = Array.from({ length: s.n }, (_, i) =>
    pathOf(Array.from({ length: s.n }, (_, j) => drawnAt(s, i, j))),
  );
  const seg = contours(s);
  let c = "";
  for (let k = 0; k + 5 < seg.length; k += 6) {
    const p = project([seg[k]!, seg[k + 1]!, seg[k + 2]!]);
    const q = project([seg[k + 3]!, seg[k + 4]!, seg[k + 5]!]);
    c += `M${fmt(p[0])} ${fmt(p[1])}L${fmt(q[0])} ${fmt(q[1])}`;
  }
  // The view fits the surface as drawn, with a margin, so every surface fills its figure.
  const drawn: [number, number][] = [];
  for (let j = 0; j < s.n; j++)
    for (let i = 0; i < s.n; i++) {
      const p = drawnAt(s, i, j);
      if (p) drawn.push(p);
    }
  const xs = drawn.map((p) => p[0]);
  const ys = drawn.map((p) => p[1]);
  const m = 0.2;
  const view: [number, number, number, number] = [
    Math.min(...xs) - m,
    Math.min(...ys) - m,
    Math.max(...xs) - Math.min(...xs) + 2 * m,
    Math.max(...ys) - Math.min(...ys) + 2 * m,
  ];
  return {
    view,
    cells: cells.map(({ d, light }) => ({ d, light })),
    rows,
    columns,
    contours: c,
  };
}
