import type { Vec2 } from "@unseen/tactile-schema";
import { tryCompileExpr } from "./expr";

/**
 * Curve fit repair (product review idea C). A vision model traces a graph with no printed equation
 * as a wobbly list of points. When those points follow a known family closely (a line, a parabola,
 * an exponential or a sine wave) and the fitted numbers snap to simple values, the curve is replaced
 * by the exact expression, so the student hears a clean curve and exact key points.
 *
 * It never guesses: the simplest family that fits wins, the snapped expression is checked against
 * every traced point, and a curve that fits nothing closely is left as it was.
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

function errors(expr: string, pts: Vec2[], height: number): { rms: number; max: number } | null {
  const c = tryCompileExpr(expr);
  if (!c.ok) return null;
  let sum = 0;
  let max = 0;
  for (const [x, y] of pts) {
    const e = Math.abs(c.fn({ x }) - y);
    if (!Number.isFinite(e)) return null;
    sum += e * e;
    max = Math.max(max, e);
  }
  return { rms: Math.sqrt(sum / pts.length) / height, max: max / height };
}

function polyCandidates(pts: Vec2[], degree: 1 | 2): string[] {
  const rows = pts.map(([x]) => (degree === 1 ? [x, 1] : [x * x, x, 1]));
  const c = leastSquares(rows, pts.map((p) => p[1]));
  if (!c) return [];
  return GRIDS.map((g) => {
    const s = c.map((v) => snap(v, g));
    return degree === 1 ? joinTerms([[s[0]!, "x"], [s[1]!, ""]]) : joinTerms([[s[0]!, "x^2"], [s[1]!, "x"], [s[2]!, ""]]);
  });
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

function expCandidates(pts: Vec2[], height: number): string[] {
  const ys = pts.map((p) => p[1]);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  let best: { a: number; k: number; c: number; rms: number } | null = null;
  // Try each horizontal asymptote c on a half step grid; fit ln|y - c| = ln|a| + k x.
  for (let c = Math.floor(lo - height) * 2; c <= Math.ceil(hi + height) * 2; c++) {
    const asym = c / 2;
    const d = ys.map((y) => y - asym);
    const sign = Math.sign(d[0]!);
    if (sign === 0 || d.some((v) => Math.sign(v) !== sign || Math.abs(v) < 1e-9)) continue;
    const fit = leastSquares(pts.map(([x]) => [x, 1]), d.map((v) => Math.log(Math.abs(v))));
    if (!fit) continue;
    const [k, lnA] = fit as [number, number];
    const a = sign * Math.exp(lnA);
    let sum = 0;
    for (const [x, y] of pts) sum += (a * Math.exp(k * x) + asym - y) ** 2;
    const rms = Math.sqrt(sum / pts.length);
    if (!best || rms < best.rms) best = { a, k, c: asym, rms };
  }
  if (!best || Math.abs(best.k) < 1e-3) return [];
  const near = BASES.filter(([b]) => Math.abs(Math.log(b) - best!.k) < 0.15 * Math.max(1, Math.abs(best!.k)));
  const out: string[] = [];
  for (const [, body] of near)
    for (const g of GRIDS) out.push(joinTerms([[snap(best.a, g), body], [snap(best.c, g), ""]]));
  return out;
}

function sineCandidates(pts: Vec2[]): string[] {
  const xs = pts.map((p) => p[0]);
  const span = Math.max(...xs) - Math.min(...xs);
  const ys = pts.map((p) => p[1]);
  const fitAt = (w: number) => {
    const c = leastSquares(pts.map(([x]) => [Math.sin(w * x), Math.cos(w * x), 1]), ys);
    if (!c) return null;
    let sum = 0;
    pts.forEach(([x, y]) => (sum += (c[0]! * Math.sin(w * x) + c[1]! * Math.cos(w * x) + c[2]! - y) ** 2));
    return { c, rms: Math.sqrt(sum / pts.length) };
  };
  // At least three quarters of a period must be visible, or a parabola explains it as well.
  const wMin = (1.5 * Math.PI) / span;
  const wMax = (2 * Math.PI * pts.length) / (4 * span);
  let bestW = 0;
  let bestRms = Infinity;
  for (let i = 0; i <= 300; i++) {
    const w = wMin * (wMax / wMin) ** (i / 300);
    const f = fitAt(w);
    if (f && f.rms < bestRms) [bestW, bestRms] = [w, f.rms];
  }
  if (!bestW) return [];
  // Refine around the best scan value.
  let [a, b] = [bestW * 0.97, bestW * 1.03];
  for (let i = 0; i < 40; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if ((fitAt(m1)?.rms ?? Infinity) < (fitAt(m2)?.rms ?? Infinity)) b = m2;
    else a = m1;
  }
  const w = (a + b) / 2;
  const f = fitAt(w);
  if (!f) return [];
  const [s, c, d] = f.c as [number, number, number];
  const amp = Math.hypot(s, c);
  const phase = Math.atan2(c, s);
  const out: string[] = [];
  for (const g of GRIDS) {
    const A = snap(amp, g);
    const D = snap(d, g);
    const ws = [`${fmt(snap(w, g))}*x`, `${fmt(snap(w / Math.PI, g))}*pi*x`].map((t) => t.replace(/^1\*/, ""));
    const quarter = Math.round(phase / (Math.PI / 4));
    const ps = [quarter === 0 ? "" : ` ${quarter < 0 ? "-" : "+"} ${Math.abs(quarter) === 1 ? "" : `${Math.abs(quarter)}*`}pi/4`, phase === 0 ? "" : ` ${phase < 0 ? "-" : "+"} ${fmt(Math.abs(snap(phase, g)))}`];
    for (const wt of ws)
      for (const pt of ps) {
        if (A === 0 || /^0\*/.test(wt)) continue;
        out.push(joinTerms([[A, `sin(${wt}${pt.replace(/ [+-] 0$/, "")})`], [D, ""]]));
      }
  }
  return out;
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
  const families: [CurveFamily, () => string[]][] = [
    ["line", () => polyCandidates(pts, 1)],
    ["parabola", () => polyCandidates(pts, 2)],
    ["exponential", () => expCandidates(pts, height)],
    ["sine", () => sineCandidates(pts)],
  ];
  for (const [family, candidates] of families) {
    for (const expr of candidates()) {
      const e = errors(expr, pts, height);
      if (e && e.rms <= rmsTol && e.max <= maxTol) return { family, expr, error: Number(e.rms.toFixed(4)), domain };
    }
  }
  return null;
}
