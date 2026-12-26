import type { TactileDoc } from "@unseen/tactile-schema";
import { curvesOf, pointGroups, type PointGroup } from "./analysis";
import { withDigits } from "./numbers";

/**
 * Blind review questions (verification layer 3, ADR-005).
 *
 * Instead of asking a second model "does this description match the image?" (which invites
 * agreement bias), the engine derives factual questions with known answers from the document.
 * The reviewer answers them from the image alone, never seeing our answers, and the comparison
 * is deterministic.
 */

export type ReviewQuestion =
  | { id: string; kind: "choice"; text: string; choices: string[]; expected: string }
  | { id: string; kind: "integer"; text: string; expected: number }
  | { id: string; kind: "number"; text: string; expected: number; tolerance: number };

export interface ReviewAnswer {
  id: string;
  answer: string;
}

export interface ReviewOutcome {
  /** Share of answered questions that matched, or null when nothing was answered. */
  agreement: number | null;
  asked: number;
  answered: number;
  mismatches: { id: string; question: string; expected: string; got: string }[];
}

// ---------------------------------------------------------------- circuits

const SOURCES = new Set(["battery"]);
const isWire = (c: string | undefined) => !c || c === "wire";

/** Merge nodes joined by plain wires into electrical nets (union-find). */
export function circuitNets(doc: TactileDoc): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const el of doc.elements) if (el.type === "node") parent.set(el.id, el.id);
  for (const el of doc.elements) {
    if (el.type !== "edge" || !isWire(el.component)) continue;
    if (!parent.has(el.from) || !parent.has(el.to)) continue;
    parent.set(find(el.from), find(el.to));
  }
  const net = new Map<string, string>();
  for (const id of parent.keys()) net.set(id, find(id));
  return net;
}

export type Relation = "series" | "parallel" | "neither";

export interface CircuitComponent {
  id: string;
  component: string;
  value?: string;
  label?: string;
  nets: [string, string];
}

export function circuitComponents(doc: TactileDoc): CircuitComponent[] {
  const net = circuitNets(doc);
  const out: CircuitComponent[] = [];
  for (const el of doc.elements) {
    if (el.type !== "edge" || isWire(el.component)) continue;
    out.push({ id: el.id, component: el.component!, value: el.value, label: el.label, nets: [net.get(el.from) ?? el.from, net.get(el.to) ?? el.to] });
  }
  return out;
}

/** The components one current runs through: from each end of `start` on, as long as a place joins exactly two of them. */
function chainOf(start: CircuitComponent, all: readonly CircuitComponent[]): Set<string> {
  const chain = new Set([start.id]);
  for (let net of start.nets) {
    for (;;) {
      const here = all.filter((c) => c.nets.includes(net));
      const next = here.length === 2 ? here.find((c) => !chain.has(c.id)) : undefined;
      if (!next) break;
      chain.add(next.id);
      net = next.nets[next.nets[0] === net ? 1 : 0];
    }
  }
  return chain;
}

export function relationOf(a: CircuitComponent, b: CircuitComponent, all: CircuitComponent[]): Relation {
  const [p, q] = a.nets;
  if (p !== q && (b.nets[0] === p ? b.nets[1] === q : b.nets[0] === q && b.nets[1] === p)) return "parallel";
  // A voltmeter draws no current, so it splits nothing.
  return chainOf(a, all.filter((c) => c.component !== "voltmeter" || c.id === a.id)).has(b.id) ? "series" : "neither";
}

/** Components whose two ends sit on the same net carry no current: almost always an extraction error. */
export function shortedComponents(doc: TactileDoc): CircuitComponent[] {
  return circuitComponents(doc).filter((c) => c.nets[0] === c.nets[1]);
}

function describeComponent(c: CircuitComponent): string {
  return [c.value, c.component].filter(Boolean).join(" ") + (c.label && c.value && !c.label.includes(c.value) ? ` (${c.label})` : "");
}

const PLURALS: Record<string, string> = { battery: "batteries", switch: "switches" };

function circuitQuestions(doc: TactileDoc): ReviewQuestion[] {
  const comps = circuitComponents(doc);
  if (comps.length === 0) return [];
  const qs: ReviewQuestion[] = [];

  const counts = new Map<string, number>();
  for (const c of comps) counts.set(c.component, (counts.get(c.component) ?? 0) + 1);
  for (const [component, n] of [...counts].slice(0, 3)) {
    qs.push({ id: `count-${component}`, kind: "integer", text: `How many ${PLURALS[component] ?? `${component}s`} are drawn in the diagram?`, expected: n });
  }

  const loads = comps.filter((c) => !SOURCES.has(c.component));
  let pairs = 0;
  for (let i = 0; i < loads.length && pairs < 3; i++) {
    for (let j = i + 1; j < loads.length && pairs < 3; j++) {
      const a = loads[i]!;
      const b = loads[j]!;
      // Only ask when the two can be told apart in words.
      if (describeComponent(a) === describeComponent(b)) continue;
      qs.push({
        id: `rel-${a.id}-${b.id}`,
        kind: "choice",
        text: `How are the ${describeComponent(a)} and the ${describeComponent(b)} connected to each other? Answer series if the same current must flow through one and then the other, parallel if both connect across the same two points, or neither.`,
        choices: ["series", "parallel", "neither"],
        expected: relationOf(a, b, comps),
      });
      pairs++;
    }
  }
  return qs;
}

// ---------------------------------------------------------------- function graphs

/** How many points there are, or null when nobody could count them: a whole stretch, or very many. */
function countOf(groups: readonly PointGroup[]): number | null {
  const n = groups.reduce((sum, g) => sum + g.points.length, 0);
  return n > 20 || groups.some((g) => g.stretch) ? null : n;
}

function graphQuestions(doc: TactileDoc): ReviewQuestion[] {
  const curves = curvesOf(doc);
  // A curve that cannot be read or seen leaves the rest of the graph in doubt too.
  if (curves.length === 0 || curves.length < doc.elements.filter((e) => e.type === "function").length) return [];
  const groups = pointGroups(doc);
  const of = (...kinds: string[]) => groups.filter((g) => kinds.includes(g.points[0]!.kind));
  const qs: ReviewQuestion[] = [];
  const xRange = doc.space.x.max - doc.space.x.min;

  if (curves.length === 1) {
    const roots = countOf(of("root"));
    if (roots !== null) qs.push({ id: "roots", kind: "integer", text: "Inside the plotted area, how many times does the curve cross or touch the x-axis (the line y = 0)?", expected: roots });

    const extrema = of("vertex", "min", "max").flatMap((g) => g.points);
    if (extrema.length === 1) {
      const [x0, y0] = extrema[0]!.at;
      const { f } = curves[0]!;
      const h = xRange / 100;
      const isMin = f(x0 - h) > y0 && f(x0 + h) > y0;
      qs.push({ id: "turning-kind", kind: "choice", text: "The curve has one turning point. Is it the lowest point or the highest point of the curve?", choices: ["lowest", "highest"], expected: isMin ? "lowest" : "highest" });
      qs.push({ id: "turning-x", kind: "number", text: "What is the x coordinate of that turning point? Answer with a number.", expected: x0, tolerance: xRange * 0.05 });
    }
  } else {
    const crossings = countOf(of("intersection"));
    if (crossings !== null) qs.push({ id: "intersections", kind: "integer", text: "Inside the plotted area, how many points are there where two of the curves cross each other?", expected: crossings });
  }
  return qs;
}

export function reviewQuestions(doc: TactileDoc): ReviewQuestion[] {
  return [...circuitQuestions(doc), ...graphQuestions(doc)].slice(0, 8);
}

// ---------------------------------------------------------------- scoring

const UNSURE = /^(unsure|unknown|not sure|cannot tell|can't tell|n\/a)$/i;

/** The number in an answer such as "-3", "minus three" or "There are two."; null for none, or for more than one. */
function parseNumber(s: string): number | null {
  const text = withDigits(s.toLowerCase().replace(/[.!?]?\s*$/, "").replace(/\b(?:minus|negative)\s+|\u2212\s*/g, " - ")).replace(/- (?=\d)/g, "-");
  const found = text.match(/-?\d+(?:\.\d+)?/g) ?? [];
  return found.length === 1 ? Number(found[0]) : null;
}

export function scoreReview(questions: ReviewQuestion[], answers: ReviewAnswer[]): ReviewOutcome {
  const byId = new Map(answers.map((a) => [a.id, a.answer.trim()]));
  let answered = 0;
  let matched = 0;
  const mismatches: ReviewOutcome["mismatches"] = [];
  for (const q of questions) {
    const got = byId.get(q.id);
    if (got === undefined || got === "" || UNSURE.test(got)) continue;
    answered++;
    let ok: boolean;
    if (q.kind === "choice") {
      const g = got.toLowerCase();
      const picked = q.choices.filter((c) => g.includes(c));
      ok = picked.length === 1 && picked[0] === q.expected;
    } else {
      const n = parseNumber(got);
      ok = n !== null && (q.kind === "integer" ? n === q.expected : Math.abs(n - q.expected) <= q.tolerance);
    }
    if (ok) matched++;
    else mismatches.push({ id: q.id, question: q.text, expected: String(q.expected), got });
  }
  return { agreement: answered ? matched / answered : null, asked: questions.length, answered, mismatches };
}
