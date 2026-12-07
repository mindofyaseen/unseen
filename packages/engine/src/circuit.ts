import type { Landmark, TactileDoc } from "@unseen/tactile-schema";
import { circuitNets } from "./questions";
import { roundTo } from "./analysis";

/**
 * DC circuit solver (Modified Nodal Analysis) for resistor and battery circuits.
 *
 * Conventions:
 * - A battery edge's `from` node is its negative terminal and `to` is its positive terminal.
 * - Wires, ammeters and closed switches join nodes into one net. Voltmeters draw no current.
 * - Bulbs need a resistance in their value ("bulb 12 ohm") to be solved.
 * - Ground (0 volts) is the negative terminal of the first battery.
 *
 * Results are exact to floating point and are what students hear ("top junction, 9 volts").
 */

export interface ComponentResult {
  id: string;
  component: string;
  /** Voltage across the component, positive from `to` to `from` (drop in the direction of the edge). */
  volts: number;
  /** Current through the component in amperes, positive when it flows from `from` to `to` inside it. */
  amps: number;
  ohms?: number;
}

export type CircuitSolution =
  | {
      ok: true;
      /** Voltage of every node id. */
      nodeVolts: Record<string, number>;
      components: ComponentResult[];
      /** Total current supplied by the batteries, amperes. */
      supplyAmps: number;
    }
  | { ok: false; reason: string };

const PREFIX: Record<string, number> = { "": 1, k: 1e3, K: 1e3, M: 1e6, m: 1e-3, u: 1e-6, "µ": 1e-6 };

/** Parse a printed value such as "100 ohm", "4.7 kΩ", "2.2kohm", "9 V" or "1.5V". */
export function parseValue(value: string | undefined, unit: "ohm" | "volt"): number | null {
  if (!value) return null;
  const v = value.replace(/Ω|Ω/g, "ohm").trim();
  const m = /^(-?\d+(?:\.\d+)?)\s*([kKMmuµ]?)\s*(ohms?|v|volts?)?$/i.exec(v);
  if (!m) return null;
  const n = Number(m[1]) * (PREFIX[m[2] ?? ""] ?? 1);
  const u = (m[3] ?? "").toLowerCase();
  if (unit === "ohm" && u && !u.startsWith("ohm")) return null;
  if (unit === "volt" && u && !u.startsWith("v")) return null;
  if (!u && unit === "volt") return null; // a bare number is ambiguous for a source
  return Number.isFinite(n) ? n : null;
}

/** Solve A x = b by Gaussian elimination with partial pivoting. Returns null when singular. */
function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

const JOINING = new Set(["wire", "ammeter", "switch"]);

export function solveCircuit(doc: TactileDoc): CircuitSolution {
  const edges = doc.elements.filter((e) => e.type === "edge" && e.component);
  if (edges.length === 0) return { ok: false, reason: "No circuit components" };

  // circuitNets merges plain wires; ammeters and switches also join nets for DC.
  const net = circuitNets(doc);
  const parent = new Map<string, string>();
  for (const [node, n] of net) parent.set(node, n);
  const find = (x: string): string => {
    let r = parent.get(x) ?? x;
    while ((parent.get(r) ?? r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const e of edges) {
    if (e.type !== "edge" || !JOINING.has(e.component!) || e.component === "wire") continue;
    parent.set(find(e.from), find(e.to));
  }

  const resistors: { id: string; component: string; a: string; b: string; ohms: number }[] = [];
  const sources: { id: string; neg: string; pos: string; volts: number }[] = [];
  for (const e of edges) {
    if (e.type !== "edge") continue;
    const c = e.component!;
    if (JOINING.has(c) || c === "voltmeter") continue;
    if (c === "battery") {
      const volts = parseValue(e.value, "volt");
      if (volts === null) return { ok: false, reason: `Battery ${e.label ?? e.id} has no readable voltage` };
      sources.push({ id: e.id, neg: find(e.from), pos: find(e.to), volts });
    } else if (c === "resistor" || c === "bulb") {
      const ohms = parseValue(e.value?.replace(/^bulb\s*/i, ""), "ohm");
      if (ohms === null || ohms <= 0) return { ok: false, reason: `${e.label ?? e.id} has no readable resistance` };
      resistors.push({ id: e.id, component: c, a: find(e.from), b: find(e.to), ohms });
    } else {
      return { ok: false, reason: `The solver does not handle ${c}s yet (DC resistive circuits only)` };
    }
  }
  if (sources.length === 0) return { ok: false, reason: "No battery" };

  const ground = sources[0]!.neg;
  const nets = [...new Set([...resistors.flatMap((r) => [r.a, r.b]), ...sources.flatMap((s) => [s.neg, s.pos])])].filter((n) => n !== ground);
  const index = new Map(nets.map((n, i) => [n, i]));
  const size = nets.length + sources.length;
  const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const z = new Array<number>(size).fill(0);

  for (const r of resistors) {
    const g = 1 / r.ohms;
    const i = index.get(r.a);
    const j = index.get(r.b);
    if (i !== undefined) A[i]![i]! += g;
    if (j !== undefined) A[j]![j]! += g;
    if (i !== undefined && j !== undefined) {
      A[i]![j]! -= g;
      A[j]![i]! -= g;
    }
  }
  sources.forEach((s, k) => {
    const row = nets.length + k;
    const p = index.get(s.pos);
    const n = index.get(s.neg);
    if (p !== undefined) {
      A[p]![row] = 1;
      A[row]![p] = 1;
    }
    if (n !== undefined) {
      A[n]![row] = -1;
      A[row]![n] = -1;
    }
    z[row] = s.volts;
  });

  const x = solveLinear(A, z);
  if (!x) return { ok: false, reason: "The circuit cannot be solved: a short circuit, an open loop or a floating part" };

  const vNet = (n: string) => (n === ground ? 0 : x[index.get(n)!]!);
  const nodeVolts: Record<string, number> = {};
  for (const el of doc.elements) if (el.type === "node") nodeVolts[el.id] = roundTo(vNet(find(el.id)), 6);

  const components: ComponentResult[] = [];
  for (const r of resistors) {
    const volts = vNet(r.a) - vNet(r.b);
    components.push({ id: r.id, component: r.component, volts: roundTo(volts, 6), amps: roundTo(volts / r.ohms, 9), ohms: r.ohms });
  }
  let supplyAmps = 0;
  sources.forEach((s, k) => {
    // MNA source current flows into the positive node from outside; delivered current is its negative.
    const amps = -x[nets.length + k]!;
    supplyAmps += amps;
    components.push({ id: s.id, component: "battery", volts: s.volts, amps: roundTo(amps, 9) });
  });
  return { ok: true, nodeVolts, components, supplyAmps: roundTo(supplyAmps, 9) };
}

/** Spoken number with a sensible unit: 0.045 amperes becomes "45 milliamps". */
export function speakQuantity(value: number, unit: "volt" | "amp"): string {
  const abs = Math.abs(value);
  const name = unit === "volt" ? "volt" : "amp";
  const fmt = (n: number) => String(roundTo(n, 2)).replace("-", "minus ");
  if (abs !== 0 && abs < 1) return `${fmt(value * 1000)} milli${name}s`;
  return `${fmt(value)} ${name}${abs === 1 ? "" : "s"}`;
}

/** Landmarks for every node with its voltage, and the current through each component. */
export function circuitLandmarks(doc: TactileDoc, solution: CircuitSolution): Landmark[] {
  if (!solution.ok) return [];
  const out: Landmark[] = [];
  const seen = new Set<string>();
  for (const el of doc.elements) {
    if (el.type !== "node") continue;
    const v = solution.nodeVolts[el.id]!;
    out.push({ id: `${el.id}-v`, kind: "node", at: el.at, on: [el.id], say: `${el.label ?? el.id}, ${speakQuantity(v, "volt")}` });
    seen.add(el.id);
  }
  for (const c of solution.components) {
    const el = doc.elements.find((e) => e.id === c.id);
    if (!el || el.type !== "edge") continue;
    const a = doc.elements.find((e) => e.id === el.from);
    const b = doc.elements.find((e) => e.id === el.to);
    if (!a || !b || a.type !== "node" || b.type !== "node") continue;
    const mid: [number, number] = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
    const name = el.label ?? `${el.value ?? ""} ${c.component}`.trim();
    const say =
      c.component === "battery"
        ? `${name}, ${speakQuantity(c.volts, "volt")}, supplying ${speakQuantity(Math.abs(c.amps), "amp")}`
        : `${name}, ${speakQuantity(Math.abs(c.amps), "amp")} through it, ${speakQuantity(Math.abs(c.volts), "volt")} across it`;
    out.push({ id: `${c.id}-i`, kind: "custom", at: mid, on: [c.id], say });
  }
  return out;
}
