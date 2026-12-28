import type { SceneLayer } from "@unseen/tactile-schema";
import { itemsOn, type SceneGraph } from "../sceneGraph";

/**
 * The three layer explorer (Unseen 2.0, item 1.2). Layer 1 is the shape alone, layer 2 adds what
 * places it (axes and key points), layer 3 adds the detail (grid, labels and Braille). A student
 * starts on layer 1 and adds detail when ready: the advice of IJIREV 8(25) 2026 and of Mayer and
 * Moreno 2003 to cut load by segmenting. Which sounds play on which layer is our design.
 */
export interface LayerView {
  layer: SceneLayer;
  /** Curve tones and shapes are heard. Always true: layer 1 is the shape. */
  shapes: true;
  /** Axis crossings tick and key points can be visited with L and X. */
  keyPoints: boolean;
  axes: boolean;
  /** Grid lines tick while moving. */
  grid: boolean;
  /** Labels are read and Braille captions are sent to the display. */
  labels: boolean;
  /** What the layer shows, in words, for the announcement. */
  count: { shapes: number; keyPoints: number; labels: number };
}

export function layerView(scene: SceneGraph, layer: SceneLayer): LayerView {
  const items = itemsOn(scene, layer);
  return {
    layer,
    shapes: true,
    keyPoints: layer >= 2,
    axes: layer >= 2,
    grid: layer >= 3,
    labels: layer >= 3,
    count: {
      shapes: items.filter((i) => i.role === "shape").length,
      keyPoints: layer >= 2 ? scene.keyPoints.length : 0,
      labels: items.filter((i) => i.role === "text" && i.kind !== "grid").length,
    },
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the app says when the layer changes. */
export function announceLayer(scene: SceneGraph, layer: SceneLayer, lang: "en" | "ur" = "en"): string {
  const v = layerView(scene, layer);
  if (lang === "ur") {
    const parts = [`پرت ${layer}`, `${v.count.shapes} شکلیں`];
    if (v.keyPoints) parts.push(`محور اور ${v.count.keyPoints} اہم نقطے`);
    if (v.labels) parts.push(`جالی اور ${v.count.labels} لیبل`);
    return `${parts.join("، ")}۔`;
  }
  const name = layer === 1 ? "the shape only" : layer === 2 ? "shape, axes and key points" : "everything, with grid and labels";
  const parts = [`Layer ${layer}: ${name}`, plural(v.count.shapes, "shape", "shapes")];
  if (v.keyPoints) parts.push(plural(v.count.keyPoints, "key point", "key points"));
  if (v.labels) parts.push(plural(v.count.labels, "label", "labels"));
  return `${parts.join(". ")}.`;
}

/**
 * The next step a student can take on this layer, said after the layer in the Lab: a newcomer does not
 * know the keys yet (persona simulator, 2026-12-28). Not part of announceLayer, which other pages list.
 */
export function layerHint(scene: SceneGraph, layer: SceneLayer, lang: "en" | "ur" = "en"): string {
  const walkable = scene.items.some((i) => i.kind === "node");
  const v = layerView(scene, layer);
  if (lang === "ur") {
    if (walkable) return "نقطہ بہ نقطہ چلنے کے لیے T دبائیں، یہاں تک کہ واک موڈ آ جائے۔";
    if (v.keyPoints && v.count.keyPoints) return "اگلے اہم نقطے کے لیے L دبائیں۔";
    return layer === 1 && scene.keyPoints.length ? "اہم نقطوں کے لیے 2 دبائیں۔" : "";
  }
  if (walkable) return "Press T until walk mode to go from one part to the next.";
  if (v.keyPoints && v.count.keyPoints) return "Press L for the next key point.";
  return layer === 1 && scene.keyPoints.length ? "Press 2 to add the key points." : "";
}
