import { byId, nodeName, resolveNode, validateEdge, type CloudGraph, type CloudNode, type SimMetrics, type Traffic } from "@/core/v2/cloud";
import { chunkFacts } from "@/core/v2/neuro";

/** The traffic every playground simulation uses: a few hundred students in one nearby city. */
export const PLAY_TRAFFIC: Traffic = { rps: 200, regions: [{ name: "Karachi", share: 1, distanceClass: "same" }] };

/** The spoken name of a node, or its id when the catalog does not know it. */
export function partName(n: CloudNode): string {
  const r = resolveNode(n);
  return r ? nodeName(r) : n.id;
}

/** A short id not used yet in the plan, built from the part it holds. */
export function freshId(g: CloudGraph, base: string): string {
  const used = new Set(g.nodes.map((n) => n.id));
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** Adds a service or a visitor to the plan. */
export function addPart(g: CloudGraph, ref: { service: string } | { actor: "user" }): { graph: CloudGraph; node: CloudNode } {
  const base = "service" in ref ? ref.service : "visitor";
  const node: CloudNode = { id: freshId(g, base), ...ref };
  return { graph: { ...g, nodes: [...g.nodes, node] }, node };
}

/** Links two parts, or says why the link is refused. */
export function linkParts(g: CloudGraph, from: string, to: string): { ok: true; graph: CloudGraph } | { ok: false; reason: string } {
  const edge = { from, to };
  const check = validateEdge(g, edge);
  if (!check.ok) return { ok: false, reason: check.reason };
  return { ok: true, graph: { ...g, edges: [...g.edges, edge] } };
}

/** The first breath of facts about a simulation: never more than four. */
export function simFacts(m: SimMetrics): string[] {
  const facts = [
    `The usual wait is ${Math.round(m.latencyMs)} milliseconds.`,
    `The plan serves ${Math.round(m.throughputRps)} of ${Math.round(m.demandRps)} requests each second.`,
    `Safety is ${Math.round(m.securityScore)} out of 100.`,
    `Staying up is ${Math.round(m.availabilityScore)} out of 100.`,
  ];
  // A warning matters more than the last score, so it takes that place.
  if (m.warnings[0]) facts[3] = m.warnings[0];
  return chunkFacts(facts)[0] ?? [];
}

/** The service name for a catalog id, for search results. */
export const serviceName = (id: string) => byId(id)?.name ?? id;
