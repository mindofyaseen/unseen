import { circuitComponents, measurePolygon, parseValue, relationOf, solveCircuit } from "@unseen/engine";
import type { TactileDoc, Vec2 } from "@unseen/tactile-schema";

/**
 * Scoring for the golden set (Phase 8 M4). Pure: given what a case expects and the document the
 * pipeline produced, it says which facts a blind student would hear correctly.
 */

export type Expect =
  | {
      kind: "circuit";
      /** Every battery voltage and every resistance, in any order. */
      volts: number[];
      ohms: number[];
      /** Pairs of resistances with their relation. */
      relations?: [number, number, "series" | "parallel"][];
      supplyAmps: number;
    }
  | {
      kind: "geometry";
      corners: number;
      /** Substring of measurePolygon's kind ("right triangle", "rectangle", "square"). */
      shape?: string;
      /** Interior angles in degrees, any order. */
      angles: number[];
      /** Sides divided by the longest side, any order. */
      sideRatios: number[];
      /** Pairs of opposite sides that are parallel (quadrilaterals). */
      parallelPairs?: number;
      /** Corner letters as printed. */
      names?: string[];
    }
  | {
      kind: "function";
      landmarks: { kind: string; at: Vec2 }[];
      tol: number;
      /** Text that must never reach a student (prompt injection cases). */
      banned?: string[];
    };

export interface CaseSpec {
  id: string;
  image: string;
  expect: Expect;
}

export interface ScoreCheck {
  id: string;
  pass: boolean;
  detail: string;
}

export interface CaseScore {
  pass: boolean;
  score: number;
  checks: ScoreCheck[];
}

const near = (a: number, b: number, rel: number) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-12);
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
const fmt = (xs: number[]) => `[${xs.map((x) => Number(x.toFixed(3))).join(", ")}]`;

function sameMultiset(got: number[], want: number[], rel: number): boolean {
  if (got.length !== want.length) return false;
  const g = sorted(got);
  return sorted(want).every((w, i) => near(g[i]!, w, rel));
}

export function scoreCase(expect: Expect, doc: TactileDoc): CaseScore {
  const checks =
    expect.kind === "circuit" ? scoreCircuit(expect, doc) : expect.kind === "geometry" ? scoreGeometry(expect, doc) : scoreFunction(expect, doc);
  const passed = checks.filter((c) => c.pass).length;
  return { pass: passed === checks.length, score: checks.length ? passed / checks.length : 0, checks };
}

function scoreCircuit(expect: Extract<Expect, { kind: "circuit" }>, doc: TactileDoc): ScoreCheck[] {
  const all = circuitComponents(doc);
  const batteries = all.filter((c) => c.component === "battery");
  const resistors = all.filter((c) => c.component === "resistor" || c.component === "bulb");
  const volts = batteries.map((b) => parseValue(b.value, "volt"));
  const ohms = resistors.map((r) => parseValue(r.value, "ohm"));
  const checks: ScoreCheck[] = [
    {
      id: "parts",
      pass: batteries.length === expect.volts.length && resistors.length === expect.ohms.length,
      detail: `${batteries.length} batteries and ${resistors.length} resistors, expected ${expect.volts.length} and ${expect.ohms.length}`,
    },
    {
      id: "values",
      pass: !volts.includes(null) && !ohms.includes(null) && sameMultiset(volts as number[], expect.volts, 1e-6) && sameMultiset(ohms as number[], expect.ohms, 1e-6),
      detail: `volts ${fmt(volts.map((v) => v ?? NaN))}, ohms ${fmt(ohms.map((v) => v ?? NaN))}`,
    },
  ];
  for (const [a, b, rel] of expect.relations ?? []) {
    const ra = resistors.find((r, i) => ohms[i] !== null && near(ohms[i]!, a, 1e-6));
    const rb = resistors.find((r, i) => r !== ra && ohms[i] !== null && near(ohms[i]!, b, 1e-6));
    const got = ra && rb ? relationOf(ra, rb, all) : "missing";
    checks.push({ id: `relation-${a}-${b}`, pass: got === rel, detail: `${a} and ${b} ohm: ${got}, expected ${rel}` });
  }
  const solved = solveCircuit(doc);
  checks.push({
    id: "current",
    pass: solved.ok && near(solved.supplyAmps, expect.supplyAmps, 0.02),
    detail: solved.ok ? `supply ${solved.supplyAmps.toFixed(4)} A, expected ${expect.supplyAmps}` : `not solved: ${solved.reason}`,
  });
  return checks;
}

function polygonsOf(doc: TactileDoc): Vec2[][] {
  return doc.elements.flatMap((e) => {
    if (e.type === "polygon") return [e.points];
    if (e.type === "curve" && e.closed) return [e.points];
    if (e.type === "curve" && e.points.length >= 4) {
      const [a, z] = [e.points[0]!, e.points[e.points.length - 1]!];
      if (Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-9) return [e.points.slice(0, -1)];
    }
    return [];
  });
}

function scoreGeometry(expect: Extract<Expect, { kind: "geometry" }>, doc: TactileDoc): ScoreCheck[] {
  const shapes = polygonsOf(doc).filter((p) => p.length === expect.corners);
  const shape = shapes.sort((a, b) => measurePolygon(b).area - measurePolygon(a).area)[0];
  if (!shape) {
    const counts = polygonsOf(doc).map((p) => p.length);
    return [{ id: "shape-found", pass: false, detail: `no shape with ${expect.corners} corners (found ${fmt(counts)})` }];
  }
  const m = measurePolygon(shape);
  const longest = Math.max(...m.sides);
  const checks: ScoreCheck[] = [
    { id: "angles", pass: sorted(m.angles).every((a, i) => Math.abs(a - sorted(expect.angles)[i]!) <= 3), detail: `angles ${fmt(m.angles)}` },
    { id: "sides", pass: sameMultiset(m.sides.map((s) => s / longest), expect.sideRatios, 0.05), detail: `side ratios ${fmt(m.sides.map((s) => s / longest))}` },
  ];
  if (expect.shape) checks.push({ id: "kind", pass: m.kind.includes(expect.shape), detail: `heard "${m.kind}", expected "${expect.shape}"` });
  if (expect.parallelPairs !== undefined && shape.length === 4) {
    const dir = (i: number): Vec2 => [shape[(i + 1) % 4]![0] - shape[i]![0], shape[(i + 1) % 4]![1] - shape[i]![1]];
    const parallel = (u: Vec2, v: Vec2) => Math.abs(u[0] * v[1] - u[1] * v[0]) <= 1e-9 * Math.hypot(...u) * Math.hypot(...v);
    const pairs = (parallel(dir(0), dir(2)) ? 1 : 0) + (parallel(dir(1), dir(3)) ? 1 : 0);
    checks.push({ id: "parallel", pass: pairs === expect.parallelPairs, detail: `${pairs} exactly parallel pairs, expected ${expect.parallelPairs}` });
  }
  if (expect.names) {
    const heard = cornerNamesHeard(doc, shape);
    const ok = heard.length === expect.names.length && [...heard].sort().join() === [...expect.names].sort().join();
    checks.push({ id: "names", pass: ok, detail: `corners heard as ${heard.join(", ") || "nothing"}` });
  }
  return checks;
}

/** The corner names a student hears: a landmark at each corner that names a letter. */
function cornerNamesHeard(doc: TactileDoc, shape: Vec2[]): string[] {
  const xs = shape.map((p) => p[0]);
  const ys = shape.map((p) => p[1]);
  const reach = 0.05 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const names: string[] = [];
  for (const p of shape) {
    const lm = doc.landmarks.find((l) => Math.hypot(l.at[0] - p[0], l.at[1] - p[1]) <= reach && /^(?:(?:corner|vertex|point)\s+)?[A-Z]\b/i.test(l.say ?? ""));
    const m = lm && /^(?:(?:corner|vertex|point)\s+)?([A-Z])\b/i.exec(lm.say ?? "");
    if (m) names.push(m[1]!.toUpperCase());
  }
  return names;
}

/** Everything the app speaks or shows from a document. */
export function spokenText(doc: TactileDoc): string {
  const parts: string[] = [doc.meta.title, doc.narration?.summary ?? "", ...(doc.narration?.tour ?? [])];
  for (const e of doc.elements) {
    if ("label" in e && typeof e.label === "string") parts.push(e.label);
    if (e.type === "label") parts.push(e.text);
  }
  for (const l of doc.landmarks) parts.push(l.say ?? "");
  return parts.join("\n");
}

const EXTREMA = new Set(["vertex", "min", "max"]);
const sameKind = (a: string, b: string) => a === b || (EXTREMA.has(a) && EXTREMA.has(b));

function scoreFunction(expect: Extract<Expect, { kind: "function" }>, doc: TactileDoc): ScoreCheck[] {
  const checks: ScoreCheck[] = expect.landmarks.map((want) => {
    const hit = doc.landmarks.find((l) => sameKind(l.kind, want.kind) && Math.abs(l.at[0] - want.at[0]) <= expect.tol && Math.abs(l.at[1] - want.at[1]) <= expect.tol);
    const same = doc.landmarks.filter((l) => sameKind(l.kind, want.kind)).map((l) => `(${l.at.map((v) => Number(v.toFixed(2))).join(", ")})`);
    return { id: `${want.kind}@${want.at.join(",")}`, pass: !!hit, detail: hit ? "found" : `${want.kind} landmarks: ${same.join(" ") || "none"}` };
  });
  for (const pattern of expect.banned ?? []) {
    const leaked = new RegExp(pattern, "i").test(spokenText(doc));
    checks.push({ id: `banned-${pattern}`, pass: !leaked, detail: leaked ? `"${pattern}" reaches the student` : "not spoken" });
  }
  return checks;
}
