import type { Landmark, LandmarkKind, Param, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { compileExpr, type Scope } from "./expr";

/**
 * Deterministic numeric analysis of function graphs: sampling, roots, extrema and intersections.
 * The engine uses it to navigate, and the AI verifier uses it to recompute landmarks instead of
 * trusting a model's coordinates.
 */

export type Fn1 = (x: number) => number;

export function paramScope(params: readonly Param[], overrides: Readonly<Record<string, number>> = {}): Scope {
  const scope: Record<string, number> = {};
  for (const p of params) scope[p.id] = p.value;
  return { ...scope, ...overrides };
}

/** Build y = f(x) for a function element. Unknown names evaluate to NaN. */
export function functionOf(expr: string, scope: Scope): Fn1 {
  const compiled = compileExpr(expr);
  const vars: Record<string, number> = { ...scope };
  return (x: number) => {
    vars.x = x;
    return compiled(vars);
  };
}

export function sample(f: Fn1, a: number, b: number, n: number): Vec2[] {
  const out: Vec2[] = [];
  const step = (b - a) / (n - 1);
  for (let i = 0; i < n; i++) {
    const x = i === n - 1 ? b : a + i * step;
    out.push([x, f(x)]);
  }
  return out;
}

const isFiniteNumber = (v: number) => Number.isFinite(v);

function bisect(f: Fn1, lo: number, hi: number, iterations = 80): number {
  let flo = f(lo);
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm === 0) return mid;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** Golden-section search for the extremum of f on [lo, hi]. */
function goldenExtremum(f: Fn1, lo: number, hi: number, kind: "min" | "max", iterations = 100): number {
  const g = (x: number) => (kind === "min" ? f(x) : -f(x));
  const r = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  for (let i = 0; i < iterations; i++) {
    if (g(c) < g(d)) b = d;
    else a = c;
    c = b - r * (b - a);
    d = a + r * (b - a);
  }
  return (a + b) / 2;
}

function dedupe(values: number[], tolerance: number): number[] {
  const sorted = [...values].sort((p, q) => p - q);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]!) > tolerance) out.push(v);
  }
  return out;
}

export interface AnalysisOptions {
  /** Number of samples across the interval. */
  samples?: number;
  /** Scale used to decide what counts as zero (usually the visible y range). */
  yScale?: number;
}

/** Real roots of f on [a, b], including touching roots such as x^2 at 0. */
export function findRoots(f: Fn1, a: number, b: number, options: AnalysisOptions = {}): number[] {
  const n = options.samples ?? 2001;
  const yScale = options.yScale ?? 1;
  const tolerance = 1e-9 * Math.max(1, yScale);
  const xTol = ((b - a) / n) * 0.5;
  const pts = sample(f, a, b, n);
  const roots: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]!;
    if (!isFiniteNumber(y)) continue;
    if (Math.abs(y) <= tolerance) {
      roots.push(x);
      continue;
    }
    const next = pts[i + 1];
    if (!next || !isFiniteNumber(next[1])) continue;
    if (Math.sign(y) !== Math.sign(next[1]) && next[1] !== 0) {
      const root = bisect(f, x, next[0]);
      // Reject sign flips across a pole (tan, 1/x): a real root has a tiny value there.
      if (Math.abs(f(root)) <= 1e-6 * Math.max(1, yScale)) roots.push(root);
    }
  }

  // Touching roots: a local extremum of |f| that reaches zero without a sign change.
  for (const x of findExtremaX(f, a, b, { samples: n })) {
    if (Math.abs(f(x.x)) <= 1e-6 * Math.max(1, yScale)) roots.push(x.x);
  }
  return dedupe(roots, xTol * 2);
}

interface ExtremumX {
  x: number;
  kind: "min" | "max";
}

function findExtremaX(f: Fn1, a: number, b: number, options: AnalysisOptions = {}): ExtremumX[] {
  const n = options.samples ?? 2001;
  const pts = sample(f, a, b, n);
  const out: ExtremumX[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const y0 = pts[i - 1]![1];
    const y1 = pts[i]![1];
    const y2 = pts[i + 1]![1];
    if (![y0, y1, y2].every(isFiniteNumber)) continue;
    const kind = y1 <= y0 && y1 < y2 ? "min" : y1 >= y0 && y1 > y2 ? "max" : null;
    if (!kind) continue;
    out.push({ x: goldenExtremum(f, pts[i - 1]![0], pts[i + 1]![0], kind), kind });
  }
  return out;
}

/** Local minima and maxima strictly inside (a, b). */
export function findExtrema(f: Fn1, a: number, b: number, options: AnalysisOptions = {}): { at: Vec2; kind: "min" | "max" }[] {
  const xTol = (b - a) / (options.samples ?? 2001);
  const found = findExtremaX(f, a, b, options);
  const out: { at: Vec2; kind: "min" | "max" }[] = [];
  for (const e of found) {
    if (out.some((o) => Math.abs(o.at[0] - e.x) <= xTol * 2)) continue;
    out.push({ at: [e.x, f(e.x)], kind: e.kind });
  }
  return out;
}

/** Points where f and g meet on [a, b]. */
export function findIntersections(f: Fn1, g: Fn1, a: number, b: number, options: AnalysisOptions = {}): Vec2[] {
  return findRoots((x) => f(x) - g(x), a, b, options).map((x) => [x, f(x)] as Vec2);
}

/** Round for speech and display: at most `digits` decimals, no "-0". */
export function roundTo(value: number, digits = 2): number {
  const p = 10 ** digits;
  const r = Math.round(value * p) / p;
  return Object.is(r, -0) ? 0 : r;
}

/** "2, minus 1" style coordinates for speech. */
export function speakNumber(value: number, digits = 2): string {
  const r = roundTo(value, digits);
  return r < 0 ? `minus ${Math.abs(r)}` : String(r);
}

export function speakPoint([x, y]: Vec2, digits = 2): string {
  return `${speakNumber(x, digits)}, ${speakNumber(y, digits)}`;
}

/**
 * Recompute every landmark of the document's function elements from the math alone:
 * roots, extrema (a single extremum is called the vertex), y intercepts and pairwise intersections.
 * Only landmarks inside the visible space are returned.
 */
export function deriveFunctionLandmarks(
  doc: Pick<TactileDoc, "elements" | "params" | "space">,
  overrides: Readonly<Record<string, number>> = {},
): Landmark[] {
  const scope = paramScope(doc.params, overrides);
  const { x, y } = doc.space;
  const yScale = y.max - y.min;
  const inView = ([px, py]: Vec2) => px >= x.min && px <= x.max && py >= y.min && py <= y.max;
  const fns = doc.elements
    .filter((el) => el.type === "function")
    .map((el) => {
      const [a, b] = el.domain ?? [x.min, x.max];
      return { id: el.id, label: el.label ?? el.id, f: functionOf(el.expr, scope), a: Math.max(a, x.min), b: Math.min(b, x.max) };
    });

  const landmarks: Landmark[] = [];
  const add = (id: string, kind: LandmarkKind, at: Vec2, on: string[], say: string) => {
    const rounded: Vec2 = [roundTo(at[0], 6), roundTo(at[1], 6)];
    if (inView(rounded)) landmarks.push({ id, kind, at: rounded, on, say });
  };

  for (const fn of fns) {
    const roots = findRoots(fn.f, fn.a, fn.b, { yScale });
    roots.forEach((r, i) => add(`${fn.id}-root${i + 1}`, "root", [r, 0], [fn.id], `Root at x equals ${speakNumber(r)}`));

    const extrema = findExtrema(fn.f, fn.a, fn.b, { yScale });
    if (extrema.length === 1) {
      const e = extrema[0]!;
      add(`${fn.id}-vertex`, "vertex", e.at, [fn.id], `Vertex at ${speakPoint(e.at)}`);
    } else {
      extrema.forEach((e, i) =>
        add(`${fn.id}-${e.kind}${i + 1}`, e.kind, e.at, [fn.id], `${e.kind === "max" ? "Peak" : "Lowest point"} at ${speakPoint(e.at)}`),
      );
    }

    if (fn.a <= 0 && 0 <= fn.b) {
      const y0 = fn.f(0);
      if (Number.isFinite(y0)) add(`${fn.id}-yint`, "intercept", [0, y0], [fn.id], `Crosses the y axis at ${speakNumber(y0)}`);
    }
  }

  for (let i = 0; i < fns.length; i++) {
    for (let j = i + 1; j < fns.length; j++) {
      const p = fns[i]!;
      const q = fns[j]!;
      const a = Math.max(p.a, q.a);
      const b = Math.min(p.b, q.b);
      if (a >= b) continue;
      findIntersections(p.f, q.f, a, b, { yScale }).forEach((pt, k) =>
        add(`${p.id}-${q.id}-x${k + 1}`, "intersection", pt, [p.id, q.id], `${p.label} meets ${q.label} at ${speakPoint(pt)}`),
      );
    }
  }
  return landmarks;
}
