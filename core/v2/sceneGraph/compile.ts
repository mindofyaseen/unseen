import { curveStrokes, curvesOf, keyPoints, type Curve } from "@unseen/engine";
import type { Element, SceneLayer, SceneLineStyle, TactileDoc } from "@unseen/tactile-schema";
import { SCENE_SCHEMA_ID, type SceneGap, type SceneGraph, type SceneHole, type SceneItem, type SceneRole } from "./types";

/**
 * Scene graph v2 (Unseen 2.0, item 1.1). One checked Tactile document becomes one scene: every item
 * with its layer, line style and Braille caption, every gap and hole of every curve, and the key
 * points. Sound, touch, Braille and every export read the scene, never an image or a model's words.
 * The same document always gives the same scene.
 *
 * Layers follow the advice to cut the load of a tactile graphic by weeding, segmenting and
 * pretraining: explore the shape first, then add what places it, then the detail (Burihan et al.,
 * IJIREV 8(25), 2026; Mayer and Moreno 2003). Which item goes on which layer is our own design.
 */

const LINE_TYPES = new Set<Element["type"]>(["function", "curve", "segment", "polygon", "edge"]);

/** What an element is for. A point is a key point; a label is text; everything else is the shape. */
function roleOf(el: Element): SceneRole {
  if (el.type === "point") return "keypoint";
  if (el.type === "label") return "text";
  return "shape";
}

const DEFAULT_LAYER: Record<SceneRole, SceneLayer> = { shape: 1, reference: 2, keypoint: 2, text: 3 };

/** The caption a label gives itself when the author wrote none: its text, as long as one display line. */
const CAPTION_CELLS = 40;
function defaultCaption(el: Element): string | null {
  const text = el.type === "label" ? el.text : el.label;
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= CAPTION_CELLS ? t : `${t.slice(0, CAPTION_CELLS - 1).replace(/\s+\S*$/, "")}…`;
}

function itemOf(el: Element): SceneItem {
  const role = roleOf(el);
  const lineStyle: SceneLineStyle | null = LINE_TYPES.has(el.type) ? (el.lineStyle ?? "solid") : null;
  return {
    id: el.id,
    kind: el.type,
    role,
    layer: el.layer ?? DEFAULT_LAYER[role],
    lineStyle,
    brailleCaption: el.brailleCaption ?? defaultCaption(el),
    authored: el.layer !== undefined || el.lineStyle !== undefined || el.brailleCaption !== undefined,
  };
}

/** Where a curve is not drawn between its strokes, and why. */
function gapsOf(curve: Curve, doc: TactileDoc): SceneGap[] {
  const strokes = curveStrokes(curve.f, curve.a, curve.b, doc.space.y);
  const gaps: SceneGap[] = [];
  const { y } = doc.space;
  const kindAt = (x: number): SceneGap["kind"] => {
    const v = curve.f(x);
    if (!Number.isFinite(v)) return "undefined";
    return v < y.min || v > y.max ? "off_view" : "jump";
  };
  const add = (from: number, to: number) => {
    if (!(to > from)) return;
    gaps.push({ elementId: curve.id, kind: kindAt((from + to) / 2), from: round(from), to: round(to) });
  };
  if (strokes.length === 0) {
    add(curve.a, curve.b);
    return gaps;
  }
  add(curve.a, strokes[0]![0]![0]);
  for (let i = 0; i + 1 < strokes.length; i++) {
    const end = strokes[i]!.at(-1)![0];
    const start = strokes[i + 1]![0]![0];
    // A pole leaves a gap of no width between the strokes on either side: it is still a jump.
    if (start > end) add(end, start);
    else gaps.push({ elementId: curve.id, kind: "jump", from: round(end), to: round(start) });
  }
  add(strokes.at(-1)!.at(-1)![0], curve.b);
  return gaps;
}

/**
 * Single missing points that sampling steps over: places where the formula has no value while both
 * sides agree, as at x = 1 on (x^2 - 1)/(x - 1). Looked for at the round places a textbook uses (whole
 * numbers, halves and the grid), so the search is bounded and the same every time.
 */
function holesOf(curve: Curve, doc: TactileDoc): SceneHole[] {
  const { x, y, grid } = doc.space;
  const steps = [0.5, grid?.minor, grid?.major].filter((s): s is number => !!s && s > 0);
  const step = Math.min(...steps);
  const span = curve.b - curve.a;
  if (!(span / step <= 4000)) return [];
  const eps = Math.max(1e-6, span * 1e-6);
  const tolerance = (y.max - y.min) * 1e-3;
  const holes: SceneHole[] = [];
  const first = Math.ceil(curve.a / step) * step;
  for (let px = first; px < curve.b; px += step) {
    const at = round(px);
    if (at <= curve.a || at >= curve.b || at < x.min || at > x.max) continue;
    if (Number.isFinite(curve.f(at))) continue;
    const left = curve.f(at - eps);
    const right = curve.f(at + eps);
    if (!Number.isFinite(left) || !Number.isFinite(right) || Math.abs(left - right) > tolerance) continue;
    const value = round((left + right) / 2);
    if (value >= y.min && value <= y.max) holes.push({ elementId: curve.id, at: [at, value] });
  }
  return holes;
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;

/** The scene of a checked document, for the given slider values. */
export function compileScene(doc: TactileDoc, values: Readonly<Record<string, number>> = {}): SceneGraph {
  const items: SceneItem[] = [];
  const hasAxes = !doc.elements.every((e) => e.type === "node" || e.type === "edge" || e.type === "label");
  if (hasAxes) {
    for (const axis of ["x", "y"] as const) {
      const a = doc.space[axis];
      items.push({ id: `axis-${axis}`, kind: "axis", role: "reference", layer: 2, lineStyle: "solid", brailleCaption: a.label ?? axis, authored: false });
    }
  }
  if (doc.space.grid) items.push({ id: "grid", kind: "grid", role: "text", layer: 3, lineStyle: "dotted", brailleCaption: null, authored: false });
  for (const el of doc.elements) items.push(itemOf(el));

  const curves = curvesOf(doc, values);
  const gaps = curves.flatMap((c) => gapsOf(c, doc));
  const holes = curves.flatMap((c) => holesOf(c, doc));
  const points = keyPoints(doc, values).map((lm) => ({ id: lm.id, kind: lm.kind, at: lm.at, on: lm.on ?? [] }));
  for (const lm of points) {
    if (!items.some((i) => i.id === lm.id)) items.push({ id: lm.id, kind: "landmark", role: "keypoint", layer: 2, lineStyle: null, brailleCaption: null, authored: false });
  }

  const layers: Record<SceneLayer, string[]> = { 1: [], 2: [], 3: [] };
  for (const layer of [1, 2, 3] as const) layers[layer] = items.filter((i) => i.layer <= layer).map((i) => i.id);

  return { schema: SCENE_SCHEMA_ID, docId: doc.id, title: doc.meta.title, items, layers, gaps, holes, keyPoints: points };
}

/** The items a layer shows. */
export function itemsOn(scene: SceneGraph, layer: SceneLayer): SceneItem[] {
  const ids = new Set(scene.layers[layer]);
  return scene.items.filter((i) => ids.has(i.id));
}
