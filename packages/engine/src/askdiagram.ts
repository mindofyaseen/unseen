import type { TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { curvesOf, pointGroups, roundTo, speakNumber, speakOn, speakPlace, type Curve, type Fn1 } from "./analysis";
import { solveCircuit, speakQuantity } from "./circuit";
import { withDigits } from "./numbers";
import { letterName, measurePolygon, withArticle } from "./shapes";

/**
 * Ask the diagram (ADR-029): exact answers to common questions, computed by the engine from the
 * diagram itself, never guessed by a model. Covers functions (value, slope, roots, intercepts,
 * highest and lowest points, where two curves meet), circuits (current, voltage, power, total
 * current and resistance) and shapes (angles, sides, area, perimeter, kind of shape).
 *
 * Returns null when the question is not one of these, so the caller can ask the grounded tutor.
 */

export interface ExactAnswer {
  /** The spoken answer. */
  say: string;
  /** Where to move the sound cursor, or null. */
  focus: { id: string; at: Vec2 } | null;
  /** Which calculation answered, for tests and logs (never the question). */
  kind: string;
}

export interface AskOptions {
  params?: Readonly<Record<string, number>>;
  cursor?: Vec2 | null;
}

/** Lower case, number words to digits, "minus 2" and "negative 2" to "-2", "x = 2" to "x equals 2". */
export function normalizeQuestion(text: string): string {
  return withDigits(text.toLowerCase().replace(/[?!;]|,(?!\d{3})/g, " ").replace(/=/g, " equals "))
    .replace(/\b(minus|negative)\s+(?=\d)/g, "-")
    .trim();
}

const has = (q: string, re: RegExp) => re.test(q);
const NUM = String.raw`(-?\d+(?:\.\d+)?)`;

/** The x the question asks about ("at x equals 2", "when x is -1", "f(3)"), or the cursor for "here". */
function askedX(q: string, cursor?: Vec2 | null): number | null {
  const m =
    q.match(new RegExp(String.raw`\bx\s+(?:equals|is|of)?\s*${NUM}`)) ??
    q.match(new RegExp(String.raw`\b(?:f|y)\s*\(\s*${NUM}\s*\)`)) ??
    q.match(new RegExp(String.raw`\bat\s+${NUM}\b`));
  if (m) return Number(m[1]);
  if (cursor && has(q, /\b(here|this point|where i am|at the cursor|right now)\b/)) return cursor[0];
  return null;
}

// ------------------------------------------------------------------ functions

/** The function the question names by a word of its label ("the tangent line"), else the first. */
function pickFunction(fns: Curve[], q: string): Curve {
  const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !["curve", "equals", "with", "slope", "line"].includes(w));
  return fns.find((fn) => words(fn.label).some((w) => q.includes(w))) ?? fns[0]!;
}

function slopeAt(f: Fn1, x: number, span: number): number {
  const h = Math.max(1e-6, span * 1e-6);
  return (f(x + h) - f(x - h)) / (2 * h);
}

const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

function answerFunction(doc: TactileDoc, q: string, opts: AskOptions): ExactAnswer | null {
  const { space } = doc;
  const fns = curvesOf(doc, opts.params);
  // With a curve the engine cannot read, "the curve" may be that one: the tutor answers.
  if (!fns.length || fns.length < doc.elements.filter((e) => e.type === "function").length) return null;
  const fn = pickFunction(fns, q);
  const across = (v: number) => speakOn(v, space.x);
  const up = (v: number) => speakOn(v, space.y);
  const point = (id: string, at: Vec2) => ({ id, at: [roundTo(at[0], 6), roundTo(at[1], 6)] as Vec2 });
  /** The key points of some kinds on this curve, the same ones L visits. */
  const found = (on: string | null, ...kinds: string[]) => pointGroups(doc, opts.params).filter((g) => kinds.includes(g.points[0]!.kind) && (on === null || g.points[0]!.on!.includes(on)));
  /** A few places by name, of many the first and the last. */
  const places = (names: string[]) => (names.length <= 8 ? list(names) : `${names[0]} first and at ${names.at(-1)} last`);
  const x = askedX(q, opts.cursor);

  if (has(q, /\b(slope|gradient|steep|steepness|rate of change|derivative)\b/)) {
    if (x === null) return null;
    const m = slopeAt(fn.f, x, space.x.max - space.x.min);
    if (!Number.isFinite(m)) return { say: `The slope is not defined at x equals ${across(x)}.`, focus: null, kind: "function.slope" };
    const trend = Math.abs(m) < 1e-9 ? "It is flat there." : m > 0 ? "The curve is going up there." : "The curve is going down there.";
    return { say: `The slope at x equals ${across(x)} is ${speakNumber(m)}. ${trend}`, focus: point(`${fn.id}-at`, [x, fn.f(x)]), kind: "function.slope" };
  }

  if (fns.length > 1 && has(q, /\b(meet|meets|intersect|intersection|intersections|cross each other|touch)\b/)) {
    const groups = found(null, "intersection");
    if (!groups.length) return { say: `${fns.length === 2 ? `${fns[0]!.label} and ${fns[1]!.label}` : "The curves"} do not meet in this view.`, focus: null, kind: "function.intersections" };
    const first = groups[0]!.points[0]!;
    const plain = fns.length === 2 && !groups[0]!.stretch;
    const say = plain ? `They meet at ${places(groups[0]!.points.map((p) => speakPlace(p.at, space)))}.` : `${groups.flatMap((g) => g.points.map((p) => p.say)).slice(0, 8).join(". ")}.`;
    return { say, focus: point(first.id, first.at), kind: "function.intersections" };
  }

  if (has(q, /\b(y intercept|y-intercept|cross(es)? the y axis|crosses y|meet(s)? the y axis)\b/)) {
    if (fn.a > 0 || fn.b < 0 || !Number.isFinite(fn.f(0))) return { say: "The curve does not cross the y axis in this view.", focus: null, kind: "function.yintercept" };
    const y0 = fn.f(0);
    return { say: `It crosses the y axis at y equals ${up(y0)}.`, focus: point(`${fn.id}-yint`, [0, y0]), kind: "function.yintercept" };
  }

  if (has(q, /\b(roots?|zeros?|zeroes|x intercepts?|x-intercepts?|cross(es)? the x axis|crosses zero|cross zero|equal to 0|equals 0|solutions?)\b/)) {
    const [group] = found(fn.id, "root");
    if (!group) return { say: "The curve does not cross the x axis in this view.", focus: null, kind: "function.roots" };
    const { points, stretch } = group;
    const times = points.length === 1 ? "once" : `${points.length} times`;
    const say = stretch ? `${points.map((p) => p.say).join(". ")}.` : `It crosses the x axis ${times}, at x equals ${places(points.map((p) => across(p.at[0])))}.`;
    return { say, focus: point(points[0]!.id, points[0]!.at), kind: "function.roots" };
  }

  const wantMax = has(q, /\b(highest|maximum|max|peak|top)\b/);
  const wantMin = has(q, /\b(lowest|minimum|min|bottom)\b/);
  const wantVertex = has(q, /\b(vertex|turning points?|stationary points?)\b/);
  if (wantMax || wantMin || wantVertex) {
    const extrema = found(fn.id, "vertex", "min", "max").flatMap((g) => g.points);
    /** A vertex is a peak when the curve is lower on both sides of it. */
    const isPeak = (p: (typeof extrema)[number]) => (p.kind === "vertex" ? fn.f(p.at[0] - (fn.b - fn.a) * 1e-3) < p.at[1] : p.kind === "max");
    const pick = extrema.filter((p) => wantMax === wantMin || isPeak(p) === wantMax);
    const what = wantMax && !wantMin ? "highest point" : wantMin && !wantMax ? "lowest point" : "turning point";
    if (!pick.length) return { say: `The curve has no ${what} in this view; it keeps going toward the edge.`, focus: null, kind: "function.extrema" };
    const say =
      pick.length === 1
        ? `The ${extrema.length === 1 ? "vertex, the " : ""}${what} is at ${speakPlace(pick[0]!.at, space)}.`
        : pick.length <= 8
          ? `There are ${pick.length}: ${list(pick.map((p) => `${isPeak(p) ? "a peak" : "a lowest point"} at ${speakPlace(p.at, space)}`))}.`
          : `There are ${pick.length}, at ${places(pick.map((p) => speakPlace(p.at, space)))}.`;
    return { say, focus: point(pick[0]!.id, pick[0]!.at), kind: "function.extrema" };
  }

  if (x !== null && has(q, /\b(value|what is y|y equals|y is|how high|height|f\s*\(|y\s*\(|output|equal)\b/)) {
    const y = fn.f(x);
    if (!Number.isFinite(y)) return { say: `The curve is not defined at x equals ${across(x)}.`, focus: null, kind: "function.value" };
    return { say: `At x equals ${across(x)}, y is ${up(y)}.`, focus: point(`${fn.id}-at`, [x, y]), kind: "function.value" };
  }
  return null;
}

// ------------------------------------------------------------------- circuits

/** Where a name ends in a question, the last time it stands there as a word of its own; -1 when it does not. "A" is not in "what". */
function lastNamed(q: string, name: string): number {
  const word = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const last = word ? [...q.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, "gu"))].pop() : undefined;
  return last ? last.index + last[0].length : -1;
}

const speakWatts = (w: number) => (Math.abs(w) < 1 && w !== 0 ? `${speakNumber(w * 1000)} milliwatts` : `${speakNumber(w)} watts`);

function answerCircuit(doc: TactileDoc, q: string): ExactAnswer | null {
  const edges = doc.elements.filter((e) => e.type === "edge" && e.component);
  if (!edges.length) return null;
  const solution = solveCircuit(doc);
  if (!solution.ok) return null;
  const atOf = (id: string): Vec2 | null => {
    const el = doc.elements.find((e) => e.id === id);
    if (!el || el.type !== "edge") return null;
    const a = doc.elements.find((e) => e.id === el.from);
    const b = doc.elements.find((e) => e.id === el.to);
    if (!a || !b || a.type !== "node" || b.type !== "node") return null;
    return [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
  };
  const batteries = solution.components.filter((c) => c.component === "battery");

  // A component the question names: by id or label ("R2", "resistor 2", "the bulb").
  const named = solution.components.find((c) => {
    const el = doc.elements.find((e) => e.id === c.id);
    const spoken = q.replace(/\bresistor (\d+)\b/g, "r$1").replace(/\br (\d+)\b/g, "r$1");
    const isOnly = solution.components.filter((d) => d.component === c.component).length === 1;
    return [c.id, el?.label ?? ""].some((n) => lastNamed(spoken, n) >= 0) || (c.component !== "wire" && c.component !== "battery" && isOnly && lastNamed(q, `the ${c.component}`) >= 0);
  });
  const nameOf = (id: string) => {
    const el = doc.elements.find((e) => e.id === id);
    return el?.label ?? id;
  };
  const focusOn = (id: string) => {
    const at = atOf(id);
    return at ? { id: `${id}-i`, at } : null;
  };

  if (has(q, /\b(total|equivalent|overall|whole circuit)\b.*\bresistance\b|\bresistance of the (whole )?circuit\b/)) {
    if (batteries.length !== 1 || solution.supplyAmps === 0) return null;
    const ohms = Math.abs(batteries[0]!.volts / solution.supplyAmps);
    return { say: `The total resistance is ${speakNumber(ohms)} ohms.`, focus: null, kind: "circuit.resistance" };
  }
  if (has(q, /\bpower\b/) && named && named.component !== "wire") {
    const w = Math.abs(named.volts * named.amps);
    return { say: `${nameOf(named.id)} uses ${speakWatts(w)}.`, focus: focusOn(named.id), kind: "circuit.power" };
  }
  if (has(q, /\b(current|amps?|amperes?|flows?)\b/)) {
    if (named && named.component !== "battery") return { say: `The current through ${nameOf(named.id)} is ${speakQuantity(Math.abs(named.amps), "amp")}.`, focus: focusOn(named.id), kind: "circuit.current" };
    if (named || has(q, /\b(total|battery|supply|supplied|whole circuit|from the)\b/) || solution.components.filter((c) => c.component !== "battery" && c.component !== "wire").length <= 1) {
      return { say: `The battery supplies ${speakQuantity(Math.abs(solution.supplyAmps), "amp")} in total.`, focus: batteries[0] ? focusOn(batteries[0].id) : null, kind: "circuit.supply" };
    }
    return null;
  }
  if (has(q, /\b(voltage|volts?|potential difference|pd)\b/)) {
    if (named) return { say: `The voltage across ${nameOf(named.id)} is ${speakQuantity(Math.abs(named.volts), "volt")}.`, focus: focusOn(named.id), kind: "circuit.voltage" };
    // The place comes last: "what is a voltage at b" asks about B.
    const at = (e: { id: string; label?: string }) => Math.max(lastNamed(q, e.label ?? ""), lastNamed(q, e.id));
    const node = doc.elements.flatMap((e) => (e.type === "node" && at(e) >= 0 ? [e] : [])).sort((e, f) => at(f) - at(e) || (f.label ?? "").length - (e.label ?? "").length)[0];
    if (node) {
      const volts = solution.nodeVolts[node.id];
      const where = volts === undefined ? "not connected to the battery." : `at ${speakQuantity(volts, "volt")}, measured from the battery's negative side.`;
      return { say: `${node.label ?? node.id} is ${where}`, focus: { id: `${node.id}-v`, at: node.at }, kind: "circuit.node" };
    }
    return null;
  }
  return null;
}

// --------------------------------------------------------------------- shapes

function answerShape(doc: TactileDoc, q: string): ExactAnswer | null {
  const poly = doc.elements.find((e) => e.type === "polygon");
  if (!poly || poly.type !== "polygon") return null;
  const pts = poly.points;
  const n = pts.length;
  const m = measurePolygon(pts);
  const corner = (i: number) => ({ id: `${poly.id}-c${i + 1}`, at: pts[i]! });
  const deg = (a: number) => `${speakNumber(roundTo(a, 1))} degrees`;
  const len = (s: number) => speakNumber(roundTo(s, 2));

  const angle = q.match(/\bangle\s+(?:at\s+)?(?:corner\s+)?([a-z])\b/) ?? q.match(/\bcorner\s+([a-z])\b/);
  if (angle && has(q, /\bangle\b/)) {
    const i = angle[1]!.charCodeAt(0) - 97;
    if (i < 0 || i >= n) return null;
    return { say: `Angle ${letterName(i)} is ${deg(m.angles[i]!)}.`, focus: corner(i), kind: "shape.angle" };
  }
  if (has(q, /\bright angle\b/)) {
    const i = m.angles.findIndex((a) => Math.abs(a - 90) < 0.5);
    return i < 0 ? { say: "There is no right angle in this shape.", focus: null, kind: "shape.rightangle" } : { say: `The right angle is at corner ${letterName(i)}.`, focus: corner(i), kind: "shape.rightangle" };
  }
  const side = q.match(/\b(?:side|length of|how long is)\s+([a-z])\s?([a-z])\b/);
  if (side) {
    const [i, j] = [side[1]!.charCodeAt(0) - 97, side[2]!.charCodeAt(0) - 97];
    const k = (i + 1) % n === j ? i : (j + 1) % n === i ? j : -1;
    if (k < 0) return null;
    return { say: `Side ${letterName(k)}${letterName((k + 1) % n)} is ${len(m.sides[k]!)} long.`, focus: corner(k), kind: "shape.side" };
  }
  if (has(q, /\b(longest side|hypotenuse|shortest side)\b/)) {
    const longest = !has(q, /\bshortest\b/);
    const k = m.sides.reduce((best, s, i) => ((longest ? s > m.sides[best]! : s < m.sides[best]!) ? i : best), 0);
    return { say: `The ${longest ? "longest" : "shortest"} side is ${letterName(k)}${letterName((k + 1) % n)}, ${len(m.sides[k]!)} long.`, focus: corner(k), kind: "shape.side" };
  }
  if (has(q, /\barea\b/)) return { say: `The area is ${len(m.area)} square units.`, focus: null, kind: "shape.area" };
  if (has(q, /\bperimeter\b/)) return { say: `The perimeter is ${len(m.perimeter)}.`, focus: null, kind: "shape.perimeter" };
  if (has(q, /\bhow many (sides|corners|angles|vertices)\b/)) return { say: `It has ${n} sides and ${n} corners.`, focus: null, kind: "shape.count" };
  if (has(q, /\b(what|which) (kind of |type of )?shape\b|\bwhat is (this|it)\b/)) return { say: `It is ${withArticle(m.kind)}.`, focus: null, kind: "shape.kind" };
  if (has(q, /\b(all the )?angles\b/)) return { say: `The angles are ${list(m.angles.map((a, i) => `${letterName(i)} ${deg(a)}`))}.`, focus: null, kind: "shape.angles" };
  return null;
}

/** An exact answer computed from the diagram, or null when the question is not one the engine can answer. */
export function answerExactly(doc: TactileDoc, question: string, opts: AskOptions = {}): ExactAnswer | null {
  const q = normalizeQuestion(question);
  if (!q) return null;
  try {
    return answerFunction(doc, q, opts) ?? answerCircuit(doc, q) ?? answerShape(doc, q);
  } catch {
    // A diagram the engine cannot evaluate: let the tutor answer instead.
    return null;
  }
}
