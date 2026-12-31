import { catalog as defaultCatalog, type Catalog } from "../catalog";
import { nodeName, resolveNode, type CloudGraph, type ResolvedNode } from "../graph";
import type { SimMetrics } from "../simulator";

/**
 * Cloud coach: the plain facts about a plan, one per line, for a voice coach or a model prompt.
 * Every line is a short English sentence a screen reader can say without help.
 */

/** The most characters coachFacts returns. Longer facts are clipped at a line break. */
export const FACTS_MAX_CHARS = 2500;

const trimDot = (s: string) => s.trim().replace(/[.\s]+$/, "");
const lower1 = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

function partLine(r: ResolvedNode): string {
  const src = r.kind === "service" ? r.service : r.actor;
  return `Part ${r.node.id}: ${nodeName(r)}. ${trimDot(src.oneLine)}. Like ${lower1(trimDot(src.analogy))}.`;
}

function metricLines(m: SimMetrics, nameOf: (id: string) => string): string[] {
  const out: string[] = [];
  out.push(`Visitors ask ${m.demandRps} requests a second and the plan serves ${m.throughputRps}.`);
  out.push(`The usual wait is ${m.latencyMs} ms and a slow moment is ${m.p95LatencyMs} ms.`);
  for (const b of m.bottlenecks) out.push(`Bottleneck at ${nameOf(b.nodeId)}: ${b.reason}`);
  out.push(`Cost: ${m.costTier}, score ${m.costScore}, of which ${m.idleSpend} is spent while nobody uses it.`);
  if (m.singlePoints.length) out.push(`Single points of failure: ${m.singlePoints.map(nameOf).join(", ")}.`);
  out.push(`Safety ${m.securityScore} out of 100. Staying up ${m.availabilityScore} out of 100.`);
  return out;
}

/** Clips lines to the limit at a line break, so no sentence is cut in half. */
function clip(lines: string[], max: number): string {
  let out = "";
  for (const line of lines) {
    const next = out ? `${out}\n${line}` : line;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

/** Plain lines about every part, every link and, when given, the numbers from a run. */
export function coachFacts(graph: CloudGraph, metrics?: SimMetrics, cat: Catalog = defaultCatalog): string {
  const resolved = new Map<string, ResolvedNode>();
  for (const n of graph.nodes) {
    const r = resolveNode(n, cat);
    if (r) resolved.set(n.id, r);
  }
  const nameOf = (id: string) => {
    const r = resolved.get(id);
    return r ? nodeName(r) : id;
  };
  const lines: string[] = [];
  for (const n of graph.nodes) {
    const r = resolved.get(n.id);
    lines.push(r ? partLine(r) : `Part ${n.id}: a part the playground does not know.`);
  }
  for (const e of graph.edges) lines.push(`${nameOf(e.from)} sends to ${nameOf(e.to)}.`);
  if (metrics) lines.push(...metricLines(metrics, nameOf));
  return clip(lines, FACTS_MAX_CHARS);
}

/** Every part id in the plan, in plan order. */
export function partIds(graph: CloudGraph): string[] {
  return graph.nodes.map((n) => n.id);
}
