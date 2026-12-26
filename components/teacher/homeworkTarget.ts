import { drawBackTask } from "@unseen/engine";
import type { TactileDoc, Task } from "@unseen/tactile-schema";

export type Kind = Task["kind"];
export const KINDS: { id: Kind; label: string }[] = [
  { id: "move_landmark", label: "Find one point" },
  { id: "mark_points", label: "Mark several points" },
  { id: "set_params", label: "Set values" },
  { id: "connect", label: "Draw back the connections" },
  { id: "free", label: "Free exploration (you review it)" },
];

type P2 = [number, number];

/** "2, -1" or "(2, -1)" as a point, or null. A text alternative to placing a point. */
export function parsePoint(text: string): P2 | null {
  const m = text
    .trim()
    .replace(/^\(|\)$/g, "")
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  return m.length === 2 && m.every(Number.isFinite) ? [m[0]!, m[1]!] : null;
}

/** Why a target point cannot be reached on this diagram, or null when it can. */
export function unreachable(doc: TactileDoc, p: P2): string | null {
  const { x, y } = doc.space;
  if (p[0] < x.min || p[0] > x.max)
    return `x ${p[0]} is outside the diagram's x range, ${x.min} to ${x.max}.`;
  if (p[1] < y.min || p[1] > y.max)
    return `y ${p[1]} is outside the diagram's y range, ${y.min} to ${y.max}.`;
  return null;
}

export interface Draft {
  kind: Kind;
  prompt: string;
  points: P2[];
  values: Record<string, number>;
}

/**
 * The homework's task from the builder, or the problems to fix: each unreachable point is named on
 * its own row and the others are kept (Motion Guide, "Build homework").
 */
export function buildTask(
  doc: TactileDoc,
  d: Draft,
):
  | { ok: true; doc: TactileDoc; task: Task }
  | { ok: false; errors: string[]; rows: Record<number, string> } {
  const prompt = d.prompt.trim();
  const rows: Record<number, string> = {};
  d.points.forEach((p, i) => {
    const why = unreachable(doc, p);
    if (why) rows[i] = why;
  });
  const errors: string[] = [];
  if (Object.keys(rows).length)
    errors.push("A point students must reach is outside the diagram.");
  switch (d.kind) {
    case "move_landmark":
      if (d.points.length !== 1)
        errors.push("Choose the one point students must find.");
      break;
    case "mark_points":
      if (!d.points.length)
        errors.push("Choose at least one point students must mark.");
      break;
    case "set_params":
      if (!doc.params.length)
        errors.push(
          "This diagram has no values to set. Choose one with sliders.",
        );
      break;
    case "connect":
      if (!doc.elements.some((e) => e.type === "node"))
        errors.push(
          "Draw back needs a circuit, a tree or another diagram with junctions.",
        );
      break;
    case "free":
      break;
  }
  if (errors.length) return { ok: false, errors, rows };
  if (d.kind === "connect") {
    const built = drawBackTask(doc, prompt || undefined);
    return { ok: true, doc: built.doc, task: built.task };
  }
  const task: Task =
    d.kind === "move_landmark"
      ? {
          kind: d.kind,
          prompt: prompt || "Move the point to the answer, then submit.",
          target: { at: d.points[0] },
        }
      : d.kind === "mark_points"
        ? {
            kind: d.kind,
            prompt:
              prompt || `Mark all ${d.points.length} points, then submit.`,
            target: { points: d.points },
          }
        : d.kind === "set_params"
          ? {
              kind: d.kind,
              prompt: prompt || "Set the values, then submit.",
              target: {
                values: Object.fromEntries(
                  doc.params.map((q) => [q.id, d.values[q.id] ?? q.value]),
                ),
              },
            }
          : {
              kind: "free",
              prompt: prompt || "Explore the diagram, then submit.",
            };
  return { ok: true, doc, task };
}
