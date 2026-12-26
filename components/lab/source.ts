import { presetById } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/** Where the server can load a diagram from, for tours and the tutor (API_HANDOFF, "Guided audio tours"). */
export type DocSource =
  | { kind: "preset"; id: string }
  | { kind: "topic"; id: string }
  | { kind: "library"; id: string }
  | { kind: "job"; id: string }
  | {
      kind: "equation";
      equations: string[];
      xRange?: [number, number];
      yRange?: [number, number];
    };

/**
 * The trusted source for a diagram: a preset by its id, an equation diagram rebuilt from its
 * equations, or the one the page loaded it from. Null means the server cannot vouch for it: tours
 * use the browser voice and the tutor answers only what the engine can calculate.
 */
export function sourceFor(
  doc: TactileDoc,
  loadedFrom?: DocSource | null,
): DocSource | null {
  if (loadedFrom) return loadedFrom;
  if (presetById(doc.id)) return { kind: "preset", id: doc.id };
  if (doc.meta.source.kind === "equation") {
    const equations = doc.elements
      .flatMap((e) => (e.type === "function" ? [e.expr] : []))
      .slice(0, 4);
    if (equations.length)
      return {
        kind: "equation",
        equations,
        xRange: [doc.space.x.min, doc.space.x.max],
        yRange: [doc.space.y.min, doc.space.y.max],
      };
  }
  return null;
}
