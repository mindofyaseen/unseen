import { roundTo, speakNumber } from "./analysis";
import { tryCompileExpr } from "./expr";
import { DEFAULT_SONIFY, type SonifyConfig } from "./sonify";
import { speakable } from "./tour";

/**
 * Hearing a 3D surface (product review idea E). A surface z = f(x, y) is laid out as a grid the
 * student walks with the arrow keys: left and right change x, up and down change y, and the height
 * z is heard as pitch. A whole row or column can be played as a sweep, and the shape of the surface
 * (a bowl, a dome, a saddle, a plane or hills and valleys) is found by the engine, never guessed.
 *
 * It is pure logic with no schema change: the Tactile JSON v1 document stays two dimensional, and a
 * surface is explored on its own page.
 */

export interface SurfaceSpec {
  /** Expression in x and y, for example "x^2 - y^2". */
  expr: string;
  x?: [number, number];
  y?: [number, number];
  /** Grid points along each side. Odd, so the middle is a grid point. Default 21. */
  n?: number;
}

export type SurfaceShape = "flat" | "plane" | "bowl" | "dome" | "saddle" | "waves" | "slope";

export interface GridPoint {
  i: number;
  j: number;
  x: number;
  y: number;
  z: number;
}

export interface SurfaceTone {
  active: boolean;
  hz: number;
  pan: number;
}

export const SURFACE_LIMITS = { minN: 5, maxN: 41, defaultN: 21 } as const;

export const SURFACE_PRESETS: readonly { id: string; label: string; expr: string }[] = [
  { id: "bowl", label: "a bowl", expr: "x^2 + y^2" },
  { id: "dome", label: "a dome", expr: "4 - x^2 - y^2" },
  { id: "saddle", label: "a saddle", expr: "x^2 - y^2" },
  { id: "waves", label: "waves", expr: "sin(2*x) * cos(2*y)" },
  { id: "plane", label: "a tilted plane", expr: "x + y/2" },
  { id: "hills", label: "two hills and a pass, like a landscape", expr: "2*exp(-((x+0.9)^2+y^2)) + 1.5*exp(-((x-0.9)^2+y^2))" },
];

const SHAPE_WORDS: Record<SurfaceShape, string> = {
  flat: "flat, the same height everywhere",
  plane: "a flat tilted plane",
  bowl: "a bowl, with one lowest point inside",
  dome: "a dome, with one highest point inside",
  saddle: "a saddle: it rises along one direction and falls along the other",
  waves: "hills and valleys",
  slope: "a curved slope with no peak or pit inside",
};

export type SurfaceResult = { ok: true; surface: Surface } | { ok: false; error: string };

/** Build a surface, or say plainly why it cannot be built. Never throws. */
export function buildSurface(spec: SurfaceSpec): SurfaceResult {
  const c = tryCompileExpr(spec.expr);
  if (!c.ok) return { ok: false, error: `That expression could not be read: ${c.error}.` };
  const other = [...c.fn.variables].filter((v) => v !== "x" && v !== "y");
  if (other.length) return { ok: false, error: `A surface may use only x and y, not ${other.join(", ")}.` };
  const x = spec.x ?? [-2, 2];
  const y = spec.y ?? [-2, 2];
  if (!(x[0] < x[1]) || !(y[0] < y[1]) || ![...x, ...y].every(Number.isFinite)) return { ok: false, error: "Each range needs a smaller first number." };
  let n = Math.round(spec.n ?? SURFACE_LIMITS.defaultN);
  n = Math.min(SURFACE_LIMITS.maxN, Math.max(SURFACE_LIMITS.minN, n));
  if (n % 2 === 0) n += 1;
  const xs = Array.from({ length: n }, (_, i) => x[0] + ((x[1] - x[0]) * i) / (n - 1));
  const ys = Array.from({ length: n }, (_, j) => y[0] + ((y[1] - y[0]) * j) / (n - 1));
  const z = ys.map((yv) =>
    xs.map((xv) => {
      const v = c.fn({ x: xv, y: yv });
      return Number.isFinite(v) ? v : null;
    }),
  );
  if (z.every((row) => row.every((v) => v === null))) return { ok: false, error: "The surface has no value anywhere in this range." };
  return { ok: true, surface: new Surface(spec.expr, xs, ys, z) };
}

export class Surface {
  readonly n: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly highest: GridPoint;
  readonly lowest: GridPoint;

  constructor(
    readonly expr: string,
    readonly xs: readonly number[],
    readonly ys: readonly number[],
    /** z[j][i]: row j (y), column i (x). null where the surface is undefined. */
    readonly z: readonly (readonly (number | null)[])[],
  ) {
    this.n = xs.length;
    let hi: GridPoint | null = null;
    let lo: GridPoint | null = null;
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const v = z[j]![i];
        if (v == null) continue;
        if (!hi || v > hi.z) hi = this.point(i, j)!;
        if (!lo || v < lo.z) lo = this.point(i, j)!;
      }
    this.highest = hi!;
    this.lowest = lo!;
    this.zMax = hi!.z;
    this.zMin = lo!.z;
  }

  /** The grid point at column i and row j, or null outside the grid or where z is undefined. */
  point(i: number, j: number): GridPoint | null {
    const v = this.z[j]?.[i];
    if (v == null) return null;
    return { i, j, x: this.xs[i]!, y: this.ys[j]!, z: v };
  }

  /** Height as pitch (low z is a low note), x as stereo position. */
  tone(i: number, j: number, cfg: SonifyConfig = DEFAULT_SONIFY): SurfaceTone {
    const pan = ((i / (this.n - 1)) * 2 - 1) * cfg.panWidth;
    const p = this.point(i, j);
    if (!p) return { active: false, hz: cfg.lowHz, pan };
    const span = this.zMax - this.zMin;
    const t = span > 0 ? (p.z - this.zMin) / span : 0.5;
    return { active: true, hz: cfg.lowHz * Math.pow(cfg.highHz / cfg.lowHz, t), pan };
  }

  /** The tones along row j (left to right), for a sweep. Undefined points are skipped. */
  rowTones(j: number, cfg: SonifyConfig = DEFAULT_SONIFY): { hz: number; pan: number }[] {
    return this.xs.map((_, i) => this.tone(i, j, cfg)).filter((t) => t.active).map(({ hz, pan }) => ({ hz, pan }));
  }

  /** The tones along column i (from the bottom, y smallest, to the top), for a sweep. */
  columnTones(i: number, cfg: SonifyConfig = DEFAULT_SONIFY): { hz: number; pan: number }[] {
    return this.ys.map((_, j) => this.tone(i, j, cfg)).filter((t) => t.active).map(({ hz, pan }) => ({ hz, pan }));
  }

  /** The shape, found from the grid: a plane fit first, then the interior peaks, pits and saddles. */
  shape(): SurfaceShape {
    const span = this.zMax - this.zMin;
    if (span < 1e-9) return "flat";
    if (this.planeError() < 0.01 * span) return "plane";
    let peaks = 0;
    let pits = 0;
    let saddles = 0;
    const tol = 1e-9 * Math.max(1, span);
    for (let j = 1; j < this.n - 1; j++)
      for (let i = 1; i < this.n - 1; i++) {
        const v = this.z[j]![i];
        if (v == null) continue;
        const around: number[] = [];
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const w = this.z[j + dj]![i + di];
            if (w != null) around.push(w);
          }
        if (around.length < 8) continue;
        if (around.every((w) => v > w + tol)) peaks++;
        else if (around.every((w) => v < w - tol)) pits++;
        else {
          const xl = this.z[j]![i - 1]!, xr = this.z[j]![i + 1]!, yd = this.z[j - 1]![i]!, yu = this.z[j + 1]![i]!;
          const upInX = xl > v + tol && xr > v + tol;
          const downInX = xl < v - tol && xr < v - tol;
          const upInY = yd > v + tol && yu > v + tol;
          const downInY = yd < v - tol && yu < v - tol;
          if ((upInX && downInY) || (downInX && upInY)) saddles++;
        }
      }
    if (peaks + pits > 1) return "waves";
    if (pits === 1 && peaks === 0) return "bowl";
    if (peaks === 1 && pits === 0) return "dome";
    if (saddles > 0) return "saddle";
    return "slope";
  }

  /** Root mean square distance from the best plane z = a x + b y + c. */
  private planeError(): number {
    let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, k = 0;
    const pts: GridPoint[] = [];
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const p = this.point(i, j);
        if (!p) continue;
        pts.push(p);
        sx += p.x; sy += p.y; sz += p.z; sxx += p.x * p.x; syy += p.y * p.y; sxy += p.x * p.y; sxz += p.x * p.z; syz += p.y * p.z; k++;
      }
    // The grid is symmetric around its centre, so solve with centred sums.
    const mx = sx / k, my = sy / k, mz = sz / k;
    const cxx = sxx / k - mx * mx, cyy = syy / k - my * my, cxy = sxy / k - mx * my;
    const cxz = sxz / k - mx * mz, cyz = syz / k - my * mz;
    const det = cxx * cyy - cxy * cxy;
    if (Math.abs(det) < 1e-12) return Infinity;
    const a = (cxz * cyy - cyz * cxy) / det;
    const b = (cyz * cxx - cxz * cxy) / det;
    let sum = 0;
    for (const p of pts) sum += (p.z - (mz + a * (p.x - mx) + b * (p.y - my))) ** 2;
    return Math.sqrt(sum / k);
  }

  /** Which way is uphill at a grid point, in page words: up means y grows, right means x grows. */
  uphill(i: number, j: number): string {
    const p = this.point(i, j);
    if (!p) return "The surface is not defined here.";
    const at = (a: number, b: number) => this.z[b]?.[a] ?? null;
    const gx = slope(at(i - 1, j), p.z, at(i + 1, j), this.xs[1]! - this.xs[0]!);
    const gy = slope(at(i, j - 1), p.z, at(i, j + 1), this.ys[1]! - this.ys[0]!);
    const span = this.zMax - this.zMin || 1;
    const scale = span / Math.max(this.xs[this.n - 1]! - this.xs[0]!, this.ys[this.n - 1]! - this.ys[0]!);
    const g = Math.hypot(gx, gy);
    if (g < 0.05 * scale) return "It is nearly level here.";
    const deg = (Math.atan2(gy, gx) * 180) / Math.PI;
    const dirs = ["to the right", "up and to the right", "up", "up and to the left", "to the left", "down and to the left", "down", "down and to the right"];
    const dir = dirs[((Math.round(deg / 45) % 8) + 8) % 8]!;
    return `Uphill is ${dir}${g > 1.5 * scale ? ", and it is steep" : ""}.`;
  }

  /** "x 1, y minus 0.5, height 1.25. Uphill is to the right." */
  describePoint(i: number, j: number): string {
    const p = this.point(i, j);
    const where = `x ${speakNumber(this.xs[i]!)}, y ${speakNumber(this.ys[j]!)}`;
    if (!p) return `${where}. The surface is not defined here.`;
    return `${where}, height ${speakNumber(p.z)}. ${this.uphill(i, j)}`;
  }

  /** The spoken overview: the expression, the shape, the heights and where the extremes are. */
  describe(): string {
    const at = (p: GridPoint) => `at x ${speakNumber(p.x)}, y ${speakNumber(p.y)}`;
    const shape = this.shape();
    const parts = [`The surface z equals ${speakable(this.expr)} is ${SHAPE_WORDS[shape]}.`];
    if (shape === "flat") parts.push(`Its height is ${speakNumber(this.zMax)}.`);
    else parts.push(`Heights run from ${speakNumber(this.zMin)} to ${speakNumber(this.zMax)}. The highest point is ${at(this.highest)}; the lowest is ${at(this.lowest)}.`);
    parts.push(`x runs from ${speakNumber(this.xs[0]!)} to ${speakNumber(this.xs[this.n - 1]!)} and y from ${speakNumber(this.ys[0]!)} to ${speakNumber(this.ys[this.n - 1]!)}. High notes are high ground.`);
    return parts.join(" ");
  }

  /** The grid point nearest to (x, y). */
  nearest(x: number, y: number): { i: number; j: number } {
    const idx = (v: number, a: readonly number[]) => Math.min(a.length - 1, Math.max(0, Math.round(((v - a[0]!) / (a[a.length - 1]! - a[0]!)) * (a.length - 1))));
    return { i: idx(x, this.xs), j: idx(y, this.ys) };
  }

  /** Heights rounded for a table view or a screen reader list. */
  table(digits = 2): number[][] {
    return this.z.map((row) => row.map((v) => (v == null ? NaN : roundTo(v, digits))));
  }
}

function slope(before: number | null, here: number, after: number | null, h: number): number {
  if (before != null && after != null) return (after - before) / (2 * h);
  if (after != null) return (after - here) / h;
  if (before != null) return (here - before) / h;
  return 0;
}
