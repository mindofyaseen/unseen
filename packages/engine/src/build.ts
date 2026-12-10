import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc, type Vec2 } from "@unseen/tactile-schema";
import { circuitLandmarks, solveCircuit, speakQuantity } from "./circuit";
import { docFromEquations } from "./equation";
import { tryCompileExpr } from "./expr";
import { polygonLandmarks } from "./shapes";

/**
 * Draw by ear (product review idea B). A student describes a diagram in words and the engine
 * builds it exactly, with no AI: "plot y equals x squared minus 4", "build a circuit with a 9 volt
 * battery and 100 and 200 ohm resistors in parallel", "draw a triangle with sides 3, 4 and 5".
 *
 * The phrase becomes a small `BuildSpec` (checked like every other voice action), and the spec
 * becomes a Tactile document whose key points are computed by the engine: roots and turning points,
 * currents and voltages, angles and area. A description that cannot exist (sides 1, 2 and 10) is
 * explained, never drawn.
 */

export type BuildSpec =
  | { kind: "function"; expr: string }
  | { kind: "circuit"; volts: number; ohms: number[]; layout: "series" | "parallel" }
  | { kind: "triangle"; sides: [number, number, number] };

export type BuildResult = { ok: true; doc: TactileDoc; say: string } | { ok: false; say: string };

export const BUILD_LIMITS = { exprLength: 120, maxVolts: 1000, maxOhms: 1e7, maxResistors: 6, maxSide: 1000 } as const;

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

/** Lower case, number words as digits ("one hundred" is 100, "two point five" is 2.5), symbols kept. */
function normalize(raw: string): string {
  let t = ` ${raw.toLowerCase().replace(/[,;!?]/g, " ").replace(/\s+/g, " ")} `;
  // "two hundred" is 200, but "three 100 ohm resistors" is three resistors.
  t = t.replace(/\b([a-z]+|\d+) hundred\b/g, (m, a: string) => {
    const v = /^\d+$/.test(a) ? Number(a) : NUMBER_WORDS[a];
    return v === undefined ? m : String(v * 100);
  });
  t = t.replace(/\b([a-z]+)\b/g, (w) => (w in NUMBER_WORDS ? String(NUMBER_WORDS[w]) : w));
  t = t.replace(/\b(\d+) (\d)\b/g, (m, a: string, b: string) => (Number(a) >= 20 && Number(a) % 10 === 0 ? String(Number(a) + Number(b)) : m));
  t = t.replace(/\b(\d+) point (\d+)\b/g, "$1.$2");
  return t.replace(/\s+/g, " ").trim();
}

const nums = (s: string) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

/** Turn spoken maths ("x squared minus 4 x plus 3") into the engine's syntax ("x^2 - 4x + 3"). */
export function spokenToExpr(spoken: string): string {
  let t = ` ${normalize(spoken)} `;
  const rules: [RegExp, string][] = [
    [/\b(?:the )?square root of (\w+|\d+(?:\.\d+)?)/g, " sqrt($1) "],
    [/\b(?:the )?absolute value of (\w+)/g, " abs($1) "],
    [/\bsine of (\w+)|\bsin of (\w+)/g, " sin($1$2) "],
    [/\bcosine of (\w+)|\bcos of (\w+)/g, " cos($1$2) "],
    [/\btangent of (\w+)|\btan of (\w+)/g, " tan($1$2) "],
    [/\be to the (?:power of )?(\w+)/g, " exp($1) "],
    [/\bsquared\b/g, "^2"],
    [/\bcubed\b/g, "^3"],
    [/\b(?:raised )?to the power of\b/g, "^"],
    [/\bto the (\d+)(?:st|nd|rd|th)?(?: power)?\b/g, "^$1"],
    [/\bplus\b/g, "+"],
    [/\b(?:minus|negative)\b/g, "-"],
    [/\b(?:times|multiplied by)\b/g, "*"],
    [/\b(?:divided by|over)\b/g, "/"],
    [/\b(?:open|left) (?:bracket|parenthesis)\b/g, "("],
    [/\b(?:close|right) (?:bracket|parenthesis)\b/g, ")"],
  ];
  for (const [re, to] of rules) t = t.replace(re, to);
  return t
    .replace(/\s*\^\s*/g, "^")
    .replace(/(\d)\s+x\b/g, "$1x")
    .replace(/\s+/g, " ")
    .trim();
}

const VERB = /\b(build|make|draw|plot|graph|create|sketch|construct|give me|show me)\b/;

/** Read a build request, or null when the phrase is not one. Never throws. */
export function parseBuild(raw: string): BuildSpec | null {
  const t = normalize(raw.slice(0, 300));
  // A function: "plot y = x^2 - 4", "draw y equals 2 x plus 1", "graph f of x equals sine of x".
  const fn = /\b(?:y|f of x|f\(x\))\s*(?:=|equals|is equal to)\s*(.+)$/.exec(t);
  if (fn && (VERB.test(t) || /^(?:y|f)\b/.test(t))) {
    const expr = spokenToExpr(fn[1]!).replace(/\.$/, "");
    if (expr.length === 0 || expr.length > BUILD_LIMITS.exprLength) return null;
    const c = tryCompileExpr(expr);
    if (!c.ok || [...c.fn.variables].some((v) => v !== "x")) return null;
    return { kind: "function", expr };
  }
  if (!VERB.test(t)) return null;

  // A circuit: a battery and one or more resistors, in series unless the phrase says parallel.
  if (/\b(circuit|resistors?|battery)\b/.test(t)) {
    const volt = /(\d+(?:\.\d+)?)\s*(?:v|volts?)\b/.exec(t);
    if (!volt) return null;
    const rest = t.slice(0, volt.index) + " " + t.slice(volt.index + volt[0].length);
    const scaled = rest.replace(/(\d+(?:\.\d+)?)\s*(?:k|kilo)\s*(?:ohms?|Ω)?/g, (_, n: string) => ` ${Number(n) * 1000} ohm `);
    const after = scaled.slice(Math.max(0, scaled.search(/\b(resistors?|ohms?)\b/) - 40));
    let ohms = nums(after.replace(/\b\d+ (?:volts?|v)\b/g, ""));
    // "three 100 ohm resistors": a count followed by one value.
    const count = /\b(\d) (\d+(?:\.\d+)?) ?ohms? resistors\b/.exec(scaled) ?? /\b(\d) resistors? of (\d+(?:\.\d+)?) ?ohms? each\b/.exec(scaled);
    if (count) ohms = Array.from({ length: Number(count[1]) }, () => Number(count[2]));
    ohms = ohms.filter((r) => r > 0);
    if (ohms.length === 0 || ohms.length > BUILD_LIMITS.maxResistors) return null;
    return { kind: "circuit", volts: Number(volt[1]), ohms, layout: /\bparallel\b/.test(t) ? "parallel" : "series" };
  }

  // A triangle from its three sides, or a right triangle from its two shorter sides.
  if (/\btriangle\b/.test(t)) {
    const n = nums(t.slice(t.search(/\btriangle\b/)));
    if (n.length === 3) return { kind: "triangle", sides: [n[0]!, n[1]!, n[2]!] };
    if (n.length === 2 && /\bright\b/.test(t)) return { kind: "triangle", sides: [n[0]!, Math.hypot(n[0]!, n[1]!), n[1]!] };
    return null;
  }
  return null;
}

/** Check a spec's shape and size. The browser and the server both call it before building. */
export function isBuildSpec(value: unknown): value is BuildSpec {
  if (!value || typeof value !== "object") return false;
  const s = value as { kind?: unknown; expr?: unknown; volts?: unknown; ohms?: unknown; layout?: unknown; sides?: unknown };
  const pos = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max;
  switch (s.kind) {
    case "function":
      return typeof s.expr === "string" && s.expr.length > 0 && s.expr.length <= BUILD_LIMITS.exprLength && Object.keys(s).length === 2;
    case "circuit":
      return (
        pos(s.volts, BUILD_LIMITS.maxVolts) &&
        Array.isArray(s.ohms) &&
        s.ohms.length >= 1 &&
        s.ohms.length <= BUILD_LIMITS.maxResistors &&
        s.ohms.every((r) => pos(r, BUILD_LIMITS.maxOhms)) &&
        (s.layout === "series" || s.layout === "parallel") &&
        Object.keys(s).length === 4
      );
    case "triangle":
      return Array.isArray(s.sides) && s.sides.length === 3 && s.sides.every((v) => pos(v, BUILD_LIMITS.maxSide)) && Object.keys(s).length === 2;
    default:
      return false;
  }
}

const r2 = (v: number) => Number(v.toFixed(2));
const said = (v: number) => String(r2(v)).replace("-", "minus ");
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const meta = (title: string, subject: string) => ({
  title,
  subject,
  locale: "en",
  source: { kind: "manual" as const },
  confidence: "high" as const,
  verification: { status: "draft" as const },
});

function buildFunction(expr: string): BuildResult {
  const r = docFromEquations({ equations: [expr], title: `y = ${expr}`, id: "built-function" });
  if (!r.ok) return { ok: false, say: `I could not draw that: ${r.error}` };
  const points = r.doc.landmarks.slice(0, 4).map((l) => l.say ?? l.kind);
  const doc = assertTactileDoc({ ...r.doc, meta: { ...r.doc.meta, ...meta(`y = ${expr}`, "math.functions") } });
  return { ok: true, doc, say: `Built the graph of y = ${expr}. ${points.length ? `${points.join(". ")}.` : "It has no roots or turning points in view."} Opening it to explore.` };
}

function buildCircuit(volts: number, ohms: number[], layout: "series" | "parallel"): BuildResult {
  const n = ohms.length;
  const width = 2 * (n + 1);
  const elements: object[] = [
    { id: "nA", type: "node", at: [0, 0], label: "battery minus" },
    { id: "nB", type: "node", at: [0, 4], label: "battery plus" },
    { id: "bat", type: "edge", from: "nA", to: "nB", component: "battery", value: `${volts} V`, label: `${volts} volt battery` },
  ];
  const resistor = (i: number, from: string, to: string) => ({ id: `r${i + 1}`, type: "edge", from, to, component: "resistor", value: `${ohms[i]} ohm`, label: `R${i + 1}` });
  if (layout === "series") {
    let prev = "nB";
    ohms.forEach((_, i) => {
      const id = `t${i + 1}`;
      elements.push({ id, type: "node", at: [2 * (i + 1), 4] }, resistor(i, prev, id));
      prev = id;
    });
    elements.push({ id: "nD", type: "node", at: [2 * n, 0] }, { id: "w1", type: "edge", from: prev, to: "nD", component: "wire" }, { id: "w2", type: "edge", from: "nD", to: "nA", component: "wire" });
  } else {
    ohms.forEach((_, i) => {
      const x = 2 * (i + 1);
      elements.push({ id: `t${i + 1}`, type: "node", at: [x, 4] }, { id: `b${i + 1}`, type: "node", at: [x, 0] }, resistor(i, `t${i + 1}`, `b${i + 1}`));
      elements.push({ id: `wt${i + 1}`, type: "edge", from: i === 0 ? "nB" : `t${i}`, to: `t${i + 1}`, component: "wire" });
      elements.push({ id: `wb${i + 1}`, type: "edge", from: `b${i + 1}`, to: i === 0 ? "nA" : `b${i}`, component: "wire" });
    });
  }
  const names = list(ohms.map((r) => `${r2(r)}`));
  const title = `${volts} volt battery with ${n === 1 ? `one ${r2(ohms[0]!)} ohm resistor` : `${names} ohm resistors in ${layout}`}`;
  const base = {
    schema: TACTILE_SCHEMA_ID,
    id: "built-circuit",
    meta: meta(title, "physics.circuits"),
    space: { dimensions: 2, x: { min: -1, max: width + (layout === "series" ? -1 : 1), label: "x" }, y: { min: -1, max: 5, label: "y" } },
    elements,
    landmarks: [],
    narration: { summary: `A ${title}.`, tour: [] },
  };
  const solution = solveCircuit(assertTactileDoc(base));
  if (!solution.ok) return { ok: false, say: `I could not solve that circuit: ${solution.reason}` };
  const doc = assertTactileDoc({ ...base, landmarks: circuitLandmarks(assertTactileDoc(base), solution) });
  const total = volts / solution.supplyAmps;
  return {
    ok: true,
    doc,
    say: `Built a ${title}. The total resistance is ${r2(total)} ohms and the battery supplies ${speakQuantity(solution.supplyAmps, "amp")}. Opening it to explore.`,
  };
}

function buildTriangle(sides: [number, number, number]): BuildResult {
  const [ab, bc, ca] = sides;
  const sorted = [...sides].sort((a, b) => a - b);
  if (sorted[0]! + sorted[1]! <= sorted[2]! * (1 + 1e-9))
    return { ok: false, say: `Sides ${list(sides.map(said))} cannot make a triangle: the two shorter sides must add up to more than the longest side.` };
  const cx = (ab * ab + ca * ca - bc * bc) / (2 * ab);
  const points: Vec2[] = [
    [0, 0],
    [ab, 0],
    [r2(cx * 1e4) / 1e4, Math.sqrt(Math.max(0, ca * ca - cx * cx))],
  ];
  const { landmarks, measures } = polygonLandmarks("tri", points);
  const xs = points.map((p) => p[0]);
  const top = points[2]![1];
  const pad = Math.max(ab, top) * 0.15 + 0.5;
  const doc = assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "built-triangle",
    meta: meta(`Triangle with sides ${list(sides.map((s) => String(r2(s))))}`, "math.geometry"),
    space: { dimensions: 2, x: { min: Math.min(...xs) - pad, max: Math.max(...xs) + pad, label: "x" }, y: { min: -pad, max: top + pad, label: "y" } },
    elements: [{ id: "tri", type: "polygon", points, label: "triangle ABC" }],
    landmarks,
    narration: { summary: `A ${measures.kind} with sides ${list(measures.sides.map(said))}.`, tour: [] },
  });
  return {
    ok: true,
    doc,
    say: `Built a ${measures.kind} with sides ${list(measures.sides.map(said))}. Its angles are ${list(measures.angles.map((a) => `${said(a)} degrees`))}, and its area is ${said(measures.area)}. Opening it to explore.`,
  };
}

/** Build the exact document for a spec. Pure, free and the same in the browser and on the server. */
export function buildDoc(spec: BuildSpec): BuildResult {
  if (!isBuildSpec(spec)) return { ok: false, say: "That diagram is too big or not complete." };
  switch (spec.kind) {
    case "function":
      return buildFunction(spec.expr);
    case "circuit":
      return buildCircuit(spec.volts, spec.ohms, spec.layout);
    case "triangle":
      return buildTriangle(spec.sides);
  }
}
