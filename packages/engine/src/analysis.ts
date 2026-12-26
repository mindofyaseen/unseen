import type { Landmark, LandmarkKind, Param, Space, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { compileExpr, tryCompileExpr, type CompiledExpr, type Scope } from "./expr";
import { normalizedDistance } from "./sonify";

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
  return withScope(compileExpr(expr), scope);
}

function withScope(compiled: CompiledExpr, scope: Scope): Fn1 {
  const vars: Record<string, number> = { ...scope };
  return (x: number) => {
    vars.x = x;
    return compiled(vars);
  };
}

export function sample(f: Fn1, a: number, b: number, n: number): Vec2[] {
  const { x, y } = sweep(f, a, b, n);
  return Array.from(x, (v, i): Vec2 => [v, y[i]!]);
}

/** A curve read once at evenly spaced points, so roots, turning points and crossings share the work. */
interface Sweep {
  f: Fn1;
  x: Float64Array;
  y: Float64Array;
}

const SAMPLES = 2001;

function sweep(f: Fn1, a: number, b: number, n = SAMPLES): Sweep {
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const step = (b - a) / (n - 1);
  for (let i = 0; i < n; i++) {
    x[i] = i === n - 1 ? b : a + i * step;
    y[i] = f(x[i]!);
  }
  return { f, x, y };
}

/** The place between lo and hi where `test` changes from its answer at lo. */
function boundary(test: (x: number) => boolean, lo: number, hi: number, iterations = 80): number {
  const at = test(lo);
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if (test(mid) === at) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Golden-section search for the extremum of f on [lo, hi]. */
function goldenExtremum(f: Fn1, lo: number, hi: number, kind: "min" | "max", iterations = 80): number {
  const sign = kind === "min" ? 1 : -1;
  const r = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  let fc = sign * f(c);
  let fd = sign * f(d);
  for (let i = 0; i < iterations; i++) {
    if (fc < fd) {
      [b, d, fd] = [d, c, fc];
      c = b - r * (b - a);
      fc = sign * f(c);
    } else {
      [a, c, fc] = [c, d, fd];
      d = a + r * (b - a);
      fd = sign * f(d);
    }
  }
  return (a + b) / 2;
}

export interface AnalysisOptions {
  /** Number of samples across the interval. */
  samples?: number;
  /** Scale used to decide what counts as zero (usually the visible y range). */
  yScale?: number;
}

/** Where a curve is zero: one place, or a whole stretch of the axis. */
interface Zero {
  from: number;
  to: number;
}

/** A stretch shorter than this share of the interval is one place, to an ear and to a finger. */
const ONE_PLACE = 0.02;

function zeros({ f, x, y }: Sweep, yScale: number): Zero[] {
  const n = x.length;
  const step = (x[n - 1]! - x[0]!) / (n - 1);
  const still = 1e-9 * yScale;
  const near = 1e-6 * yScale;
  const out: Zero[] = [];
  const add = (from: number, to = from) => {
    // The same zero can show up in two neighbouring steps.
    if (out.length && from - out[out.length - 1]!.to <= step) return;
    out.push({ from, to });
  };
  for (let i = 0; i < n; i++) {
    const here = y[i]!;
    if (!Number.isFinite(here)) continue;
    if (Math.abs(here) <= still) {
      let j = i;
      while (j + 1 < n && Math.abs(y[j + 1]!) <= still) j++;
      if (i === j) add(x[i]!);
      else {
        const flat = (v: number) => Math.abs(f(v)) <= still;
        const from = i === 0 ? x[0]! : boundary(flat, x[i]!, x[i - 1]!);
        const to = j === n - 1 ? x[j]! : boundary(flat, x[j]!, x[j + 1]!);
        if (to - from > ONE_PLACE * (x[n - 1]! - x[0]!)) add(from, to);
        // Very flat where it meets the axis (x^5 at 0): one place, as exact as so flat a curve allows.
        else add(roundTo((from + to) / 2, Math.max(0, 1 + Math.ceil(-Math.log10(to - from)))));
      }
      i = j;
      continue;
    }
    const next = i + 1 < n ? y[i + 1]! : Number.NaN;
    if (Math.sign(here) * Math.sign(next) < 0) {
      const root = crossing(f, x[i]!, x[i + 1]!);
      // Reject sign flips across a pole or a jump (tan, 1/x): a real root has a tiny value there.
      if (Math.abs(f(root)) <= near) add(root);
      continue;
    }
    // A curve that touches the axis between two samples and turns back.
    const before = i > 0 ? y[i - 1]! : Number.NaN;
    if (here * before > 0 && here * next > 0 && Math.abs(here) <= Math.min(Math.abs(before), Math.abs(next)) && 2 * Math.abs(here) <= Math.max(Math.abs(before), Math.abs(next))) {
      const touch = goldenExtremum((v) => Math.abs(f(v)), x[i - 1]!, x[i + 1]!, "min");
      if (Math.abs(f(touch)) <= near) add(touch);
    }
  }
  return out;
}

const crossing = (f: Fn1, lo: number, hi: number) => {
  const side = Math.sign(f(lo));
  return boundary((v) => Math.sign(f(v)) === side, lo, hi);
};

/** Real roots of f on [a, b], including touching roots such as x^2 at 0. A stretch of zeros gives its two ends. */
export function findRoots(f: Fn1, a: number, b: number, options: AnalysisOptions = {}): number[] {
  return zeros(sweep(f, a, b, options.samples), options.yScale ?? 1).flatMap(({ from, to }) => (from === to ? [from] : [from, to]));
}

/** True when f passes through 0 between two points, false when it jumps over it (a pole, a step). */
export function crossesZero(f: Fn1, from: number, to: number, yScale: number): boolean {
  return Math.abs(f(crossing(f, from, to))) <= 1e-6 * yScale;
}

interface Turn {
  at: Vec2;
  kind: "min" | "max";
}

function turns({ f, x, y }: Sweep, yScale: number): Turn[] {
  const n = x.length;
  const still = 1e-12 * yScale;
  const out: Turn[] = [];
  for (let i = 1; i < n - 1; i++) {
    const here = y[i]!;
    // Samples of the same height are one flat stretch: a top or a bottom only when both sides agree.
    let j = i;
    while (j + 1 < n && Math.abs(y[j + 1]! - here) <= still) j++;
    const before = y[i - 1]! - here;
    const after = j + 1 < n ? y[j + 1]! - here : Number.NaN;
    if (before * after > 0 && Math.abs(before) > still) {
      const kind = before > 0 ? "min" : "max";
      const px = j - i > 1 ? (x[i]! + x[j]!) / 2 : goldenExtremum(f, x[i - 1]!, x[j + 1]!, kind);
      const py = f(px);
      // Beside a pole the search runs away from the samples: that is no turning point.
      if (Math.abs(py - here) <= 2 * Math.max(Math.abs(before), Math.abs(after))) out.push({ at: [px, py], kind });
    }
    i = j;
  }
  return out;
}

/** Local minima and maxima strictly inside (a, b). A flat top or bottom counts once, at its middle. */
export function findExtrema(f: Fn1, a: number, b: number, options: AnalysisOptions = {}): { at: Vec2; kind: "min" | "max" }[] {
  return turns(sweep(f, a, b, options.samples), options.yScale ?? 1);
}

/** Points where f and g meet on [a, b]. Where they are the same, the two ends of that stretch. */
export function findIntersections(f: Fn1, g: Fn1, a: number, b: number, options: AnalysisOptions = {}): Vec2[] {
  return findRoots((x) => f(x) - g(x), a, b, options).map((x) => [x, f(x)] as Vec2);
}

/** Round for speech and display: at most `digits` decimals, no "-0". */
export function roundTo(value: number, digits = 2): number {
  const p = 10 ** digits;
  const r = Math.round(value * p) / p;
  return Object.is(r, -0) ? 0 : r;
}

/** The size of a number as a power of ten: 0.004 is -3, 25 is 1. */
const magnitude = (size: number) => Math.floor(Math.log10(size));

/**
 * A number in words for speech: "minus 1", "0.71". With `digits` it has at most that many decimals.
 * Without, two, or two figures of a small value (0.004) that two decimals would lose.
 */
export function speakNumber(value: number, digits?: number): string {
  if (Number.isNaN(value)) return "undefined";
  let size = roundTo(Math.abs(value), digits);
  if (digits === undefined && Math.abs(size - Math.abs(value)) > 0.05 * Math.abs(value)) {
    // Below a billionth it is the rounding error of a step, not a value.
    size = Math.abs(value) < 1e-9 ? 0 : roundTo(Math.abs(value), 1 - magnitude(Math.abs(value)));
  }
  if (size === 0) return "0";
  const minus = value < 0 ? "minus " : "";
  if (size === Infinity) return `${minus}infinity`;
  if (size >= 1e12 || size < 1e-6) return `${minus}${roundTo(size / 10 ** magnitude(size))} times 10 to the power of ${speakNumber(magnitude(size))}`;
  return `${minus}${size}`;
}

export function speakPoint([x, y]: Vec2, digits?: number): string {
  return `${speakNumber(x, digits)}, ${speakNumber(y, digits)}`;
}

type Axis = Space["x"];

/** Decimals that keep seven figures of an axis: finer than any step, coarser than the error of a search. */
const placesOn = ({ min, max }: Axis) => Math.min(15, Math.max(0, 6 - magnitude(max - min)));

/** Take away the rounding error that adds up over many steps, so a step lands exactly on 0 and on the grid. */
export const tidy = (value: number, axis: Axis) => roundTo(value, placesOn(axis) + 3);

/** A place on an axis in words: two decimals, more where the whole axis is short (0 to 0.01). */
export const speakOn = (value: number, axis: Axis) => speakNumber(value, Math.max(2, 2 - magnitude(axis.max - axis.min)));

/** A point of a diagram in words: "2, minus 1". */
export const speakPlace = ([x, y]: Vec2, space: Space) => `${speakOn(x, space.x)}, ${speakOn(y, space.y)}`;

/** The last place before a jump and the first after it, or null when the curve only climbs steeply between p and q. */
function jumpBetween(f: Fn1, p: Vec2, q: Vec2): [Vec2, Vec2] | null {
  let lo = p;
  let hi = q;
  const half = Math.abs(q[1] - p[1]) / 2;
  for (let i = 0; i < 60; i++) {
    // Not the exact middle, so that a pole on a round number is not hit itself.
    const x = lo[0] + (hi[0] - lo[0]) * 0.49;
    const mid: Vec2 = [x, f(x)];
    // On the pole itself, or as close as numbers get.
    if (x <= lo[0] || x >= hi[0] || !Number.isFinite(mid[1])) break;
    const left = Math.abs(mid[1] - lo[1]);
    const right = Math.abs(hi[1] - mid[1]);
    if (Math.max(left, right) < half) return null;
    if (left > right) hi = mid;
    else lo = mid;
  }
  return [lo, hi];
}

/**
 * A curve as strokes to draw, print or feel: its points from a to b inside the visible y range. A
 * stroke ends where the curve leaves the view (exactly on the edge), is not defined or jumps, so a
 * pole or a step never becomes a line that is not there.
 */
export function curveStrokes(f: Fn1, a: number, b: number, y: Axis, n = 600): Vec2[][] {
  const strokes: Vec2[][] = [];
  let stroke: Vec2[] = [];
  let last: Vec2 | null = null;
  const end = () => {
    if (stroke.length > 1) strokes.push(stroke);
    stroke = [];
  };
  /** Follow the curve to p; the part of the way inside the view joins the stroke. */
  const go = (p: Vec2) => {
    const from = last;
    last = p;
    if (from?.[0] === p[0]) return; // the sample itself was the first place after a jump
    if (!from) {
      if (p[1] >= y.min && p[1] <= y.max) stroke.push(p);
      return;
    }
    const rise = p[1] - from[1];
    const at = (level: number): Vec2 => [from[0] + ((level - from[1]) / rise) * (p[0] - from[0]), level];
    const [first, second] = rise < 0 ? [y.max, y.min] : [y.min, y.max];
    const before = (v: number, w: number) => (rise < 0 ? v > w : v < w);
    if (before(p[1], first) || before(second, from[1])) return end();
    if (before(from[1], first)) stroke.push(at(first));
    if (before(second, p[1])) {
      stroke.push(at(second));
      end();
    } else stroke.push(p);
  };
  const steep = 0.02 * (y.max - y.min);
  for (let i = 0; i <= n; i++) {
    const x = i === n ? b : a + ((b - a) * i) / n;
    const p: Vec2 = [x, f(x)];
    if (!Number.isFinite(p[1])) {
      end();
      last = null;
      continue;
    }
    const jump: [Vec2, Vec2] | null = last && Math.abs(p[1] - last[1]) > steep ? jumpBetween(f, last, p) : null;
    if (jump) {
      go(jump[0]);
      end();
      last = null;
      go(jump[1]);
    }
    go(p);
  }
  end();
  return strokes;
}

type CurveDoc = Pick<TactileDoc, "elements" | "params" | "space">;

/** A function element of a document, ready to follow: its formula read, its domain cut to the view. */
export interface Curve {
  id: string;
  label: string;
  f: Fn1;
  a: number;
  b: number;
  /** True when a slider this curve uses is away from the value the document was written with. */
  moved: boolean;
}

/** Every curve of a document for the given slider values. A formula that cannot be read is left out. */
export function curvesOf(doc: CurveDoc, values: Readonly<Record<string, number>> = {}): Curve[] {
  const { x } = doc.space;
  const changed = new Set(doc.params.filter((p) => values[p.id] !== undefined && values[p.id] !== p.value).map((p) => p.id));
  const scope = paramScope(doc.params, values);
  const out: Curve[] = [];
  for (const el of doc.elements) {
    if (el.type !== "function") continue;
    const compiled = tryCompileExpr(el.expr);
    const a = Math.max(el.domain?.[0] ?? x.min, x.min);
    const b = Math.min(el.domain?.[1] ?? x.max, x.max);
    if (!compiled.ok || !(a < b)) continue;
    out.push({ id: el.id, label: el.label ?? el.id, f: withScope(compiled.fn, scope), a, b, moved: [...compiled.fn.variables].some((v) => changed.has(v)) });
  }
  return out;
}

/** A label short enough to be part of a sentence, cut at a word. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const word = cut.lastIndexOf(" ");
  return `${(word > max / 2 ? cut.slice(0, word) : cut).trimEnd()}...`;
}

/** An id made of a name and an ending, inside the schema's 64 characters and not taken yet. */
function freshId(name: string, ending: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const tail = `-${ending}${n > 1 ? `-${n}` : ""}`;
    const id = name.slice(0, 64 - tail.length) + tail;
    if (taken.has(id)) continue;
    taken.add(id);
    return id;
  }
}

/** The computed points of one kind on one curve or on a pair of curves, from left to right. */
export interface PointGroup {
  points: Landmark[];
  /** What they are together: "roots". */
  many: string;
  /** True when one of them is a whole stretch (a curve on the axis, two equal curves): then their number says nothing. */
  stretch: boolean;
}

/** Every root, turning point, y intercept and crossing of a document's curves inside the view, from the math alone. */
export function pointGroups(doc: CurveDoc, overrides: Readonly<Record<string, number>> = {}): PointGroup[] {
  const { space } = doc;
  const { x, y } = space;
  const yScale = y.max - y.min;
  const curves = curvesOf(doc, overrides).map((c) => ({ ...c, name: shorten(c.label, 60), sweep: sweep(c.f, c.a, c.b) }));

  const ids = new Set<string>();
  const groups: PointGroup[] = [];
  const group = (many: string, on: string[], points: { name: string; kind: LandmarkKind; at: Vec2; say: (at: Vec2) => string }[], stretch = false) => {
    const seen = points
      .map((p) => ({ ...p, at: [roundTo(p.at[0], placesOn(x)), roundTo(p.at[1], placesOn(y))] as Vec2 }))
      .filter(({ at }) => at[0] >= x.min && at[0] <= x.max && at[1] >= y.min && at[1] <= y.max)
      .map(({ name, kind, at, say }): Landmark => ({ id: freshId(on.join("-"), name, ids), kind, at, on, say: say(at) }));
    if (seen.length) groups.push({ points: seen, many, stretch });
  };
  const across = (v: number) => speakOn(v, x);
  const place = (at: Vec2) => speakPlace(at, space);

  const isStretch = ({ from, to }: Zero) => from !== to;

  for (const c of curves) {
    const on = [c.id];
    let k = 0;
    const root = (v: number, say: string) => ({ name: `root${++k}`, kind: "root" as const, at: [v, 0] as Vec2, say: () => say });
    const roots = zeros(c.sweep, yScale);
    group(
      "roots",
      on,
      roots.flatMap(({ from, to }) =>
        from === to
          ? [root(from, `Root at x equals ${across(from)}`)]
          : [root(from, `Lies on the x axis from x equals ${across(from)} to ${across(to)}`), ...(to < c.b ? [root(to, `Leaves the x axis at x equals ${across(to)}`)] : [])],
      ),
      roots.some(isStretch),
    );
    const extrema = turns(c.sweep, yScale);
    group(
      "peaks and lowest points",
      on,
      extrema.map((e, i) =>
        extrema.length === 1
          ? { name: "vertex", kind: "vertex" as const, at: e.at, say: (at: Vec2) => `Vertex at ${place(at)}` }
          : { name: `${e.kind}${i + 1}`, kind: e.kind, at: e.at, say: (at: Vec2) => `${e.kind === "max" ? "Peak" : "Lowest point"} at ${place(at)}` },
      ),
    );
    if (c.a <= 0 && 0 <= c.b) group("crossings of the y axis", on, [{ name: "yint", kind: "intercept", at: [0, c.f(0)], say: ([, v]) => `Crosses the y axis at ${speakOn(v, y)}` }]);
  }

  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      const p = curves[i]!;
      const q = curves[j]!;
      const a = Math.max(p.a, q.a);
      const b = Math.min(p.b, q.b);
      if (a >= b) continue;
      const gap = (v: number) => p.f(v) - q.f(v);
      const meets = zeros(p.a === q.a && p.b === q.b ? { f: gap, x: p.sweep.x, y: p.sweep.y.map((v, n) => v - q.sweep.y[n]!) } : sweep(gap, a, b), yScale);
      let k = 0;
      const meet = (v: number, say: (at: Vec2) => string) => ({ name: `x${++k}`, kind: "intersection" as const, at: [v, p.f(v)] as Vec2, say });
      group(
        `points where ${p.name} meets ${q.name}`,
        [p.id, q.id],
        meets.flatMap(({ from, to }) =>
          from === to
            ? [meet(from, (at) => `${p.name} meets ${q.name} at ${place(at)}`)]
            : [
                meet(from, () => `${p.name} and ${q.name} are the same from x equals ${across(from)} to ${across(to)}`),
                ...(to < b ? [meet(to, () => `${p.name} and ${q.name} part at x equals ${across(to)}`)] : []),
              ],
        ),
        meets.some(isStretch),
      );
    }
  }
  return groups;
}

/** The most computed key points a diagram gets (the schema takes 200 with the author's). */
const MAX_POINTS = 120;
/** The most points of one kind a student can step through. More are named by the first and the last: 319 stops help nobody. */
const MAX_OF_A_KIND = 40;

/** The computed points a student is told, with the largest groups named by their ends when there are too many. */
function told(groups: readonly PointGroup[], space: Space): Landmark[] {
  const ends = ({ points, many, ...rest }: PointGroup): PointGroup => {
    const end = (which: "First" | "Last", lm: Landmark): Landmark => ({
      ...lm,
      say: `${which} of ${points.length} ${many}, at ${lm.kind === "root" ? `x equals ${speakOn(lm.at[0], space.x)}` : speakPlace(lm.at, space)}`,
    });
    return { ...rest, many, points: [end("First", points[0]!), end("Last", points[points.length - 1]!)] };
  };
  const list = groups.map((g) => (g.points.length > MAX_OF_A_KIND ? ends(g) : g));
  while (list.reduce((sum, g) => sum + g.points.length, 0) > MAX_POINTS) {
    const largest = list.reduce((p, q) => (q.points.length > p.points.length ? q : p));
    if (largest.points.length <= 2) break;
    list[list.indexOf(largest)] = ends(largest);
  }
  return list.flatMap((g) => g.points).slice(0, MAX_POINTS);
}

/**
 * Recompute every landmark of the document's function elements from the math alone:
 * roots, extrema (a single extremum is called the vertex), y intercepts and pairwise intersections.
 * Only landmarks inside the visible space are returned.
 */
export function deriveFunctionLandmarks(doc: CurveDoc, overrides: Readonly<Record<string, number>> = {}): Landmark[] {
  return told(pointGroups(doc, overrides), doc.space);
}

/** An author's points with computed ones added: no id twice, and never more than the schema takes. */
export function joinPoints(own: readonly Landmark[], computed: readonly Landmark[]): Landmark[] {
  const taken = new Set(own.map((lm) => lm.id));
  return [...own, ...computed.map((c) => (taken.has(c.id) ? { ...c, id: freshId(c.id, "math", taken) } : c))].slice(0, 200);
}

/** Left to right, then bottom to top: the order key points are visited in. */
const visitingOrder = (p: Landmark, q: Landmark) => p.at[0] - q.at[0] || p.at[1] - q.at[1];

/** Two key points closer than this share of the plot are the same place. */
const SAME_PLACE = 0.005;

/** Points in visiting order, grouped by place: one stop can hold several facts (a root that is also the vertex). */
export function byPlace(points: readonly Landmark[], space: Space): Landmark[][] {
  const out: Landmark[][] = [];
  for (const lm of [...points].sort(visitingOrder)) {
    const here = out.find(([first]) => normalizedDistance(first!.at, lm.at, space) <= SAME_PLACE);
    if (here) here.push(lm);
    else out.push([lm]);
  }
  return out;
}

/** The kinds the math decides: a claim of one of these on a readable curve is either found or wrong. */
const COMPUTED: ReadonlySet<LandmarkKind> = new Set(["root", "vertex", "min", "max", "intercept", "intersection"]);

/** A turning point has three names: the only one of a curve is its vertex, others are a lowest point or a peak. */
export const sameKind = (a: string, b: string) => a === b || (/^(vertex|min|max)$/.test(a) && /^(vertex|min|max)$/.test(b));

/** The claims of a document that the math can judge: a root, turning point or crossing on curves it can read. */
export function judgedLandmarks(doc: CurveDoc & Pick<TactileDoc, "landmarks">): Landmark[] {
  const readable = new Set(curvesOf(doc).map((c) => c.id));
  const functions = new Set(doc.elements.flatMap((el) => (el.type === "function" ? [el.id] : [])));
  return doc.landmarks.filter((lm) => COMPUTED.has(lm.kind) && lm.on?.some((id) => functions.has(id)) && lm.on.every((id) => !functions.has(id) || readable.has(id)));
}

/**
 * The key points of a diagram for the given slider values, in the order they are visited. The ear and
 * the finger get the same answer: the Explorer speaks this list and the tactile page prints it.
 *
 * Roots, turning points and crossings are computed, so they follow the sliders and a wrong claim never
 * survives. A point the author put on a curve keeps the author's words while its curve is the one they
 * wrote about. Once a slider has changed the curve, the point keeps its x, moves with the curve and is
 * described by its new position.
 */
export function keyPoints(doc: CurveDoc & Pick<TactileDoc, "landmarks">, values: Readonly<Record<string, number>> = {}): Landmark[] {
  const { space } = doc;
  const curves = new Map(curvesOf(doc, values).map((c) => [c.id, c]));
  if (curves.size === 0) return [...doc.landmarks].sort(visitingOrder);
  const groups = pointGroups(doc, values);
  const samePlace = (p: Landmark, q: Landmark) => normalizedDistance(p.at, q.at, space) <= SAME_PLACE && !!p.on?.some((id) => q.on?.includes(id));
  const isIn = (list: readonly PointGroup[], lm: Landmark, anyKind = false) => list.some((g) => g.points.some((c) => samePlace(c, lm) && (anyKind || sameKind(c.kind, lm.kind))));
  const judged = new Set(judgedLandmarks(doc));
  let written: PointGroup[] | null = null; // the computed points for the values the author used

  const out: Landmark[] = [];
  for (const lm of doc.landmarks) {
    const moved = lm.on?.map((id) => curves.get(id)).find((c) => c?.moved);
    if (!moved) {
      if (!judged.has(lm) || isIn(groups, lm)) out.push(lm);
    } else if (!judged.has(lm)) {
      written ??= pointGroups(doc);
      if (isIn(written, lm, true)) continue; // it named a root or a crossing, which is computed again
      const at: Vec2 = [lm.at[0], roundTo(moved.f(lm.at[0]), placesOn(space.y))];
      const inView = at[0] >= moved.a && at[0] <= moved.b && at[1] >= space.y.min && at[1] <= space.y.max;
      if (inView) out.push({ ...lm, at, say: `At x ${speakOn(at[0], space.x)}, y ${speakOn(at[1], space.y)}` });
    }
  }
  const added: Landmark[] = [];
  for (const c of told(groups, space)) {
    const here = out.filter((lm) => samePlace(lm, c));
    if (here.some((lm) => sameKind(lm.kind, c.kind))) continue;
    // The author's words for a point the math finds too: their words, its kind.
    const named = here.find((lm) => lm.kind === "custom");
    if (named) out[out.indexOf(named)] = { ...named, kind: c.kind };
    else added.push(c);
  }
  return joinPoints(out, added).sort(visitingOrder);
}
