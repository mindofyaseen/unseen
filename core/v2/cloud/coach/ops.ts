import { z } from "zod";
import { catalog as defaultCatalog, type Catalog } from "../catalog";
import { nodeName, resolveNode, validateEdge, validateGraph, type CloudGraph, type CloudNode } from "../graph";

/**
 * Cloud coach: small build steps a voice coach or a model may ask for. Each step is checked on
 * its own and every refusal says why in one calm sentence, so nothing changes by surprise.
 */

const Id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const Label = z.string().min(1).max(60);

export const BuildOp = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), service: z.string().min(1).max(60), id: Id.optional(), label: Label.optional() }),
  z.strictObject({ op: z.literal("connect"), from: Id, to: Id }),
  z.strictObject({ op: z.literal("remove"), id: Id }),
  z.strictObject({ op: z.literal("rename"), id: Id, label: Label }),
]);
export type BuildOp = z.infer<typeof BuildOp>;

/** The most steps one request may carry. */
export const MAX_OPS = 5;
export const BuildOps = z.array(BuildOp).max(MAX_OPS);
export type BuildOps = z.infer<typeof BuildOps>;

export interface OpsResult {
  graph: CloudGraph;
  done: string[];
  refused: { op: BuildOp; reason: string }[];
}

/** A stable new id: the service id and the smallest free number, such as lambda-1. */
function freshId(graph: CloudGraph, service: string): string {
  const base = service.slice(0, 36);
  for (let n = 1; ; n++) {
    const id = `${base}-${n}`;
    if (!graph.nodes.some((x) => x.id === id)) return id;
  }
}

type Step = { graph: CloudGraph; said: string } | { reason: string };

function step(graph: CloudGraph, op: BuildOp, cat: Catalog): Step {
  const find = (id: string) => graph.nodes.find((n) => n.id === id);
  const spoken = (n: CloudNode) => {
    const r = resolveNode(n, cat);
    return r ? nodeName(r) : n.id;
  };
  switch (op.op) {
    case "add": {
      const service = cat.byId(op.service);
      const actor = service ? undefined : cat.actorById(op.service);
      if (!service && !actor) return { reason: `The playground has no part called ${op.service}.` };
      if (op.id && find(op.id)) return { reason: `A part called ${op.id} is already in the plan. Pick another name.` };
      const id = op.id ?? freshId(graph, op.service);
      const node: CloudNode = service ? { id, service: service.id } : { id, actor: actor!.id };
      if (op.label) node.label = op.label;
      return { graph: { ...graph, nodes: [...graph.nodes, node] }, said: `Added ${spoken(node)} as ${id}.` };
    }
    case "connect": {
      const from = find(op.from);
      const to = find(op.to);
      if (!from) return { reason: `There is no part called ${op.from} in the plan.` };
      if (!to) return { reason: `There is no part called ${op.to} in the plan.` };
      if (graph.edges.some((e) => e.from === op.from && e.to === op.to)) return { reason: `${spoken(from)} already sends to ${spoken(to)}.` };
      const check = validateEdge(graph, { from: op.from, to: op.to }, cat);
      if (!check.ok) return { reason: check.reason };
      const next = { ...graph, edges: [...graph.edges, { from: op.from, to: op.to }] };
      const whole = validateGraph(next, cat);
      if (!whole.ok) return { reason: whole.issues[0]?.message ?? "That link would break the plan." };
      return { graph: next, said: `${spoken(from)} now sends to ${spoken(to)}.` };
    }
    case "remove": {
      const n = find(op.id);
      if (!n) return { reason: `There is no part called ${op.id} to remove.` };
      const next = { ...graph, nodes: graph.nodes.filter((x) => x.id !== op.id), edges: graph.edges.filter((e) => e.from !== op.id && e.to !== op.id) };
      return { graph: next, said: `Removed ${spoken(n)} and its links.` };
    }
    case "rename": {
      const n = find(op.id);
      if (!n) return { reason: `There is no part called ${op.id} to rename.` };
      const before = spoken(n);
      const next = { ...graph, nodes: graph.nodes.map((x) => (x.id === op.id ? { ...x, label: op.label } : x)) };
      return { graph: next, said: `Renamed ${before} to ${op.label}.` };
    }
  }
}

/**
 * Applies up to five steps in order. A step that does not parse or does not fit is refused with
 * a reason and the plan stays as it was for that step. Steps past the fifth are refused.
 */
export function applyOps(graph: CloudGraph, ops: readonly BuildOp[], cat: Catalog = defaultCatalog): OpsResult {
  let current = graph;
  const done: string[] = [];
  const refused: OpsResult["refused"] = [];
  ops.forEach((raw, i) => {
    if (i >= MAX_OPS) {
      refused.push({ op: raw, reason: `Only ${MAX_OPS} steps fit in one go. Ask for the rest next.` });
      return;
    }
    const parsed = BuildOp.safeParse(raw);
    if (!parsed.success) {
      refused.push({ op: raw, reason: "That step is not one the playground understands." });
      return;
    }
    const r = step(current, parsed.data, cat);
    if ("reason" in r) refused.push({ op: raw, reason: r.reason });
    else {
      current = r.graph;
      done.push(r.said);
    }
  });
  return { graph: current, done, refused };
}
