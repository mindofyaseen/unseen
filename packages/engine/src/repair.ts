import type { Element, Landmark, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { parseValue, plainValue } from "./circuit";
import { fitCurve } from "./curvefit";
import { letterName, polygonLandmarks } from "./shapes";
import { normalizedDistance } from "./sonify";

/**
 * Deterministic repair of a model's reading of a circuit or a geometry figure (Phase 8 M4).
 *
 * Vision models read the idea of a diagram well but its exact structure less well: two dots for
 * one junction, a wire stub that ends in the air, "R1 = 100 Ω" in the value field, a right angle
 * read as 89.4 degrees. Each of those changes what a student hears ("quadrilateral" instead of
 * "rectangle", "the circuit cannot be solved"). Repair fixes only what is safe to fix without the
 * image, records every change in plain words and never invents a part.
 */

export interface RepairAction {
  id: string;
  message: string;
}

export interface RepairResult {
  doc: TactileDoc;
  actions: RepairAction[];
}

export interface RepairOptions {
  /** Snap angles within this many degrees of 90, of each other or of the axes. Default 3. */
  angleTolDeg?: number;
  /** Merge or snap points closer than this share of the larger axis span. Default 0.015. */
  distTol?: number;
}

/** An outline with more points than this was traced: its points follow a line, they are not corners. */
const MAX_CORNERS = 24;
/** A drawn loop ends this close to where it began, as a share of each axis. */
const LOOP_TOL = 0.015;

const DEG = Math.PI / 180;
const clean = (v: number) => Math.round(v * 1e9) / 1e9;
const cleanPt = (p: Vec2): Vec2 => [clean(p[0]), clean(p[1])];
const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const scale = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const len = (a: Vec2) => Math.hypot(a[0], a[1]);
const same = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/** Angle at vertex b between rays b->a and b->c, in degrees (0 to 180). */
function angleAt(a: Vec2, b: Vec2, c: Vec2): number {
  const u = sub(a, b);
  const v = sub(c, b);
  const d = len(u) * len(v);
  if (d === 0) return 0;
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / d))) / DEG;
}

/** Smallest angle between two directions, ignoring orientation (0 to 90). */
function lineAngle(u: Vec2, v: Vec2): number {
  const d = len(u) * len(v);
  if (d === 0) return 90;
  return Math.acos(Math.min(1, Math.abs(dot(u, v)) / d)) / DEG;
}

export function repairTactileDoc(doc: TactileDoc, options: RepairOptions = {}): RepairResult {
  const angleTol = options.angleTolDeg ?? 3;
  const span = Math.max(doc.space.x.max - doc.space.x.min, doc.space.y.max - doc.space.y.min);
  const eps = (options.distTol ?? 0.015) * span;
  const actions: RepairAction[] = [];
  let out: TactileDoc = structuredClone(doc);
  out = repairCircuit(out, eps, actions);
  out = repairGeometry(out, eps, angleTol, actions);
  out = repairGraphs(out, actions);
  return { doc: out, actions };
}

// ---------------------------------------------------------------- graphs

/** Replace a traced graph curve by its exact expression when the points fit one closely (idea C). */
function repairGraphs(doc: TactileDoc, actions: RepairAction[]): TactileDoc {
  let changed = false;
  const elements = doc.elements.map((e): Element => {
    if (e.type !== "curve" || e.closed) return e;
    const fit = fitCurve(e.points);
    if (!fit) return e;
    changed = true;
    actions.push({ id: `repair.curve.${e.id}`, message: `The traced curve ${e.label ?? e.id} matches y = ${fit.expr} closely, so the exact ${fit.family} is used` });
    const { label, sound, relief } = e;
    return { type: "function", id: e.id, expr: fit.expr, domain: fit.domain, ...(label !== undefined && { label }), ...(sound !== undefined && { sound }), ...(relief && { relief }) };
  });
  return changed ? { ...doc, elements } : doc;
}

// ---------------------------------------------------------------- circuits

const VALUED = new Set(["resistor", "bulb", "battery"]);
const UNIT_TEXT = /((?:\d+(?:\.\d+)?|\.\d+))\s*([kKMmu]?)\s*(ohms?|volts?|V)(?![a-z])/i;

/** Pull a readable value out of text such as "R1 = 4.7 kΩ" or "9V battery". */
export function extractValue(text: string | undefined, component: string): string | null {
  if (!text) return null;
  const m = UNIT_TEXT.exec(plainValue(text));
  if (!m) return null;
  const isOhm = /^ohm/i.test(m[3]!);
  if (component === "battery" ? isOhm : !isOhm) return null;
  return `${m[1]} ${m[2] ?? ""}${isOhm ? "ohm" : "V"}`;
}

function repairCircuit(doc: TactileDoc, eps: number, actions: RepairAction[]): TactileDoc {
  const hasCircuit = doc.elements.some((e) => e.type === "edge" && e.component && e.component !== "wire");
  if (!hasCircuit) return doc;
  let elements = doc.elements;
  const nodes = elements.filter((e): e is Extract<Element, { type: "node" }> => e.type === "node");

  // 1. One junction drawn as two dots: merge nodes that sit on top of each other.
  const alias = new Map<string, string>();
  for (let i = 0; i < nodes.length; i++) {
    if (alias.has(nodes[i]!.id)) continue;
    for (let j = i + 1; j < nodes.length; j++) {
      if (!alias.has(nodes[j]!.id) && dist(nodes[i]!.at, nodes[j]!.at) <= eps) alias.set(nodes[j]!.id, nodes[i]!.id);
    }
  }
  if (alias.size) {
    actions.push({ id: "repair.nodes_merged", message: `Joined ${alias.size} ${alias.size === 1 ? "junction that was" : "junctions that were"} read twice at the same spot` });
    const to = (id: string) => alias.get(id) ?? id;
    elements = elements
      .filter((e) => !(e.type === "node" && alias.has(e.id)))
      .map((e) => (e.type === "edge" ? { ...e, from: to(e.from), to: to(e.to) } : e));
  }

  // 2. Wires that join a point to itself, or repeat another wire, carry nothing. A wire drawn
  //    between exactly the two ends of a part is the part's own lead read twice: as a real wire it
  //    would short the part out, which no worksheet circuit means.
  const pair = (e: { from: string; to: string }) => [e.from, e.to].sort().join("|");
  const parts = new Set(elements.flatMap((e) => (e.type === "edge" && e.component && e.component !== "wire" ? [pair(e)] : [])));
  const seenWire = new Set<string>();
  const before = elements.length;
  elements = elements.filter((e) => {
    if (e.type !== "edge" || (e.component && e.component !== "wire")) return true;
    if (e.from === e.to) return false;
    const key = pair(e);
    if (parts.has(key) || seenWire.has(key)) return false;
    seenWire.add(key);
    return true;
  });
  let droppedWires = before - elements.length;

  // 3. A wire stub that ends in the air (its far end touches nothing else) leads nowhere.
  for (;;) {
    const degree = new Map<string, number>();
    for (const e of elements) if (e.type === "edge") for (const end of [e.from, e.to]) degree.set(end, (degree.get(end) ?? 0) + 1);
    const stub = elements.find((e) => e.type === "edge" && (!e.component || e.component === "wire") && (degree.get(e.from) === 1 || degree.get(e.to) === 1));
    if (!stub) break;
    elements = elements.filter((e) => e !== stub);
    droppedWires++;
  }
  if (droppedWires) actions.push({ id: "repair.wires_dropped", message: `Removed ${droppedWires} ${droppedWires === 1 ? "wire that led" : "wires that led"} nowhere or repeated another wire or part` });

  // 4. Junctions that no longer touch anything.
  const used = new Set(elements.flatMap((e) => (e.type === "edge" ? [e.from, e.to] : [])));
  const lonely = elements.filter((e) => e.type === "node" && !used.has(e.id)).map((e) => e.id);
  if (lonely.length) {
    elements = elements.filter((e) => !(e.type === "node" && !used.has(e.id)));
    actions.push({ id: "repair.nodes_dropped", message: `Removed ${lonely.length} ${lonely.length === 1 ? "junction" : "junctions"} with no connection` });
  }

  // 5. Values: "R1 = 100 Ω" in the value or label becomes "100 ohm", which the solver reads.
  let fixedValues = 0;
  elements = elements.map((e) => {
    if (e.type !== "edge" || !e.component || !VALUED.has(e.component)) return e;
    const unit = e.component === "battery" ? "volt" : "ohm";
    if (e.value && parseValue(e.value.replace(/^bulb\s*/i, ""), unit) !== null) return e;
    const found = extractValue(e.value, e.component) ?? extractValue(e.label, e.component);
    if (!found || parseValue(found, unit) === null) return e;
    fixedValues++;
    return { ...e, value: found };
  });
  if (fixedValues) actions.push({ id: "repair.values", message: `Rewrote ${fixedValues} component ${fixedValues === 1 ? "value" : "values"} so they can be computed` });

  return { ...doc, elements, landmarks: pruneLandmarks(doc.landmarks, elements, alias) };
}

/** Keep landmark references valid after elements were merged or removed. */
function pruneLandmarks(landmarks: Landmark[], elements: Element[], alias = new Map<string, string>()): Landmark[] {
  const ids = new Set(elements.map((e) => e.id));
  const out: Landmark[] = [];
  for (const lm of landmarks) {
    if (!lm.on) {
      out.push(lm);
      continue;
    }
    const on = [...new Set(lm.on.map((r) => alias.get(r) ?? r))].filter((r) => ids.has(r));
    if (on.length === 0 && lm.kind === "node") continue;
    out.push(on.length ? { ...lm, on } : { ...lm, on: undefined });
  }
  return out;
}

// ---------------------------------------------------------------- geometry

function repairGeometry(input: TactileDoc, eps: number, angleTol: number, actions: RepairAction[]): TactileDoc {
  const counts = new Map<string, number>();
  const note: Note = (id) => counts.set(id, (counts.get(id) ?? 0) + 1);
  const outlines = outlinesFromSegments(input, eps, note);
  const doc = outlines.doc;
  const polys = doc.elements.filter((e) => e.type === "polygon" || e.type === "region" || e.type === "curve");
  if (polys.length === 0) return doc;

  let elements: Element[] = doc.elements.map((e) => {
    if (e.type !== "polygon" && e.type !== "region" && e.type !== "curve") return e;
    // A corner can be read twice. Along a traced line every point is wanted, and only a true repeat goes.
    const least = e.type === "curve" || e.points.length > MAX_CORNERS ? eps * 1e-6 : eps;
    let pts: Vec2[] = [];
    for (const p of e.points) if (!pts.length || dist(p, pts[pts.length - 1]!) > least) pts.push(p);
    if (pts.length < e.points.length && pts.length >= (e.type === "curve" ? 2 : 3)) note("repair.duplicate_points");
    else pts = e.points;
    const [first, last] = [pts[0]!, pts[pts.length - 1]!];
    if (e.type === "curve") {
      // A graph can end at the height where it began. Only a loop comes back to the same place.
      if (!e.closed && pts.length >= 4 && normalizedDistance(first, last, doc.space) * Math.SQRT2 <= LOOP_TOL) {
        note("repair.closed");
        return { ...e, points: pts.slice(0, -1), closed: true };
      }
      return { ...e, points: pts };
    }
    if (pts.length >= 4 && dist(first, last) <= least) {
      note("repair.closed");
      pts = pts.slice(0, -1);
    }
    return { ...e, points: pts };
  });

  // Graph paper: when almost every vertex sits near a grid crossing, put it on the crossing.
  const step = doc.space.grid?.minor ?? doc.space.grid?.major;
  if (step) {
    const all = elements.flatMap((e) => (e.type === "polygon" ? e.points : []));
    const near = (v: number) => Math.abs(v / step - Math.round(v / step)) <= 0.08;
    if (all.length >= 3 && all.filter((p) => near(p[0]) && near(p[1])).length / all.length >= 0.8) {
      let moved = 0;
      elements = elements.map((e) => {
        if (e.type !== "polygon") return e;
        return {
          ...e,
          points: e.points.map((p) => {
            if (!near(p[0]) || !near(p[1])) return p;
            const q: Vec2 = [clean(Math.round(p[0] / step) * step), clean(Math.round(p[1] / step) * step)];
            if (!same(p, q)) moved++;
            return q;
          }),
        };
      });
      if (moved) actions.push({ id: "repair.grid", message: `Moved ${moved} ${moved === 1 ? "corner" : "corners"} onto the grid` });
    }
  }

  // Letters are printed beside the corners as read, so name corners before any corner moves.
  const readAt = new Map(elements.flatMap((e) => (e.type === "polygon" ? [[e.id, e.points] as const] : [])));
  const changed = new Set<string>();
  const single = elements.filter((e) => e.type === "polygon").length === 1;
  elements = elements.map((e) => {
    if (e.type !== "polygon") return e;
    // A shape named in its own label (or in the title of a one shape figure) may be snapped from
    // further away, but only toward what that name promises.
    const named = namedShape(`${e.label ?? ""} ${single ? doc.meta.title : ""}`, e.points.length);
    let fixed = regularize(e.points, angleTol, note);
    if (named) {
      const loose = regularize(fixed, NAMED_ANGLE_TOL, note, named);
      if (!loose.every((p, i) => same(p, fixed[i]!))) {
        fixed = loose;
        note("repair.named");
      }
    }
    if (!fixed.every((p, i) => same(p, e.points[i]!))) changed.add(e.id);
    return { ...e, points: fixed.map(cleanPt) };
  });

  // Corners: exact angles and sides, named from the letters printed beside them.
  let landmarks = pruneLandmarks(doc.landmarks, elements);
  for (const e of elements) {
    if (e.type !== "polygon" || e.points.length > 12) continue;
    const given = outlines.names.get(e.id);
    const names = cornerNames(readAt.get(e.id) ?? e.points, elements, landmarks, eps * 4).map((n, i) => n ?? given?.[i] ?? null);
    const own = landmarks.filter((lm) => lm.on?.includes(e.id) && (lm.kind === "corner" || lm.kind === "vertex"));
    if (own.length === 0 && !changed.has(e.id) && names.every((n) => n === null)) continue;
    const auto = names.map((n, i) => n ?? letterName(i));
    // Fall back to A, B, C only when no letter was read at all, so names never repeat.
    const usable = new Set(auto).size === auto.length ? auto : names.map((_, i) => letterName(i));
    const ids = new Set(own.map((lm) => lm.id));
    const { landmarks: corners } = polygonLandmarks(e.id, e.points, usable);
    const unchanged = corners.length === own.length && corners.every((c) => own.some((o) => o.id === c.id && o.say === c.say && same(o.at, c.at)));
    if (unchanged) continue;
    landmarks = [...landmarks.filter((lm) => !ids.has(lm.id) && !corners.some((c) => c.id === lm.id)), ...corners];
    note("repair.corners");
  }
  for (const [id, k] of counts) actions.push({ id, message: GEOMETRY_MESSAGES[id]!(k) });
  return { ...doc, elements, landmarks };
}

/** Names for each corner: a short label element or an existing corner landmark close by. */
function cornerNames(points: Vec2[], elements: Element[], landmarks: Landmark[], reach: number): (string | null)[] {
  const letters = elements.filter((e): e is Extract<Element, { type: "label" }> => e.type === "label" && /^[A-Z][0-9'′]?$/.test(e.text.trim()));
  return points.map((p) => {
    let best: string | null = null;
    let bestD = reach;
    for (const l of letters) {
      const d = dist(l.at, p);
      if (d < bestD) {
        bestD = d;
        best = l.text.trim();
      }
    }
    if (best) return best;
    for (const lm of landmarks) {
      const m = /^(?:corner|vertex|point)\s+([A-Z][0-9'′]?)\b/i.exec(lm.say ?? "");
      if (m && dist(lm.at, p) <= reach / 4) return m[1]!.toUpperCase();
    }
    return null;
  });
}

type Note = (id: string) => void;

const shapes = (k: number) => `${k} ${k === 1 ? "shape" : "shapes"}`;
const GEOMETRY_MESSAGES: Record<string, (k: number) => string> = {
  "repair.duplicate_points": (k) => `Removed repeated points in ${shapes(k)}`,
  "repair.closed": (k) => `Closed ${k === 1 ? "1 outline that" : `${k} outlines that`} ended where ${k === 1 ? "it" : "they"} began`,
  "repair.axis": (k) => `Straightened ${shapes(k)} whose sides were almost level or upright`,
  "repair.parallel": (k) => `Made opposite sides exactly parallel in ${shapes(k)}`,
  "repair.right_angle": (k) => `Made ${k === 1 ? "1 corner an exact right angle" : `${k} corners exact right angles`}`,
  "repair.equal_sides": (k) => `Made almost equal sides exactly equal in ${shapes(k)}`,
  "repair.corners": (k) => `Measured every corner of ${shapes(k)} exactly`,
  "repair.outline": (k) => `Joined separate sides into ${k === 1 ? "1 closed shape" : `${k} closed shapes`}`,
  "repair.named": (k) => `Used the name written on ${shapes(k)} to make ${k === 1 ? "it" : "them"} exact`,
};

/**
 * Sides read as separate segments that close into one loop are one shape: make them a polygon so
 * its corners can be measured and heard as corners. The dots drawn at its corners go too, and their
 * letters ("Vertex A") name the corners.
 */
function outlinesFromSegments(doc: TactileDoc, eps: number, note: Note): { doc: TactileDoc; names: Map<string, (string | null)[]> } {
  const names = new Map<string, (string | null)[]>();
  const segs = doc.elements.filter((e): e is Extract<Element, { type: "segment" }> => e.type === "segment" && !e.arrow);
  if (segs.length < 3) return { doc, names };
  const verts: Vec2[] = [];
  const vertexOf = (p: Vec2) => {
    const i = verts.findIndex((v) => dist(v, p) <= eps);
    if (i >= 0) return i;
    verts.push(p);
    return verts.length - 1;
  };
  const edges = segs.map((s) => ({ s, a: vertexOf(s.from), b: vertexOf(s.to) })).filter((e) => e.a !== e.b);
  const adj = verts.map(() => [] as number[]);
  for (const [k, e] of edges.entries()) {
    adj[e.a]!.push(k);
    adj[e.b]!.push(k);
  }
  const usedEdge = new Set<number>();
  const drop = new Set<string>();
  const added: Element[] = [];
  const ids = new Set(doc.elements.map((e) => e.id));
  for (let start = 0; start < verts.length; start++) {
    if (adj[start]!.length !== 2 || adj[start]!.every((k) => usedEdge.has(k))) continue;
    // Walk the loop; give up on any branch (a corner with three sides is not a simple outline).
    const loop: number[] = [start];
    const loopEdges: number[] = [];
    let at = start;
    let via = -1;
    let closed = false;
    for (let guard = 0; guard <= verts.length; guard++) {
      if (adj[at]!.length !== 2) break;
      const k = adj[at]!.find((x) => x !== via)!;
      const e = edges[k]!;
      const next = e.a === at ? e.b : e.a;
      loopEdges.push(k);
      if (next === start) {
        closed = true;
        break;
      }
      loop.push(next);
      via = k;
      at = next;
    }
    for (const k of loopEdges) usedEdge.add(k);
    if (!closed || loop.length < 3 || loop.length > 12) continue;
    let id = "outline";
    for (let i = 2; ids.has(id); i++) id = `outline-${i}`;
    ids.add(id);
    const points = loop.map((v) => verts[v]!);
    const corner = points.map((p) => doc.elements.find((e): e is Extract<Element, { type: "point" }> => e.type === "point" && dist(e.at, p) <= eps));
    names.set(
      id,
      corner.map((pt) => {
        if (!pt) return null;
        const m = /^(?:(?:vertex|corner|point)\s+)?([A-Z][0-9'′]?)$/i.exec((pt.label ?? "").trim()) ?? /^([A-Z][0-9'′]?)$/.exec(pt.id);
        return m ? m[1]!.toUpperCase() : null;
      }),
    );
    for (const pt of corner) if (pt) drop.add(pt.id);
    for (const k of loopEdges) drop.add(edges[k]!.s.id);
    added.push({ id, type: "polygon", points });
    note("repair.outline");
  }
  if (!added.length) return { doc, names };
  const elements = [...doc.elements.filter((e) => !drop.has(e.id)), ...added];
  return { doc: { ...doc, elements, landmarks: pruneLandmarks(doc.landmarks, elements) }, names };
}

/** What a shape's name promises, when its corner count agrees. */
interface NamedShape {
  equalSides?: boolean;
  rightAngle?: boolean;
  parallel?: boolean;
}
const NAMED_ANGLE_TOL = 15;
const NAMED_SIDE_TOL = 0.3;

function namedShape(text: string, corners: number): NamedShape | null {
  const t = text.toLowerCase();
  if (corners === 3) {
    if (/\bequilateral\b/.test(t)) return { equalSides: true };
    if (/\bright(?:[- ]angled)? triangle\b/.test(t)) return { rightAngle: true };
  }
  if (corners === 4) {
    if (/\bsquare\b/.test(t)) return { parallel: true, rightAngle: true, equalSides: true };
    if (/\brectangle\b/.test(t)) return { parallel: true, rightAngle: true };
    if (/\brhombus\b/.test(t)) return { parallel: true, equalSides: true };
    if (/\bparallelogram\b/.test(t)) return { parallel: true };
  }
  return null;
}

/**
 * Make near-right angles right, near-parallel sides parallel and near-equal sides equal. With a
 * named shape, `tol` is the looser named tolerance and only what the name promises is snapped.
 */
function regularize(input: Vec2[], tol: number, note: Note, named?: NamedShape): Vec2[] {
  let p = input.map((q) => [...q] as Vec2);
  const n = p.length;
  const sides = () => p.map((q, i) => dist(q, p[(i + 1) % n]!));
  const sideTol = named?.equalSides ? NAMED_SIDE_TOL : 0.02;
  const close = (a: number, b: number, rel = sideTol) => Math.abs(a - b) <= rel * Math.max(a, b);
  const near = (a: number, b: number, rel = sideTol) => close(a, b, rel) && Math.abs(a - b) > 1e-9;
  const may = (what: keyof NamedShape) => !named || !!named[what];
  if (named) note = () => {}; // the caller reports one "repair.named" instead

  // Sides drawn almost level or almost upright are level or upright (never from far away).
  let axis = 0;
  for (let i = 0; i < (named ? 0 : n); i++) {
    const a = p[i]!;
    const b = p[(i + 1) % n]!;
    const d = sub(b, a);
    const off = lineAngle(d, [1, 0]);
    if (off > 1e-9 && off <= tol) {
      const y = (a[1] + b[1]) / 2;
      a[1] = y;
      b[1] = y;
      axis++;
    } else if (90 - off > 1e-9 && 90 - off <= tol) {
      const x = (a[0] + b[0]) / 2;
      a[0] = x;
      b[0] = x;
      axis++;
    }
  }
  if (axis) note("repair.axis");

  if (n === 4) {
    const [A, B, C, D] = p as [Vec2, Vec2, Vec2, Vec2];
    const par1 = lineAngle(sub(B, A), sub(C, D));
    const par2 = lineAngle(sub(C, B), sub(D, A));
    if (!may("parallel")) {
      // nothing promised about parallel sides
    } else if (par1 <= tol && par2 <= tol && (par1 > 1e-9 || par2 > 1e-9)) {
      // A parallelogram: keep A, B and D, place C exactly.
      p[2] = add(B, sub(D, A));
      note("repair.parallel");
    } else if (!named && par1 <= tol && par1 > 1e-9 && par2 > tol) {
      p = trapezoid(p, 0, 2);
      note("repair.parallel");
    } else if (!named && par2 <= tol && par2 > 1e-9 && par1 > tol) {
      p = trapezoid(p, 1, 3);
      note("repair.parallel");
    }
    const [a, b, , d] = p as [Vec2, Vec2, Vec2, Vec2];
    if (lineAngle(sub(b, a), sub(p[2]!, d)) <= 1e-9 && lineAngle(sub(p[2]!, b), sub(d, a)) <= 1e-9) {
      // Parallelogram from here on: a near-right corner makes a rectangle, near-equal sides a rhombus.
      const ab = sub(b, a);
      let ad = sub(d, a);
      const right = Math.abs(angleAt(b, a, d) - 90);
      if (may("rightAngle") && right > 1e-9 && right <= tol) {
        const perp: Vec2 = scale([-ab[1], ab[0]], 1 / len(ab));
        ad = scale(perp, Math.sign(cross(ab, ad)) * len(ad));
        note("repair.right_angle");
      }
      if (may("equalSides") && near(len(ab), len(ad))) {
        ad = scale(ad, len(ab) / len(ad));
        note("repair.equal_sides");
      }
      p = [a, b, add(b, ad), add(a, ad)];
    }
  }

  if (n === 3) {
    const s = sides(); // s[0] = AB, s[1] = BC, s[2] = CA
    const allClose = close(s[0]!, s[1]!) && close(s[1]!, s[2]!) && close(s[0]!, s[2]!, sideTol + 0.01);
    if (may("equalSides") && allClose && (near(s[0]!, s[1]!) || near(s[1]!, s[2]!) || near(s[0]!, s[2]!))) {
      const [A, B, C] = p as [Vec2, Vec2, Vec2];
      const ab = sub(B, A);
      const h = (len(ab) * Math.sqrt(3)) / 2;
      const perp: Vec2 = scale([-ab[1], ab[0]], Math.sign(cross(ab, sub(C, A))) / len(ab));
      p[2] = add(scale(add(A, B), 0.5), scale(perp, h));
      note("repair.equal_sides");
    } else if (!named) {
      // Isosceles: the corner between two almost equal sides moves onto the middle line of the base.
      for (let i = 0; i < 3; i++) {
        const prev = (i + 2) % 3;
        if (!near(s[prev]!, s[i]!)) continue;
        const apex = p[i]!;
        const a = p[prev]!;
        const b = p[(i + 1) % 3]!;
        const m = scale(add(a, b), 0.5);
        const base = sub(b, a);
        const along = dot(sub(apex, m), base) / dot(base, base);
        p[i] = sub(apex, scale(base, along));
        note("repair.equal_sides");
        break;
      }
    }
    // A near-right corner moves onto the circle whose diameter is the opposite side (Thales).
    const offs = [0, 1, 2].map((i) => Math.abs(angleAt(p[(i + 2) % 3]!, p[i]!, p[(i + 1) % 3]!) - 90));
    const closest = offs.indexOf(Math.min(...offs));
    for (const i of may("rightAngle") ? [closest] : []) {
      const a = p[(i + 2) % 3]!;
      const b = p[(i + 1) % 3]!;
      const off = offs[i]!;
      if (off <= 1e-9 || off > tol) continue;
      const m = scale(add(a, b), 0.5);
      const r = dist(a, b) / 2;
      const v = sub(p[i]!, m);
      p[i] = add(m, scale(v, r / len(v)));
      note("repair.right_angle");
      break;
    }
  }
  return p;
}

/** Turn side j about its middle so it runs exactly parallel to side i (keeping its length). */
function trapezoid(p: Vec2[], i: number, j: number): Vec2[] {
  const n = p.length;
  const a = p[i]!;
  const b = p[(i + 1) % n]!;
  const c = p[j]!;
  const d = p[(j + 1) % n]!;
  const dir = scale(sub(b, a), 1 / dist(a, b));
  const sign = Math.sign(dot(sub(d, c), dir)) || 1;
  const half = dist(c, d) / 2;
  const m = scale(add(c, d), 0.5);
  const out = [...p];
  out[j] = sub(m, scale(dir, sign * half));
  out[(j + 1) % n] = add(m, scale(dir, sign * half));
  return out;
}
