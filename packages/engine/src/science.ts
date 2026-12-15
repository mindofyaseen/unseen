import { assertTactileDoc, TACTILE_SCHEMA_ID, type Landmark, type TactileDoc, type TactileDocInput, type Vec2 } from "@unseen/tactile-schema";
import { speakNumber } from "./analysis";
import { tryCompileExpr } from "./expr";

/**
 * Chemistry, biology and maps as exact Tactile documents (F31). Every fact a student hears is
 * computed here, never guessed: a molecule's formula, molar mass and the 3D shape around each atom
 * (from valence shell electron pair repulsion), the order of layers in a cross section, and the
 * contour lines, peaks and passes of a landscape. Molecules and layers are walked node by node
 * (ADR-052); a contour map is explored in free mode, where each contour line has its own sound.
 */

const verified = { source: { kind: "template" as const }, confidence: "high" as const, verification: { status: "teacher_verified" as const } };

// ---------------------------------------------------------------- molecules

export type ElementSymbol = "H" | "C" | "N" | "O" | "F" | "Cl" | "S" | "P";

/** Name, usual number of bonds, valence electrons and atomic mass. */
const ATOMS: Record<ElementSymbol, { name: string; bonds: number; valence: number; mass: number }> = {
  H: { name: "hydrogen", bonds: 1, valence: 1, mass: 1.008 },
  C: { name: "carbon", bonds: 4, valence: 4, mass: 12.011 },
  N: { name: "nitrogen", bonds: 3, valence: 5, mass: 14.007 },
  O: { name: "oxygen", bonds: 2, valence: 6, mass: 15.999 },
  F: { name: "fluorine", bonds: 1, valence: 7, mass: 18.998 },
  Cl: { name: "chlorine", bonds: 1, valence: 7, mass: 35.45 },
  S: { name: "sulfur", bonds: 2, valence: 6, mass: 32.06 },
  P: { name: "phosphorus", bonds: 3, valence: 5, mass: 30.974 },
};

const BOND_WORD = { 1: "single bond", 2: "double bond", 3: "triple bond" } as const;

export interface MoleculeInput {
  id: string;
  title: string;
  /** Atoms with their position in a flat structural drawing. */
  atoms: { id: string; element: ElementSymbol; at: Vec2 }[];
  bonds: { a: string; b: string; order?: 1 | 2 | 3 }[];
  locale?: string;
}

export interface AtomShape {
  /** Atoms bonded to it and lone pairs on it. */
  neighbours: number;
  lonePairs: number;
  /** "tetrahedral", "bent" and so on; null for an atom with one neighbour. */
  shape: string | null;
  /** Bond angle in degrees, null when there is no angle. */
  angle: number | null;
}

/** The 3D shape around an atom from its bonded neighbours and lone pairs (VSEPR). */
export function vsepr(neighbours: number, lonePairs: number): AtomShape {
  const table: Record<string, [string, number]> = {
    "2,0": ["linear", 180],
    "3,0": ["trigonal planar", 120],
    "2,1": ["bent", 118],
    "4,0": ["tetrahedral", 109.5],
    "3,1": ["trigonal pyramidal", 107],
    "2,2": ["bent", 104.5],
  };
  const hit = neighbours >= 2 ? table[`${neighbours},${lonePairs}`] : undefined;
  return { neighbours, lonePairs, shape: hit?.[0] ?? null, angle: hit?.[1] ?? null };
}

/** Molecular formula in Hill order (carbon, hydrogen, then the rest alphabetically). */
export function hillFormula(elements: ElementSymbol[]): string {
  const count = new Map<string, number>();
  for (const e of elements) count.set(e, (count.get(e) ?? 0) + 1);
  const hasC = count.has("C");
  const keys = [...count.keys()].sort((a, b) => {
    const rank = (k: string) => (hasC && k === "C" ? 0 : hasC && k === "H" ? 1 : 2);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  return keys.map((k) => `${k}${count.get(k)! > 1 ? count.get(k) : ""}`).join("");
}

/** The formula said aloud: "C2H6O" becomes "C 2, H 6, O". */
export const speakFormula = (formula: string) => formula.match(/[A-Z][a-z]?\d*/g)!.map((p) => p.replace(/(\D+)(\d+)/, "$1 $2")).join(", ");

export function moleculeProblems(input: Pick<MoleculeInput, "atoms" | "bonds">): string[] {
  const problems: string[] = [];
  const byId = new Map(input.atoms.map((a) => [a.id, a]));
  if (byId.size !== input.atoms.length) problems.push("Two atoms share an id.");
  const used = new Map<string, number>();
  for (const b of input.bonds) {
    if (!byId.has(b.a) || !byId.has(b.b)) problems.push(`A bond uses an unknown atom: ${b.a} to ${b.b}.`);
    if (b.a === b.b) problems.push(`Atom ${b.a} cannot bond to itself.`);
    for (const id of [b.a, b.b]) used.set(id, (used.get(id) ?? 0) + (b.order ?? 1));
  }
  for (const a of input.atoms) {
    const want = ATOMS[a.element].bonds;
    const have = used.get(a.id) ?? 0;
    if (have !== want) problems.push(`${ATOMS[a.element].name} ${a.id} has ${have} bonds; a neutral ${ATOMS[a.element].name} has ${want}.`);
  }
  return problems;
}

export function docFromMolecule(input: MoleculeInput): TactileDoc {
  const problems = moleculeProblems(input);
  if (problems.length) throw new Error(`${input.id}: ${problems.join(" ")}`);
  const formula = hillFormula(input.atoms.map((a) => a.element));
  const mass = input.atoms.reduce((s, a) => s + ATOMS[a.element].mass, 0);
  // Number atoms of the same element in reading order, so each has a name a student can say.
  const sameKind = (e: ElementSymbol) => input.atoms.filter((a) => a.element === e).length;
  const nth = new Map<string, number>();
  const name = new Map<string, string>();
  for (const a of [...input.atoms].sort((p, q) => q.at[1] - p.at[1] || p.at[0] - q.at[0])) {
    const k = (nth.get(a.element) ?? 0) + 1;
    nth.set(a.element, k);
    const base = ATOMS[a.element].name;
    name.set(a.id, sameKind(a.element) > 1 ? `${base[0]!.toUpperCase()}${base.slice(1)} ${k}` : `${base[0]!.toUpperCase()}${base.slice(1)}`);
  }
  const elements: TactileDocInput["elements"] = [];
  const landmarks: Landmark[] = [];
  const shapes: string[] = [];
  for (const a of input.atoms) {
    const bonds = input.bonds.filter((b) => b.a === a.id || b.b === a.id);
    const used = bonds.reduce((s, b) => s + (b.order ?? 1), 0);
    const lonePairs = Math.max(0, (ATOMS[a.element].valence - used) / 2);
    const shape = vsepr(bonds.length, Math.floor(lonePairs));
    const label = name.get(a.id)!;
    elements.push({ id: a.id, type: "node", at: a.at, label, sound: a.element === "H" ? "sine" : a.element === "C" ? "triangle" : "square" });
    const shapeText = shape.shape ? ` In 3D the bonds around it are ${shape.shape}, about ${speakNumber(shape.angle!)} degrees apart.` : "";
    const pairs = shape.lonePairs ? ` ${shape.lonePairs} lone pair${shape.lonePairs === 1 ? "" : "s"}.` : "";
    if (shape.shape && a.element !== "H") shapes.push(`${label}: ${shape.shape}`);
    landmarks.push({ id: `${a.id}-lm`, kind: "node", at: a.at, on: [a.id], say: `${label}, ${bonds.length} bond${bonds.length === 1 ? "" : "s"}.${pairs}${shapeText}`.slice(0, 200) });
  }
  input.bonds.forEach((b, i) => elements.push({ id: `b${i + 1}-${b.a}-${b.b}`, type: "edge", from: b.a, to: b.b, value: BOND_WORD[b.order ?? 1] }));
  const xs = input.atoms.map((a) => a.at[0]);
  const ys = input.atoms.map((a) => a.at[1]);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: "chemistry.molecules", locale: input.locale ?? "en", ...verified },
    space: { dimensions: 2, x: { min: Math.min(...xs) - 1, max: Math.max(...xs) + 1, label: "position" }, y: { min: Math.min(...ys) - 1, max: Math.max(...ys) + 1, label: "position" } },
    elements,
    landmarks,
    narration: {
      summary: `${input.title}: formula ${speakFormula(formula)}, molar mass ${speakNumber(Math.round(mass * 10) / 10)} grams per mole. ${input.atoms.length} atoms and ${input.bonds.length} bonds.${shapes.length ? ` ${shapes.join("; ")}.` : ""}`.slice(0, 500),
      tour: [],
    },
  });
}

/** Formula and molar mass of a molecule document's atoms, for tests and the tutor. */
export function moleculeFacts(input: Pick<MoleculeInput, "atoms">): { formula: string; molarMass: number } {
  return { formula: hillFormula(input.atoms.map((a) => a.element)), molarMass: Math.round(input.atoms.reduce((s, a) => s + ATOMS[a.element].mass, 0) * 100) / 100 };
}

// ---------------------------------------------------------------- layers

export interface LayersInput {
  id: string;
  title: string;
  subject?: string;
  /** From the top down. Thickness is relative, for the drawing only. */
  layers: { name: string; note?: string; thickness?: number }[];
  locale?: string;
}

/**
 * A cross section (a leaf, skin, the Earth, soil) as stacked layers. Each layer is a textured
 * region with a node at its centre, joined top to bottom, so Down goes one layer deeper.
 */
export function docFromLayers(input: LayersInput): TactileDoc {
  if (input.layers.length < 2 || input.layers.length > 12) throw new Error(`${input.id}: give 2 to 12 layers`);
  const total = input.layers.reduce((s, l) => s + (l.thickness ?? 1), 0);
  const W = 6;
  const H = 8;
  let top = H;
  const elements: TactileDocInput["elements"] = [];
  const landmarks: Landmark[] = [];
  const textures = ["dots", "lines", "cross", "waves"];
  input.layers.forEach((l, i) => {
    const h = ((l.thickness ?? 1) / total) * H;
    const bottom = top - h;
    const mid: Vec2 = [W / 2, (top + bottom) / 2];
    const id = `layer${i + 1}`;
    const label = `${l.name}${l.note ? `: ${l.note}` : ""}`.slice(0, 200);
    elements.push({ id: `${id}-area`, type: "region", points: [[0, top], [W, top], [W, bottom], [0, bottom]], label: l.name, texture: textures[i % textures.length] });
    elements.push({ id, type: "node", at: mid, label });
    landmarks.push({ id: `${id}-lm`, kind: "node", at: mid, on: [id], say: `Layer ${i + 1} of ${input.layers.length}: ${label}`.slice(0, 200) });
    if (i > 0) elements.push({ id: `down${i}`, type: "edge", from: `layer${i}`, to: id, directed: true, value: "deeper" });
    top = bottom;
  });
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: input.subject ?? "biology.layers", locale: input.locale ?? "en", ...verified },
    space: { dimensions: 2, x: { min: -0.5, max: W + 0.5, label: "across" }, y: { min: -0.5, max: H + 0.5, label: "depth" } },
    elements,
    landmarks,
    narration: {
      summary: `${input.title}: ${input.layers.length} layers from the top down: ${input.layers.map((l) => l.name).join(", ")}.`.slice(0, 500),
      tour: landmarks.slice(0, 30).map((l) => l.say!),
    },
  });
}

// ---------------------------------------------------------------- contour maps

export interface ContourInput {
  id: string;
  title: string;
  /** Height in metres as an expression in x and y (kilometres). */
  expr: string;
  x: [number, number];
  y: [number, number];
  /** Heights of the contour lines. */
  levels: number[];
  /** Grid points per side for tracing; default 61. */
  n?: number;
  /** Extra named places, for example where a river leaves the map; their height is computed. */
  places?: { id: string; at: Vec2; name: string }[];
  locale?: string;
}

type Seg = [string, string];

/**
 * Contour lines by marching squares. Each line is a list of points; points are keyed by the grid
 * edge they lie on, so the pieces from neighbouring cells join exactly.
 */
export function contourLines(f: (x: number, y: number) => number, x: [number, number], y: [number, number], level: number, n = 61): { points: Vec2[]; closed: boolean }[] {
  const xs = Array.from({ length: n }, (_, i) => x[0] + ((x[1] - x[0]) * i) / (n - 1));
  const ys = Array.from({ length: n }, (_, j) => y[0] + ((y[1] - y[0]) * j) / (n - 1));
  const z = xs.map((xv) => ys.map((yv) => f(xv, yv)));
  const point = new Map<string, Vec2>();
  const edge = (i: number, j: number, horizontal: boolean): string => {
    const key = `${horizontal ? "h" : "v"}${i},${j}`;
    if (!point.has(key)) {
      const [i2, j2] = horizontal ? [i + 1, j] : [i, j + 1];
      const a = z[i]![j]!;
      const b = z[i2]![j2]!;
      const t = a === b ? 0.5 : (level - a) / (b - a);
      point.set(key, [xs[i]! + t * (xs[i2]! - xs[i]!), ys[j]! + t * (ys[j2]! - ys[j]!)]);
    }
    return key;
  };
  const segs: Seg[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const c = [z[i]![j]!, z[i + 1]![j]!, z[i + 1]![j + 1]!, z[i]![j + 1]!].map((v) => (v >= level ? 1 : 0));
      const code = c[0]! | (c[1]! << 1) | (c[2]! << 2) | (c[3]! << 3);
      if (code === 0 || code === 15) continue;
      const bottom = () => edge(i, j, true);
      const right = () => edge(i + 1, j, false);
      const topE = () => edge(i, j + 1, true);
      const left = () => edge(i, j, false);
      const centreHigh = (z[i]![j]! + z[i + 1]![j]! + z[i + 1]![j + 1]! + z[i]![j + 1]!) / 4 >= level;
      switch (code) {
        case 1: case 14: segs.push([left(), bottom()]); break;
        case 2: case 13: segs.push([bottom(), right()]); break;
        case 3: case 12: segs.push([left(), right()]); break;
        case 4: case 11: segs.push([right(), topE()]); break;
        case 6: case 9: segs.push([bottom(), topE()]); break;
        case 7: case 8: segs.push([left(), topE()]); break;
        case 5:
          if (centreHigh) segs.push([left(), topE()], [bottom(), right()]);
          else segs.push([left(), bottom()], [right(), topE()]);
          break;
        case 10:
          if (centreHigh) segs.push([left(), bottom()], [right(), topE()]);
          else segs.push([left(), topE()], [bottom(), right()]);
          break;
      }
    }
  // Stitch segments into lines.
  const adj = new Map<string, string[]>();
  for (const [a, b] of segs) {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const used = new Set<string>();
  const segKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const lines: { points: Vec2[]; closed: boolean }[] = [];
  const walk = (start: string) => {
    const keys = [start];
    let at = start;
    for (;;) {
      const next = (adj.get(at) ?? []).find((k) => !used.has(segKey(at, k)));
      if (!next) break;
      used.add(segKey(at, next));
      keys.push(next);
      at = next;
    }
    return keys;
  };
  // Open lines start at an end (a key with one neighbour); closed loops from anywhere left.
  const ends = [...adj.entries()].filter(([, v]) => v.length === 1).map(([k]) => k);
  for (const s of [...ends, ...adj.keys()]) {
    if ((adj.get(s) ?? []).every((k) => used.has(segKey(s, k)))) continue;
    const keys = walk(s);
    if (keys.length < 2) continue;
    const closed = keys[0] === keys.at(-1);
    lines.push({ points: keys.map((k) => point.get(k)!), closed });
  }
  return lines;
}

/** Peaks (higher than every neighbour) and passes (saddles) on the grid, refined to the grid point. */
export function peaksAndPasses(f: (x: number, y: number) => number, x: [number, number], y: [number, number], n = 61): { kind: "peak" | "pass"; at: Vec2; z: number }[] {
  const xs = Array.from({ length: n }, (_, i) => x[0] + ((x[1] - x[0]) * i) / (n - 1));
  const ys = Array.from({ length: n }, (_, j) => y[0] + ((y[1] - y[0]) * j) / (n - 1));
  const z = xs.map((xv) => ys.map((yv) => f(xv, yv)));
  const ring: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const out: { kind: "peak" | "pass"; at: Vec2; z: number }[] = [];
  for (let i = 1; i < n - 1; i++)
    for (let j = 1; j < n - 1; j++) {
      const c = z[i]![j]!;
      const diffs = ring.map(([di, dj]) => z[i + di]![j + dj]! - c);
      if (diffs.every((d) => d < 0)) out.push({ kind: "peak", at: [xs[i]!, ys[j]!], z: c });
      else {
        let changes = 0;
        for (let k = 0; k < 8; k++) if (Math.sign(diffs[k]!) !== Math.sign(diffs[(k + 1) % 8]!)) changes++;
        if (changes >= 4 && diffs.every((d) => d !== 0)) out.push({ kind: "pass", at: [xs[i]!, ys[j]!], z: c });
      }
    }
  // A flat-topped saddle can flag a few neighbouring grid points; keep the one in the middle.
  return out.filter((p, k) => !out.some((q, m) => m < k && q.kind === p.kind && Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) < ((x[1] - x[0]) / (n - 1)) * 2.5));
}

export function docFromContours(input: ContourInput): TactileDoc {
  const c = tryCompileExpr(input.expr);
  if (!c.ok) throw new Error(`${input.id}: ${c.error}`);
  const f = (x: number, y: number) => c.fn({ x, y });
  const n = input.n ?? 61;
  const elements: TactileDocInput["elements"] = [];
  const sounds = ["sine", "triangle", "square", "sawtooth"];
  input.levels.forEach((level, li) => {
    contourLines(f, input.x, input.y, level, n).forEach((line, k) => {
      if (line.points.length < 3) return;
      elements.push({ id: `c${level}-${k + 1}`, type: "curve", points: line.points.slice(0, 5000), closed: line.closed, label: `${speakNumber(level)} metre contour`, sound: sounds[li % sounds.length] });
    });
  });
  const features = peaksAndPasses(f, input.x, input.y, n);
  const landmarks: Landmark[] = features.map((p, k) => ({
    id: `${p.kind}${k + 1}`,
    kind: p.kind === "peak" ? "max" : "custom",
    at: [Math.round(p.at[0] * 100) / 100, Math.round(p.at[1] * 100) / 100],
    say: `${p.kind === "peak" ? "Peak" : "Pass, a low point between two hills"}, about ${speakNumber(Math.round(p.z))} metres`,
  }));
  for (const p of input.places ?? []) landmarks.push({ id: p.id, kind: "custom", at: p.at, say: `${p.name}, ${speakNumber(Math.round(f(p.at[0], p.at[1])))} metres` });
  const peaks = features.filter((p) => p.kind === "peak").length;
  const passes = features.length - peaks;
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: "geography.contours", locale: input.locale ?? "en", ...verified },
    space: { dimensions: 2, x: { min: input.x[0], max: input.x[1], label: "east", unit: "km" }, y: { min: input.y[0], max: input.y[1], label: "north", unit: "km" } },
    elements,
    landmarks,
    narration: {
      summary: `A contour map with lines at ${input.levels.map((l) => speakNumber(l)).join(", ")} metres. ${peaks} peak${peaks === 1 ? "" : "s"} and ${passes} pass${passes === 1 ? "" : "es"}. Lines close together mean a steep slope.`,
      tour: [],
    },
  });
}
