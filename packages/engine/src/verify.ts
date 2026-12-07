import type { Landmark, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { deriveFunctionLandmarks, functionOf, paramScope } from "./analysis";
import { tryCompileExpr } from "./expr";
import { shortedComponents } from "./questions";
import { diagonal } from "./sonify";

/**
 * Deterministic verification of a Tactile document (layer 2 of ARCHITECTURE.md section 5.2).
 * Runs the same everywhere: on the server after AI extraction, in the browser before export,
 * and in CI on the golden set. It never calls a model.
 */

export type CheckStatus = "pass" | "warn" | "fail";

export interface Check {
  id: string;
  status: CheckStatus;
  message: string;
  elementId?: string;
}

export interface VerificationReport {
  checks: Check[];
  confidence: "high" | "medium" | "low";
  /** Landmarks recomputed from the math that replace or extend what the model claimed. */
  correctedLandmarks: Landmark[];
  summary: { pass: number; warn: number; fail: number };
}

const MATCH_TOLERANCE = 0.02; // fraction of the plot diagonal

function inBounds([x, y]: Vec2, doc: TactileDoc, margin = 0.05): boolean {
  const { x: ax, y: ay } = doc.space;
  const mx = (ax.max - ax.min) * margin;
  const my = (ay.max - ay.min) * margin;
  return x >= ax.min - mx && x <= ax.max + mx && y >= ay.min - my && y <= ay.max + my;
}

function checkFunctions(doc: TactileDoc, checks: Check[]): void {
  const scope = paramScope(doc.params);
  const { x, y } = doc.space;
  for (const el of doc.elements) {
    if (el.type !== "function") continue;
    const compiled = tryCompileExpr(el.expr);
    if (!compiled.ok) {
      checks.push({ id: "function.syntax", status: "fail", elementId: el.id, message: `Cannot read the equation "${el.expr}": ${compiled.error}` });
      continue;
    }
    const known = new Set(["x", ...doc.params.map((p) => p.id)]);
    const unknown = [...compiled.fn.variables].filter((v) => !known.has(v));
    if (unknown.length) {
      checks.push({ id: "function.variables", status: "fail", elementId: el.id, message: `Equation uses unknown names: ${unknown.join(", ")}` });
      continue;
    }
    const f = functionOf(el.expr, scope);
    const [a, b] = el.domain ?? [x.min, x.max];
    let finite = 0;
    let visible = 0;
    const n = 200;
    for (let i = 0; i < n; i++) {
      const px = a + ((b - a) * i) / (n - 1);
      const py = f(px);
      if (Number.isFinite(py)) {
        finite++;
        if (py >= y.min && py <= y.max) visible++;
      }
    }
    if (finite < n * 0.5) {
      checks.push({ id: "function.defined", status: "fail", elementId: el.id, message: "The equation is undefined over most of the plot" });
    } else if (visible === 0) {
      checks.push({ id: "function.visible", status: "fail", elementId: el.id, message: "The curve never enters the visible y range: the axes or the equation are wrong" });
    } else if (visible < finite * 0.2) {
      checks.push({ id: "function.visible", status: "warn", elementId: el.id, message: "Most of the curve is outside the visible y range" });
    } else {
      checks.push({ id: "function.ok", status: "pass", elementId: el.id, message: "Equation reads and plots inside the axes" });
    }
  }
}

const EXTREMA = new Set(["vertex", "min", "max"]);
const sameKind = (a: string, b: string) => a === b || (EXTREMA.has(a) && EXTREMA.has(b));

function checkLandmarks(doc: TactileDoc, checks: Check[]): Landmark[] {
  const hasFunctions = doc.elements.some((e) => e.type === "function");
  if (!hasFunctions) return [];
  let derived: Landmark[];
  try {
    derived = deriveFunctionLandmarks(doc);
  } catch {
    return [];
  }
  const functionIds = new Set(doc.elements.filter((e) => e.type === "function").map((e) => e.id));
  const claimed = doc.landmarks.filter((lm) => lm.on?.some((id) => functionIds.has(id)) && lm.kind !== "custom");
  const diag = diagonal(doc.space);
  for (const lm of claimed) {
    const match = derived.find((d) => sameKind(d.kind, lm.kind) && Math.hypot(d.at[0] - lm.at[0], d.at[1] - lm.at[1]) <= diag * MATCH_TOLERANCE);
    checks.push(
      match
        ? { id: "landmark.match", status: "pass", message: `${lm.kind} at (${lm.at.join(", ")}) agrees with the math` }
        : { id: "landmark.mismatch", status: "warn", message: `Claimed ${lm.kind} at (${lm.at.join(", ")}) does not match the equation; replaced with computed landmarks` },
    );
  }
  return derived;
}

function checkGeometry(doc: TactileDoc, checks: Check[]): void {
  let outside = 0;
  let total = 0;
  for (const el of doc.elements) {
    const pts: Vec2[] =
      el.type === "curve" || el.type === "polygon" || el.type === "region"
        ? el.points
        : el.type === "segment"
          ? [el.from, el.to]
          : el.type === "point" || el.type === "node"
            ? [el.at] // labels are left out: titles and axis names belong in the margins
            : [];
    for (const p of pts) {
      total++;
      if (!inBounds(p, doc)) outside++;
    }
  }
  if (total === 0) return;
  if (outside / total > 0.2) checks.push({ id: "geometry.bounds", status: "fail", message: `${outside} of ${total} points lie outside the axes` });
  else if (outside > 0) checks.push({ id: "geometry.bounds", status: "warn", message: `${outside} points lie slightly outside the axes` });
  else checks.push({ id: "geometry.bounds", status: "pass", message: "Every point lies inside the axes" });
}

function checkCircuit(doc: TactileDoc, checks: Check[]): void {
  const edges = doc.elements.filter((e) => e.type === "edge");
  const nodes = doc.elements.filter((e) => e.type === "node");
  if (edges.length === 0 || !edges.some((e) => e.component)) return;

  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    adj.get(e.from)?.push(e.to);
    adj.get(e.to)?.push(e.from);
  }

  const isolated = nodes.filter((n) => (adj.get(n.id)?.length ?? 0) === 0);
  if (isolated.length) checks.push({ id: "circuit.isolated", status: "warn", message: `Unconnected junctions: ${isolated.map((n) => n.label ?? n.id).join(", ")}` });

  // Connected components by breadth-first search.
  const seen = new Set<string>();
  let components = 0;
  for (const n of nodes) {
    if (seen.has(n.id) || (adj.get(n.id)?.length ?? 0) === 0) continue;
    components++;
    const queue = [n.id];
    seen.add(n.id);
    while (queue.length) {
      for (const m of adj.get(queue.shift()!) ?? []) {
        if (!seen.has(m)) {
          seen.add(m);
          queue.push(m);
        }
      }
    }
  }
  checks.push(
    components <= 1
      ? { id: "circuit.connected", status: "pass", message: "Every component is part of one circuit" }
      : { id: "circuit.connected", status: "warn", message: `The circuit is split into ${components} separate pieces` },
  );

  // A closed loop exists when edges >= connected nodes (graph has a cycle).
  const connectedNodes = nodes.filter((n) => (adj.get(n.id)?.length ?? 0) > 0).length;
  checks.push(
    edges.length >= connectedNodes
      ? { id: "circuit.loop", status: "pass", message: "The circuit has a closed loop" }
      : { id: "circuit.loop", status: "warn", message: "No closed loop: current cannot flow" },
  );

  const shorted = shortedComponents(doc);
  if (shorted.length) {
    checks.push({ id: "circuit.shorted", status: "fail", message: `Both ends of ${shorted.map((c) => [c.value, c.component].filter(Boolean).join(" ")).join(", ")} connect to the same wire, so no current flows through it. The wiring is probably misread.` });
  }

  const sources = edges.filter((e) => e.component === "battery").length;
  if (sources === 0) checks.push({ id: "circuit.source", status: "warn", message: "No battery or power source found" });

  const missingValues = edges.filter((e) => e.component && e.component !== "wire" && !e.value);
  if (missingValues.length) checks.push({ id: "circuit.values", status: "warn", message: `Components without a value: ${missingValues.map((e) => e.label ?? e.id).join(", ")}` });
}

export function verifyTactileDoc(doc: TactileDoc): VerificationReport {
  const checks: Check[] = [];
  checkFunctions(doc, checks);
  const correctedLandmarks = checkLandmarks(doc, checks);
  checkGeometry(doc, checks);
  checkCircuit(doc, checks);

  const summary = { pass: 0, warn: 0, fail: 0 };
  for (const c of checks) summary[c.status]++;
  const confidence = summary.fail > 0 ? "low" : summary.warn > 0 ? "medium" : "high";
  return { checks, confidence, correctedLandmarks, summary };
}
