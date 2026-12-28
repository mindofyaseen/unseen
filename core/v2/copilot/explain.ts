import { speakNumber, speakPoint, translateSpeech } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { compileProsody, toPlainText } from "../prosody/prosody";
import type { SceneGraph } from "../sceneGraph";

/**
 * The grounded explainer (Unseen 2.0, item 2.1): what the diagram is, built only from the checked
 * scene. Formulas are read through the prosody compiler, so they sound the way a teacher reads them.
 * Every number comes from the engine; nothing here comes from a model, so it cannot drift.
 */
const KIND_WORDS: Record<string, string> = { root: "crosses the x axis", min: "lowest point", max: "highest point", vertex: "turning point", "y-intercept": "crosses the y axis", intersection: "two curves meet", node: "node", point: "point" };

export function explainScene(doc: TactileDoc, scene: SceneGraph, lang: "en" | "ur" = "en"): string[] {
  const lines: string[] = [];
  const shapes = scene.items.filter((i) => i.role === "shape");
  lines.push(`${doc.meta.title}. ${shapes.length} ${shapes.length === 1 ? "shape" : "shapes"}.`);
  for (const el of doc.elements) {
    if (el.type !== "function") continue;
    let spoken = el.expr;
    try {
      spoken = toPlainText(compileProsody(el.expr));
    } catch {
      // A formula the reader cannot parse is read as written.
    }
    const style = scene.items.find((i) => i.id === el.id)?.lineStyle;
    lines.push(`${el.label ?? el.id}: y equals ${spoken}${style && style !== "solid" ? `, ${style} line` : ""}.`);
  }
  const counts = new Map<string, number>();
  for (const k of scene.keyPoints) counts.set(k.kind, (counts.get(k.kind) ?? 0) + 1);
  for (const [kind, n] of counts) {
    const at = scene.keyPoints.filter((k) => k.kind === kind).slice(0, 3).map((k) => speakPoint(k.at)).join("; ");
    lines.push(`${n} ${KIND_WORDS[kind] ?? kind}: ${at}${n > 3 ? " and more" : ""}.`);
  }
  for (const g of scene.gaps.filter((x) => x.kind === "undefined").slice(0, 3)) lines.push(`${g.elementId} has no value from x ${speakNumber(g.from)} to ${speakNumber(g.to)}.`);
  for (const h of scene.holes.slice(0, 3)) lines.push(`${h.elementId} has a single missing point at ${speakPoint(h.at)}.`);
  if (scene.gaps.some((g) => g.kind === "jump")) lines.push("A curve jumps: listen for the gap sound.");
  return lang === "en" ? lines : lines.map((l) => translateSpeech(l, "ur"));
}
