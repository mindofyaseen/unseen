import { z } from "zod";
import { CONCEPT_LABEL, catalog as defaultCatalog, type Actor, type Catalog, type Service } from "./catalog";

/**
 * AWS Playground by Ear: the plan a student builds. A plan is parts (nodes) joined by links
 * (edges). A link means "sends work to", from the caller to the part it calls. For network parts
 * a link means "holds or routes to". Every check below answers in calm words a screen reader can
 * say, so a blocked link teaches instead of scolding.
 */

const NodeId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "a node id uses letters, digits, dash or underscore");

export const NodeConfig = z.strictObject({
  /** Copies running side by side. Defaults to 1. */
  replicas: z.number().int().min(1).max(100).optional(),
  /** True when this part keeps answers it has already given, like a cache in front. */
  cached: z.boolean().optional(),
  /** A second region where a copy of this part runs. */
  region: z.string().min(1).max(40).optional(),
});
export type NodeConfig = z.infer<typeof NodeConfig>;

export const CloudNode = z
  .strictObject({
    id: NodeId,
    service: z.string().min(1).optional(),
    actor: z.string().min(1).optional(),
    label: z.string().min(1).max(60).optional(),
    config: NodeConfig.optional(),
  })
  .refine((n) => (n.service === undefined) !== (n.actor === undefined), { message: "a node is either a service or an actor" });
export type CloudNode = z.infer<typeof CloudNode>;

export const CloudEdge = z.strictObject({ from: NodeId, to: NodeId });
export type CloudEdge = z.infer<typeof CloudEdge>;

export const CloudGraph = z.strictObject({
  nodes: z.array(CloudNode).max(200),
  edges: z.array(CloudEdge).max(1000),
  /** Regions the app is deployed in. Defaults to one region named "main". */
  regions: z.array(z.string().min(1).max(40)).min(1).max(10).optional(),
});
export type CloudGraph = z.infer<typeof CloudGraph>;

export type ResolvedNode = { node: CloudNode; kind: "service"; service: Service } | { node: CloudNode; kind: "actor"; actor: Actor };

export type IssueCode =
  | "schema"
  | "duplicate-node"
  | "unknown-service"
  | "unknown-actor"
  | "unknown-node"
  | "self-loop"
  | "into-actor"
  | "blocked"
  | "not-allowed"
  | "duplicate-edge"
  | "cycle";

export interface GraphIssue {
  code: IssueCode;
  message: string;
  nodeId?: string;
  from?: string;
  to?: string;
}

export type LinkCheck = { ok: true } | { ok: false; code: "blocked" | "not-allowed" | "into-actor" | "unknown-node"; reason: string };

const joinOr = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`);

/** The name a part is spoken by: its label, else its service or actor name. */
export function nodeName(r: ResolvedNode): string {
  return r.node.label ?? (r.kind === "service" ? r.service.name : r.actor.name);
}

/** Finds the service or actor behind a node, or undefined when it is not in the catalog. */
export function resolveNode(node: CloudNode, cat: Catalog = defaultCatalog): ResolvedNode | undefined {
  if (node.service !== undefined) {
    const service = cat.byId(node.service);
    return service ? { node, kind: "service", service } : undefined;
  }
  const actor = node.actor !== undefined ? cat.actorById(node.actor) : undefined;
  return actor ? { node, kind: "actor", actor } : undefined;
}

/**
 * May a part of kind `fromRef` send work to a part of kind `toRef`? Refs are service ids or actor
 * ids. Explicit blocks win over allows, and every refusal carries a reason.
 */
export function canLink(fromRef: string, toRef: string, cat: Catalog = defaultCatalog, names?: { from?: string; to?: string }): LinkCheck {
  const fromService = cat.byId(fromRef);
  const fromActor = fromService ? undefined : cat.actorById(fromRef);
  const toService = cat.byId(toRef);
  const toActor = toService ? undefined : cat.actorById(toRef);
  if (!fromService && !fromActor) return { ok: false, code: "unknown-node", reason: `There is no part called ${fromRef} in the catalog.` };
  if (!toService && !toActor) return { ok: false, code: "unknown-node", reason: `There is no part called ${toRef} in the catalog.` };
  const fromName = names?.from ?? (fromService ? fromService.name : fromActor!.name);
  const toName = names?.to ?? (toService ? toService.name : toActor!.name);
  if (toActor) {
    return { ok: false, code: "into-actor", reason: `${toName} starts requests. Draw the link from ${toName} to the part it calls; replies come back along the same link.` };
  }
  const target = toService!;
  const allow = fromService ? fromService.canConnectTo : fromActor!.canConnectTo;
  const blocks = fromService ? fromService.blocked : fromActor!.blocked;
  const block = blocks.find((b) => b.to === target.id) ?? blocks.find((b) => b.to === target.concept);
  if (block) return { ok: false, code: "blocked", reason: block.reason };
  if (allow.includes(target.id) || allow.includes(target.concept)) return { ok: true };
  const options = allow.slice(0, 3).map((ref) => {
    const s = cat.byId(ref);
    return s ? s.name : CONCEPT_LABEL[ref as keyof typeof CONCEPT_LABEL] ?? ref;
  });
  const hint = options.length ? ` ${fromName} usually sends work to ${joinOr(options)}.` : ` ${fromName} works on its own and does not need links.`;
  return { ok: false, code: "not-allowed", reason: `${fromName} does not usually send work to ${toName}.${hint}` };
}

/** Checks one link inside a plan: both ends must exist, no self loop, no repeat and an allowed pair. */
export function validateEdge(graph: CloudGraph, edge: CloudEdge, cat: Catalog = defaultCatalog): LinkCheck {
  const from = graph.nodes.find((n) => n.id === edge.from);
  const to = graph.nodes.find((n) => n.id === edge.to);
  if (!from) return { ok: false, code: "unknown-node", reason: `There is no part called ${edge.from} in this plan yet. Add it first.` };
  if (!to) return { ok: false, code: "unknown-node", reason: `There is no part called ${edge.to} in this plan yet. Add it first.` };
  const rf = resolveNode(from, cat);
  const rt = resolveNode(to, cat);
  if (!rf) return { ok: false, code: "unknown-node", reason: `${edge.from} is not a part the playground knows.` };
  if (!rt) return { ok: false, code: "unknown-node", reason: `${edge.to} is not a part the playground knows.` };
  if (edge.from === edge.to) return { ok: false, code: "not-allowed", reason: `${nodeName(rf)} cannot call itself; a request would go round in a circle.` };
  return canLink(rf.kind === "service" ? rf.service.id : rf.actor.id, rt.kind === "service" ? rt.service.id : rt.actor.id, cat, { from: nodeName(rf), to: nodeName(rt) });
}

export type GraphCheck = { ok: true; graph: CloudGraph; issues: [] } | { ok: false; graph?: CloudGraph; issues: GraphIssue[] };

/**
 * Checks a whole plan. A loop is allowed only when it passes through a fire and forget part such
 * as a queue, because then no visitor waits on it. Any other loop could chase itself forever.
 */
export function validateGraph(input: unknown, cat: Catalog = defaultCatalog): GraphCheck {
  const parsed = CloudGraph.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.map((i) => ({ code: "schema", message: `${i.path.join(".") || "plan"}: ${i.message}` })) };
  }
  const graph = parsed.data;
  const issues: GraphIssue[] = [];
  const seen = new Set<string>();
  const resolved = new Map<string, ResolvedNode>();
  for (const n of graph.nodes) {
    if (seen.has(n.id)) issues.push({ code: "duplicate-node", nodeId: n.id, message: `Two parts are called ${n.id}. Give each part its own name.` });
    seen.add(n.id);
    const r = resolveNode(n, cat);
    if (r) resolved.set(n.id, r);
    else if (n.service !== undefined) issues.push({ code: "unknown-service", nodeId: n.id, message: `${n.id} uses ${n.service}, which is not in the playground catalog.` });
    else issues.push({ code: "unknown-actor", nodeId: n.id, message: `${n.id} is a ${n.actor} actor, which the playground does not know. Try user or device.` });
  }
  const pairs = new Set<string>();
  for (const e of graph.edges) {
    const key = `${e.from}>${e.to}`;
    if (pairs.has(key)) {
      issues.push({ code: "duplicate-edge", from: e.from, to: e.to, message: "This link is already in the plan." });
      continue;
    }
    pairs.add(key);
    const check = validateEdge(graph, e, cat);
    if (!check.ok) issues.push({ code: e.from === e.to ? "self-loop" : check.code, from: e.from, to: e.to, message: check.reason });
  }
  if (!issues.length) {
    const cycle = findSyncCycle(graph, resolved);
    if (cycle) {
      const names = cycle.map((id) => nodeName(resolved.get(id)!));
      issues.push({
        code: "cycle",
        nodeId: cycle[0],
        message: `These parts call each other in a circle: ${names.join(", ")}. A request could loop forever. Put a queue in the loop or remove one link.`,
      });
    }
  }
  return issues.length ? { ok: false, graph, issues } : { ok: true, graph, issues: [] };
}

/** True when work sent on from this node is fire and forget. Actors always wait. */
export const isAsyncOut = (r: ResolvedNode | undefined) => r?.kind === "service" && r.service.asyncOut;

/** Finds a loop made only of waiting links, in node order, so the answer is always the same. */
function findSyncCycle(graph: CloudGraph, resolved: Map<string, ResolvedNode>): string[] | null {
  const out = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (isAsyncOut(resolved.get(e.from))) continue;
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    state.set(id, 1);
    stack.push(id);
    for (const next of out.get(id) ?? []) {
      if (state.get(next) === 1) return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const n of graph.nodes) {
    if (!state.has(n.id)) {
      const found = visit(n.id);
      if (found) return found;
    }
  }
  return null;
}
