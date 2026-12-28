import { verifyTactileDoc, type VerificationReport } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { compileScene, itemsOn } from "./compile";
import type { SceneGraph, SceneIssue } from "./types";

/**
 * The gate in front of sound and every export (Unseen 2.0, item 1.1). A diagram passes only when:
 *  1. it is a valid Tactile document,
 *  2. the engine's own checks find nothing wrong (a "fail" in verifyTactileDoc),
 *  3. its scene holds together: layer 1 has a shape, and every Braille caption can be written in UEB.
 * Warnings pass and travel with the scene. Nothing here calls a model, so the answer is the same
 * everywhere: in the browser, on the server and in CI.
 *
 * Our rule: tactile output is compiled only from this checked scene, never from an image a model
 * redrew, because a redrawn picture can change what the diagram means.
 */

export type GateResult =
  | { ok: true; doc: TactileDoc; scene: SceneGraph; report: VerificationReport; warnings: SceneIssue[] }
  | { ok: false; issues: SceneIssue[] };

/** Print characters UEB can write. Anything else (another script, emoji) cannot go on a Braille label. */
const UEB_WRITABLE = /^[A-Za-z0-9 .,;:!?'"()[\]{}+\-=/*^%<>&@#$°±×÷·…_|~²³√πθαβγδΔλμσΣΩ∞≤≥≠≈]+$/u;
/** One line of a 40 cell display. */
const ONE_LINE = 40;

export function sceneIssues(doc: TactileDoc, scene: SceneGraph): { fails: SceneIssue[]; warnings: SceneIssue[] } {
  const fails: SceneIssue[] = [];
  const warnings: SceneIssue[] = [];
  if (!itemsOn(scene, 1).some((i) => i.role === "shape")) {
    fails.push({ stage: "scene", message: "Layer 1 shows nothing: at least one curve, shape or structure must be on layer 1." });
  }
  for (const item of scene.items) {
    const caption = item.brailleCaption;
    if (!caption) continue;
    const el = doc.elements.find((e) => e.id === item.id);
    if (!UEB_WRITABLE.test(caption)) {
      // An author's caption must be right. A label's own text in another script is simply not captioned.
      const issue = { stage: "scene" as const, elementId: item.id, message: `The Braille caption "${caption}" has characters that UEB Braille cannot write.` };
      if (el?.brailleCaption) fails.push(issue);
      else warnings.push(issue);
    } else if ([...caption].length > ONE_LINE) {
      warnings.push({ stage: "scene", elementId: item.id, message: `The Braille caption of ${item.id} is longer than one line of a ${ONE_LINE} cell display.` });
    }
  }
  return { fails, warnings };
}

/** Parse, check and compile. Sound and exports start only from `ok: true`. */
export function gateScene(input: unknown, values: Readonly<Record<string, number>> = {}): GateResult {
  const parsed = parseTactileDoc(input);
  if (!parsed.ok) return { ok: false, issues: parsed.issues.map((i) => ({ stage: "schema", path: i.path, message: i.message })) };
  const doc = parsed.doc;
  const report = verifyTactileDoc(doc);
  const failed = report.checks.filter((c) => c.status === "fail");
  if (failed.length) return { ok: false, issues: failed.map((c) => ({ stage: "verify", message: c.message, elementId: c.elementId })) };
  const scene = compileScene(doc, values);
  const { fails, warnings } = sceneIssues(doc, scene);
  if (fails.length) return { ok: false, issues: fails };
  return {
    ok: true,
    doc,
    scene,
    report,
    warnings: [...report.checks.filter((c) => c.status === "warn").map((c) => ({ stage: "verify" as const, message: c.message, elementId: c.elementId })), ...warnings],
  };
}
