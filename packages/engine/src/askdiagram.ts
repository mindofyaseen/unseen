import type { TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { findExtrema, findIntersections, findRoots, functionOf, paramScope, roundTo, speakNumber, speakPoint, type Fn1 } from "./analysis";
import { solveCircuit, speakQuantity } from "./circuit";
import { measurePolygon } from "./shapes";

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

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, half: 0.5,
};

/** Lower case, number words to digits, "minus 2" and "negative 2" to "-2", "x = 2" to "x equals 2". */
export function normalizeQuestion(text: string): string {
  let q = ` ${text.toLowerCase().replace(/[?!,;]/g, " ")} `;
  q = q.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/g, (w) => String(WORD_NUMBERS[w]));
  q = q.replace(/\bpoint (\d)/g, ".$1").replace(/(\d) \.(\d)/g, "$1.$2");
  q = q.replace(/\b(minus|negative)\s+(?=\d|\.\d)/g, "-");
  q = q.replace(/\s*=\s*/g, " equals ");
  return q.replace(/\s+/g, " ").trim();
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

interface Fn {
  id: string;
  label: string;
  f: Fn1;
  a: number;
  b: number;
}

function functionsOf(doc: TactileDoc, params: Readonly<Record<string, number>>): Fn[] {
  const scope = paramScope(doc.params, params);
  return doc.elements.flatMap((el) => {
    if (el.type !== "function") return [];
    const [a, b] = el.domain ?? [doc.space.x.min, doc.space.x.max];
    return [{ id: el.id, label: el.label ?? "the curve", f: functionOf(el.expr, scope), a: Math.max(a, doc.space.x.min), b: Math.min(b, doc.space.x.max) }];
  });
}

/** The function the question names by a word of its label ("the tangent line"), else the first. */
function pickFunction(fns: Fn[], q: string): Fn {
  const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !["curve", "equals", "with", "slope", "line"].includes(w));
  return fns.find((fn) => words(fn.label).some((w) => q.includes(w))) ?? fns[0]!;
}

function slopeAt(f: Fn1, x: number, span: number): number {
  const h = Math.max(1e-6, span * 1e-6);
  return (f(x + h) - f(x - h)) / (2 * h);
}

const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

function answerFunction(doc: TactileDoc, q: string, opts: AskOptions): ExactAnswer | null {
  const fns = functionsOf(doc, opts.params ?? {});
  if (!fns.length) return null;
  const fn = pickFunction(fns, q);
  const span = doc.space.x.max - doc.space.x.min;
  const yScale = doc.space.y.max - doc.space.y.min;
  const point = (id: string, at: Vec2) => ({ id, at: [roundTo(at[0], 6), roundTo(at[1], 6)] as Vec2 });
  const x = askedX(q, opts.cursor);

  if (has(q, /\b(slope|gradient|steep|steepness|rate of change|derivative)\b/)) {
    if (x === null) return null;
    const m = slopeAt(fn.f, x, span);
    if (!Number.isFinite(m)) return { say: `The slope is not defined at x equals ${speakNumber(x)}.`, focus: null, kind: "function.slope" };
    const trend = Math.abs(m) < 1e-9 ? "It is flat there." : m > 0 ? "The curve is going up there." : "The curve is going down there.";
    return { say: `The slope at x equals ${speakNumber(x)} is ${speakNumber(m)}. ${trend}`, focus: point(`${fn.id}-at`, [x, fn.f(x)]), kind: "function.slope" };
  }

  if (fns.length > 1 && has(q, /\b(meet|meets|intersect|intersection|intersections|cross each other|touch)\b/)) {
    const [p, r] = [fns[0]!, fns[1]!];
    const pts = findIntersections(p.f, r.f, Math.max(p.a, r.a), Math.min(p.b, r.b), { yScale });
    if (!pts.length) return { say: `${p.label} and ${r.label} do not meet in this view.`, focus: null, kind: "function.intersections" };
    return { say: `They meet at ${list(pts.map((pt) => speakPoint(pt)))}.`, focus: point(`${p.id}-${r.id}-x1`, pts[0]!), kind: "function.intersections" };
  }

  if (has(q, /\b(y intercept|y-intercept|cross(es)? the y axis|crosses y|meet(s)? the y axis)\b/)) {
    if (fn.a > 0 || fn.b < 0 || !Number.isFinite(fn.f(0))) return { say: "The curve does not cross the y axis in this view.", focus: null, kind: "function.yintercept" };
    const y0 = fn.f(0);
    return { say: `It crosses the y axis at y equals ${speakNumber(y0)}.`, focus: point(`${fn.id}-yint`, [0, y0]), kind: "function.yintercept" };
  }

  if (has(q, /\b(roots?|zeros?|zeroes|x intercepts?|x-intercepts?|cross(es)? the x axis|crosses zero|cross zero|equal to 0|equals 0|solutions?)\b/)) {
    const roots = findRoots(fn.f, fn.a, fn.b, { yScale });
    if (!roots.length) return { say: "The curve does not cross the x axis in this view.", focus: null, kind: "function.roots" };
    const say = roots.length === 1 ? `It crosses the x axis once, at x equals ${speakNumber(roots[0]!)}.` : `It crosses the x axis ${roots.length} times, at x equals ${list(roots.map((r) => speakNumber(r)))}.`;
    return { say, focus: point(`${fn.id}-root1`, [roots[0]!, 0]), kind: "function.roots" };
  }

  const wantMax = has(q, /\b(highest|maximum|max|peak|top)\b/);
  const wantMin = has(q, /\b(lowest|minimum|min|bottom)\b/);
  const wantVertex = has(q, /\b(vertex|turning points?|stationary points?)\b/);
  if (wantMax || wantMin || wantVertex) {
    const extrema = findExtrema(fn.f, fn.a, fn.b, { yScale });
    const pick = extrema.filter((e) => (wantMax && !wantMin ? e.kind === "max" : wantMin && !wantMax ? e.kind === "min" : true));
    const what = wantMax && !wantMin ? "highest point" : wantMin && !wantMax ? "lowest point" : "turning point";
    if (!pick.length) return { say: `The curve has no ${what} in this view; it keeps going toward the edge.`, focus: null, kind: "function.extrema" };
    const name = (e: (typeof pick)[number]) => (e.kind === "max" ? "a peak" : "a lowest point");
    const say =
      pick.length === 1
        ? `The ${extrema.length === 1 ? "vertex, the " : ""}${what} is at ${speakPoint(pick[0]!.at)}.`
        : `There are ${pick.length}: ${list(pick.map((e) => `${name(e)} at ${speakPoint(e.at)}`))}.`;
    return { say, focus: point(`${fn.id}-extremum`, pick[0]!.at), kind: "function.extrema" };
  }

  if (x !== null && has(q, /\b(value|what is y|y equals|y is|how high|height|f\s*\(|y\s*\(|output|equal)\b/)) {
    const y = fn.f(x);
    if (!Number.isFinite(y)) return { say: `The curve is not defined at x equals ${speakNumber(x)}.`, focus: null, kind: "function.value" };
    return { say: `At x equals ${speakNumber(x)}, y is ${speakNumber(y)}.`, focus: point(`${fn.id}-at`, [x, y]), kind: "function.value" };
  }
  return null;
}

// ------------------------------------------------------------------- circuits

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
    const names = [c.id, el?.label ?? ""].map((s) => s.toLowerCase()).filter(Boolean);
    const spoken = q.replace(/\bresistor (\d+)\b/g, "r$1").replace(/\br (\d+)\b/g, "r$1");
    return names.some((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(spoken)) || (c.component !== "wire" && c.component !== "battery" && new RegExp(`\\bthe ${c.component}\\b`).test(q) && solution.components.filter((d) => d.component === c.component).length === 1);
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
    const node = doc.elements.find((e) => e.type === "node" && ((e.label && q.includes(e.label.toLowerCase())) || new RegExp(`\\b${e.id.toLowerCase()}\\b`).test(q)));
    if (node && node.type === "node") {
      return { say: `${node.label ?? node.id} is at ${speakQuantity(solution.nodeVolts[node.id]!, "volt")}, measured from the battery's negative side.`, focus: { id: `${node.id}-v`, at: node.at }, kind: "circuit.node" };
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
  const letter = (i: number) => String.fromCharCode(65 + i);
  const corner = (i: number) => ({ id: `${poly.id}-c${i + 1}`, at: pts[i]! });
  const deg = (a: number) => `${speakNumber(roundTo(a, 1))} degrees`;
  const len = (s: number) => speakNumber(roundTo(s, 2));

  const angle = q.match(/\bangle\s+(?:at\s+)?(?:corner\s+)?([a-z])\b/) ?? q.match(/\bcorner\s+([a-z])\b/);
  if (angle && has(q, /\bangle\b/)) {
    const i = angle[1]!.charCodeAt(0) - 97;
    if (i < 0 || i >= n) return null;
    return { say: `Angle ${letter(i)} is ${deg(m.angles[i]!)}.`, focus: corner(i), kind: "shape.angle" };
  }
  if (has(q, /\bright angle\b/)) {
    const i = m.angles.findIndex((a) => Math.abs(a - 90) < 0.5);
    return i < 0 ? { say: "There is no right angle in this shape.", focus: null, kind: "shape.rightangle" } : { say: `The right angle is at corner ${letter(i)}.`, focus: corner(i), kind: "shape.rightangle" };
  }
  const side = q.match(/\b(?:side|length of|how long is)\s+([a-z])\s?([a-z])\b/);
  if (side) {
    const [i, j] = [side[1]!.charCodeAt(0) - 97, side[2]!.charCodeAt(0) - 97];
    const k = (i + 1) % n === j ? i : (j + 1) % n === i ? j : -1;
    if (k < 0) return null;
    return { say: `Side ${letter(k)}${letter((k + 1) % n)} is ${len(m.sides[k]!)} long.`, focus: corner(k), kind: "shape.side" };
  }
  if (has(q, /\b(longest side|hypotenuse|shortest side)\b/)) {
    const longest = !has(q, /\bshortest\b/);
    const k = m.sides.reduce((best, s, i) => ((longest ? s > m.sides[best]! : s < m.sides[best]!) ? i : best), 0);
    return { say: `The ${longest ? "longest" : "shortest"} side is ${letter(k)}${letter((k + 1) % n)}, ${len(m.sides[k]!)} long.`, focus: corner(k), kind: "shape.side" };
  }
  if (has(q, /\barea\b/)) return { say: `The area is ${len(m.area)} square units.`, focus: null, kind: "shape.area" };
  if (has(q, /\bperimeter\b/)) return { say: `The perimeter is ${len(m.perimeter)}.`, focus: null, kind: "shape.perimeter" };
  if (has(q, /\bhow many (sides|corners|angles|vertices)\b/)) return { say: `It has ${n} sides and ${n} corners.`, focus: null, kind: "shape.count" };
  if (has(q, /\b(what|which) (kind of |type of )?shape\b|\bwhat is (this|it)\b/)) return { say: `It is a ${m.kind}.`, focus: null, kind: "shape.kind" };
  if (has(q, /\b(all the )?angles\b/)) return { say: `The angles are ${list(m.angles.map((a, i) => `${letter(i)} ${deg(a)}`))}.`, focus: null, kind: "shape.angles" };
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
