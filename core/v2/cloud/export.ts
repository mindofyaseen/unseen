import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { catalog as defaultCatalog, type Catalog } from "./catalog";
import { CloudGraphError } from "./simulator";
import { nodeName, resolveNode, validateGraph, type CloudGraph } from "./graph";

/**
 * AWS Playground by Ear: turns a plan into a Tactile document so the same diagram can be felt on
 * swell paper, a slate guide, a glue stencil or a printed relief. The layout is deterministic:
 * columns follow the number of links from the nearest visitor or device, rows follow plan order.
 */

/** Space between columns and rows in document units. */
export const LAYOUT = { columnGap: 4, rowGap: 3, margin: 2 } as const;

/** Tactile element ids must start with a letter, so every plan id gets a safe prefix. */
const elementId = (id: string) => `n_${id}`;

/** Links from the nearest actor for every node. Nodes no actor reaches go in the first column after the deepest one. */
export function depths(graph: CloudGraph): Map<string, number> {
  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const n of graph.nodes) {
    if (n.actor !== undefined) {
      depth.set(n.id, 0);
      queue.push(n.id);
    }
  }
  while (queue.length) {
    const id = queue.shift()!;
    const d = depth.get(id)!;
    for (const e of graph.edges) {
      if (e.from === id && !depth.has(e.to)) {
        depth.set(e.to, d + 1);
        queue.push(e.to);
      }
    }
  }
  const deepest = Math.max(-1, ...depth.values());
  for (const n of graph.nodes) if (!depth.has(n.id)) depth.set(n.id, deepest + 1);
  return depth;
}

/** Grid position of every node: [column, row] as document coordinates. */
export function layout(graph: CloudGraph): Map<string, [number, number]> {
  const depth = depths(graph);
  const rowsUsed = new Map<number, number>();
  const at = new Map<string, [number, number]>();
  for (const n of graph.nodes) {
    const col = depth.get(n.id)!;
    const row = rowsUsed.get(col) ?? 0;
    rowsUsed.set(col, row + 1);
    at.set(n.id, [col * LAYOUT.columnGap, row === 0 ? 0 : -row * LAYOUT.rowGap]);
  }
  return at;
}

/** Builds a checked Tactile document from a valid plan. Throws when the plan or the document is invalid. */
export function toTactileDoc(graph: CloudGraph, title: string, cat: Catalog = defaultCatalog): TactileDoc {
  const check = validateGraph(graph, cat);
  if (!check.ok) throw new CloudGraphError(check.issues);
  if (!graph.nodes.length) throw new Error("A plan needs at least one part before it can be printed.");
  const at = layout(graph);
  const xs = [...at.values()].map((p) => p[0]);
  const ys = [...at.values()].map((p) => p[1]);
  const m = LAYOUT.margin;
  const elements: unknown[] = [];
  for (const n of graph.nodes) {
    const r = resolveNode(n, cat)!;
    const name = nodeName(r);
    const what = r.kind === "service" ? r.service.oneLine : r.actor.oneLine;
    elements.push({ id: elementId(n.id), type: "node", at: at.get(n.id), label: `${name}. ${what}`.slice(0, 200), brailleCaption: name.slice(0, 80) });
  }
  graph.edges.forEach((e, i) => {
    const from = nodeName(resolveNode(graph.nodes.find((n) => n.id === e.from)!, cat)!);
    const to = nodeName(resolveNode(graph.nodes.find((n) => n.id === e.to)!, cat)!);
    elements.push({ id: `e${i + 1}`, type: "edge", from: elementId(e.from), to: elementId(e.to), directed: true, label: `${from} sends work to ${to}`.slice(0, 200) });
  });
  const top = Math.max(...ys) + m / 2;
  elements.push({ id: "title", type: "label", at: [Math.min(...xs), top], text: title.slice(0, 500) });
  const doc = {
    schema: "unseen.tactile/v1",
    id: `cloud-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "plan"}`,
    meta: { title: title.slice(0, 200), subject: "cs.cloud", source: { kind: "manual" }, confidence: "high" },
    space: {
      dimensions: 2,
      x: { min: Math.min(...xs) - m, max: Math.max(...xs) + m },
      y: { min: Math.min(...ys) - m, max: top + m },
    },
    elements,
  };
  const parsed = parseTactileDoc(doc);
  if (!parsed.ok) throw new Error(`The plan did not make a valid tactile document: ${parsed.issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  return parsed.doc;
}
