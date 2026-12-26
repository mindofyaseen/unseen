import type { Vec2 } from "@unseen/tactile-schema";
import { tryCompileExpr } from "./expr";

/**
 * Curve fit repair (product review idea C). A vision model traces a graph with no printed equation
 * as a wobbly list of points. When those points follow a known family closely (a line, a parabola,
 * an exponential or a sine wave) and the fitted numbers snap to simple values, the curve is replaced
 * by the exact expression, so the student hears a clean curve and exact key points.
 *
 * It never guesses: the simplest family and the simplest numbers win only while nothing fits clearly
 * better, the expression is checked against every traced point, and a curve that fits nothing closely
 * is left as it was.
 */

export type CurveFamily = "line" | "parabola" | "exponential" | "sine";

export interface CurveFit {
  family: CurveFamily;
  /** The exact expression in x, in the engine's syntax. */
  expr: string;
  /** Root mean square distance from the traced points, as a share of the curve's height. */
  error: number;
  domain: [number, number];
}

export interface CurveFitOptions {
  /** Largest allowed root mean square error, as a share of the curve's height. Default 0.025. */
  rmsTol?: number;
  /** Largest allowed error at any single point, as a share of the curve's height. Default 0.08. */
  maxTol?: number;
}

/** Fewer points than this is a data series or a sketch, not a traced curve. */
export const MIN_FIT_POINTS = 8;

const GRIDS = [1, 0.5, 0.25, 0.2, 0.1];
const snap = (v: number, g: number) => {
  const r = Math.round(v / g) * g;
  return Math.abs(r) < 1e-9 ? 0 : Math.round(r * 1e6) / 1e6;
};
/** A constant too small to be seen in a trace is 0: "5*10^x", not "5*10^x - 1". */
const snapOffset = (v: number, g: number, height: number) => (Math.abs(v) < 0.002 * height ? 0 : snap(v, g));
const fmt = (v: number) => String(Number(v.toFixed(4)));

/** Join signed terms ("0.5*x^2", "-2*x", "1") into one readable expression. */
function joinTerms(terms: [number, string][]): string {
  let out = "";
  for (const [c, body] of terms) {
    if (c === 0) continue;
    const mag = Math.abs(c);
    const text = body === "" ? fmt(mag) : mag === 1 ? body : `${fmt(mag)}*${body}`;
    out += out === "" ? (c < 0 ? `-${text}` : text) : c < 0 ? ` - ${text}` : ` + ${text}`;
  }
  return out === "" ? "0" : out;
}

/** Least squares for a small linear system: rows of basis values against y. */
function leastSquares(rows: number[][], ys: number[]): number[] | null {
  const k = rows[0]!.length;
  const a = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  rows.forEach((r, n) => {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) a[i]![j]! += r[i]! * r[j]!;
      a[i]![k]! += r[i]! * ys[n]!;
    }
  });
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    if (Math.abs(a[p]![c]!) < 1e-12) return null;
    [a[c], a[p]] = [a[p]!, a[c]!];
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = a[r]![c]! / a[c]![c]!;
      for (let j = c; j <= k; j++) a[r]![j]! -= f * a[c]![j]!;
    }
  }
  return a.map((row, i) => row[k]! / row[i]!);
}

/** Root mean square distance from the points, or null as soon as one of them is farther away than `most`. */
function errorOf(expr: string, pts: readonly Vec2[], most: number): number | null {
  const c = tryCompileExpr(expr);
  if (!c.ok) return null;
  let sum = 0;
  for (const [x, y] of pts) {
    const e = Math.abs(c.fn({ x }) - y);
    if (!(e <= most)) return null;
    sum += e * e;
  }
  return Math.sqrt(sum / pts.length);
}

/** Least squares with the root mean square distance it leaves. */
function fitted(rows: number[][], ys: number[]): { c: number[]; rms: number } | null {
  const c = leastSquares(rows, ys);
  if (!c || !c.every(Number.isFinite)) return null;
  let sum = 0;
  rows.forEach((row, n) => (sum += (row.reduce((s, v, i) => s + v * c[i]!, 0) - ys[n]!) ** 2));
  return { c, rms: Math.sqrt(sum / ys.length) };
}

/** A family laid over the points: how close it comes with free numbers, and its expressions with simple ones, simplest first. */
interface Family {
  rms: number;
  exprs: string[];
}

function polyFamily(pts: readonly Vec2[], degree: 1 | 2, height: number): Family | null {
  const f = fitted(pts.map(([x]) => (degree === 1 ? [x, 1] : [x * x, x, 1])), pts.map((p) => p[1]));
  if (!f) return null;
  const exprs = GRIDS.map((g) => {
    const s = f.c.map((v) => snap(v, g));
    const offset = snapOffset(f.c[degree]!, g, height);
    return degree === 1 ? joinTerms([[s[0]!, "x"], [offset, ""]]) : joinTerms([[s[0]!, "x^2"], [s[1]!, "x"], [offset, ""]]);
  });
  return { rms: f.rms, exprs };
}

const BASES: [number, string][] = [
  [2, "2^x"],
  [0.5, "0.5^x"],
  [3, "3^x"],
  [Math.E, "exp(x)"],
  [1 / Math.E, "exp(-x)"],
  [10, "10^x"],
  [4, "4^x"],
  [0.25, "0.25^x"],
];

/** a * base^x + c is a straight fit for a and c once the base is known, so each base is tried. */
function expFamily(pts: readonly Vec2[], height: number): Family | null {
  const ys = pts.map((p) => p[1]);
  const middle = pts[Math.floor(pts.length / 2)]![0]; // powers stay small when counted from the middle
  const fits = BASES.flatMap(([base, body]) => {
    const f = fitted(pts.map(([x]) => [base ** (x - middle), 1]), ys);
    return f ? [{ body, a: f.c[0]! / base ** middle, c: f.c[1]!, rms: f.rms }] : [];
  }).sort((p, q) => p.rms - q.rms);
  if (!fits[0]) return null;
  return { rms: fits[0].rms, exprs: fits.flatMap(({ body, a, c }) => GRIDS.filter((g) => snap(a, g) !== 0).map((g) => joinTerms([[snap(a, g), body], [snapOffset(c, g, height), ""]]))) };
}

/** More waves than this in one picture cannot be traced. */
const MAX_PERIODS = 20;

function sineFamily(pts: readonly Vec2[], height: number): Family | null {
  const span = pts[pts.length - 1]![0] - pts[0]![0];
  const ys = pts.map((p) => p[1]);
  /** The best wave with this many periods across the points. */
  const fitAt = (periods: number) => {
    const w = (2 * Math.PI * periods) / span;
    return { w, ...(fitted(pts.map(([x]) => [Math.sin(w * x), Math.cos(w * x), 1]), ys) ?? { c: null, rms: Infinity }) };
  };
  // At least three quarters of a period must be visible, or a parabola explains it as well. A quarter
  // period apart, one of the tries is always close enough to the true wave to be led to it.
  let best = 0;
  let rms = Infinity;
  for (let periods = 0.75; periods <= Math.min(MAX_PERIODS, pts.length / 4); periods += 0.25) {
    const f = fitAt(periods);
    if (f.rms < rms) [best, rms] = [periods, f.rms];
  }
  if (!best) return null;
  let [a, b] = [Math.max(0.75, best - 0.25), best + 0.25];
  for (let i = 0; i < 40; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if (fitAt(m1).rms < fitAt(m2).rms) b = m2;
    else a = m1;
  }
  const { w, c: found, rms: closest } = fitAt((a + b) / 2);
  if (!found) return null;
  const [s, c, d] = found as [number, number, number];
  const amp = Math.hypot(s, c);
  const phase = Math.atan2(c, s);
  const out: string[] = [];
  for (const g of GRIDS) {
    const A = snap(amp, g);
    const D = snapOffset(d, g, height);
    const ws = [`${fmt(snap(w, g))}*x`, `${fmt(snap(w / Math.PI, g))}*pi*x`].map((t) => t.replace(/^1\*/, ""));
    const quarter = Math.round(phase / (Math.PI / 4));
    const ps = [quarter === 0 ? "" : ` ${quarter < 0 ? "-" : "+"} ${Math.abs(quarter) === 1 ? "" : `${Math.abs(quarter)}*`}pi/4`, phase === 0 ? "" : ` ${phase < 0 ? "-" : "+"} ${fmt(Math.abs(snap(phase, g)))}`];
    for (const wt of ws)
      for (const pt of ps) {
        if (A === 0 || /^0\*/.test(wt)) continue;
        out.push(joinTerms([[A, `sin(${wt}${pt.replace(/ [+-] 0$/, "")})`], [D, ""]]));
      }
  }
  return { rms: closest, exprs: out };
}

/** Fit a traced curve to the simplest family that matches it, with snapped, simple numbers. */
export function fitCurve(points: readonly Vec2[], options: CurveFitOptions = {}): CurveFit | null {
  const rmsTol = options.rmsTol ?? 0.025;
  const maxTol = options.maxTol ?? 0.08;
  if (points.length < MIN_FIT_POINTS) return null;
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  const xSpan = pts[pts.length - 1]![0] - pts[0]![0];
  if (!(xSpan > 0)) return null;
  // A function graph has one y for each x: two points at nearly the same x is a closed or looping curve.
  for (let i = 1; i < pts.length; i++) if (pts[i]![0] - pts[i - 1]![0] < xSpan * 1e-4) return null;
  const ys = pts.map((p) => p[1]);
  const height = Math.max(Math.max(...ys) - Math.min(...ys), xSpan * 0.05);
  const domain: [number, number] = [pts[0]![0], pts[pts.length - 1]![0]];
  // A few hundred points show the shape; the result is checked against every one of them.
  const every = Math.ceil(pts.length / 400);
  const some = pts.filter((_, i) => i % every === 0 || i === pts.length - 1);
  const families = (
    [
      ["line", polyFamily(some, 1, height)],
      ["parabola", polyFamily(some, 2, height)],
      ["exponential", expFamily(some, height)],
      ["sine", sineFamily(some, height)],
    ] as const
  ).flatMap(([family, f]) => (f ? [{ family, ...f }] : []));
  /** Simple is good enough while it is nearly as close as free: a trace is not more exact than 1 percent of the height. */
  const isAsGood = (rms: number, free: number) => rms <= Math.max(1.25 * free, 0.01 * height);
  const closest = Math.min(...families.map((f) => f.rms));
  for (const { family, rms: free, exprs } of families) {
    if (!isAsGood(free, closest)) continue;
    const tried = [...new Set(exprs)].flatMap((expr) => {
      const rms = errorOf(expr, pts, maxTol * height);
      return rms !== null && rms <= rmsTol * height ? [{ expr, rms }] : [];
    });
    const pick = tried.find((t) => isAsGood(t.rms, free)) ?? tried.sort((p, q) => p.rms - q.rms)[0];
    if (pick) return { family, expr: pick.expr, error: Number((pick.rms / height).toFixed(4)), domain };
  }
  return null;
}
