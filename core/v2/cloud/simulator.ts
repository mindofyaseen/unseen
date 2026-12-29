import { z } from "zod";
import { DATA_CONCEPTS, catalog as defaultCatalog, type Catalog, type Concept } from "./catalog";
import { CloudNode, CloudEdge, isAsyncOut, nodeName, resolveNode, validateGraph, type CloudGraph, type GraphIssue, type NodeConfig, type ResolvedNode } from "./graph";

/**
 * AWS Playground by Ear: the simulator. It runs a plan against modeled traffic in the browser
 * and answers with numbers a student can hear and compare. It never calls AWS, never uses
 * randomness or the clock, so the same plan and traffic always give the same answer.
 *
 * The model, in plain words:
 * - Wait (latency) is summed along each request path, from a visitor to the last part that
 *   answers. A visitor waits for the slowest path. A fire and forget part such as a queue answers
 *   at once, so the parts behind it are off the visitor's path.
 * - Distance: a visitor in the same region waits 20 ms on the network, a near region 150 ms and a
 *   far region 250 ms (a cross continent round trip). Edge parts such as CloudFront sit close to everyone, so the visitor reaches
 *   them in 20 ms and only a miss travels the full distance. A cache hit at the edge is about 40 ms.
 * - Caches: a cache or CDN in front, or a cache beside a database, sends only the misses on.
 * - The slow moment (p95) assumes a cache miss unless almost every request hits, the farthest
 *   region with a real share of visitors and a cold start when traffic is low or spiking.
 * - Capacity: each copy of a part carries its modeled requests a second; replicas multiply it.
 * - These are teaching models, not measurements of AWS.
 */

export const MODEL = {
  distanceMs: { same: 20, near: 150, far: 250 },
  defaultCacheHitRate: 0.8,
  /** Below this many requests a second, workers go cold between calls. */
  warmRps: 100,
  /** Below this, a part that runs all day is mostly idle. */
  lowTrafficRps: 10,
  /** A part above this share of its capacity is near its limit. */
  nearLimit: 0.8,
  /** Requests a second that make one point of call cost. */
  rpsPerCostPoint: 100,
  /** A region needs this share of visitors before it shapes the slow moment. */
  tailShare: 0.05,
  /** A single part on the path at or above this wait gets its own warning. */
  slowPartMs: 1000,
} as const;

export const DistanceClass = z.enum(["same", "near", "far"]);
export type DistanceClass = z.infer<typeof DistanceClass>;

export const Traffic = z.strictObject({
  rps: z.number().min(0).max(10_000_000),
  regions: z
    .array(z.strictObject({ name: z.string().min(1).max(40), share: z.number().positive().max(1), distanceClass: DistanceClass }))
    .min(1)
    .max(20),
  spikeFactor: z.number().positive().max(1000).optional(),
  cacheHitRate: z.number().min(0).max(1).optional(),
});
export type Traffic = z.infer<typeof Traffic>;

export type CostLabel = "free or cached" | "pay per call" | "pay per hour" | "leak warning";

export interface Bottleneck {
  nodeId: string;
  reason: string;
}

export interface RequestPath {
  /** The actor node this path starts from. */
  from: string;
  nodes: string[];
  latencyMs: number;
  p95LatencyMs: number;
}

export interface NodeLoad {
  nodeId: string;
  loadRps: number;
  capacityRps: number;
  utilization: number;
  /** True when a visitor waits on this part. */
  onRequestPath: boolean;
}

export interface SimMetrics {
  latencyMs: number;
  p95LatencyMs: number;
  demandRps: number;
  /** Requests a second the plan actually serves. */
  throughputRps: number;
  /** Requests a second the plan could serve before something on the request path overloads. */
  capacityRps: number;
  costScore: number;
  callCost: number;
  idleSpend: number;
  costTier: CostLabel;
  securityScore: number;
  availabilityScore: number;
  bottlenecks: Bottleneck[];
  /** The slowest request path, as node ids. */
  path: string[];
  paths: RequestPath[];
  loads: NodeLoad[];
  singlePoints: string[];
  securityNotes: string[];
  availabilityNotes: string[];
  warnings: string[];
}

export class CloudGraphError extends Error {
  constructor(readonly issues: GraphIssue[]) {
    super(issues.map((i) => i.message).join(" "));
    this.name = "CloudGraphError";
  }
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const whole = (x: number) => Math.round(x).toLocaleString("en-US");

function parseTraffic(input: unknown): Traffic {
  const t = Traffic.safeParse(input);
  if (!t.success) throw new CloudGraphError(t.error.issues.map((i) => ({ code: "schema", message: `traffic ${i.path.join(".")}: ${i.message}` })));
  return t.data;
}

/** Every region the plan runs in: the plan's own list plus any region a node is copied to. */
export function deployedRegions(graph: CloudGraph): string[] {
  const out = [...(graph.regions ?? ["main"])];
  for (const n of graph.nodes) if (n.config?.region && !out.includes(n.config.region)) out.push(n.config.region);
  return out;
}

/** Runs a plan. Throws CloudGraphError with calm reasons when the plan or traffic is not valid. */
export function simulate(graphInput: CloudGraph, trafficInput: Traffic, cat: Catalog = defaultCatalog): SimMetrics {
  const check = validateGraph(graphInput, cat);
  if (!check.ok) throw new CloudGraphError(check.issues);
  const graph = check.graph;
  const traffic = parseTraffic(trafficInput);

  const res = new Map<string, ResolvedNode>();
  for (const n of graph.nodes) res.set(n.id, resolveNode(n, cat)!);
  const svc = (id: string) => {
    const r = res.get(id)!;
    return r.kind === "service" ? r.service : undefined;
  };
  const concept = (id: string): Concept | undefined => svc(id)?.concept;
  const replicas = (id: string) => res.get(id)!.node.config?.replicas ?? 1;
  const name = (id: string) => nodeName(res.get(id)!);
  const out = new Map<string, string[]>();
  for (const n of graph.nodes) out.set(n.id, []);
  for (const e of graph.edges) out.get(e.from)!.push(e.to);

  // Distance from visitors to the region the plan lives in.
  const regions = deployedRegions(graph);
  const total = traffic.regions.reduce((a, r) => a + r.share, 0);
  const eff = traffic.regions.map((r) => ({ share: r.share / total, ms: MODEL.distanceMs[regions.includes(r.name) ? "same" : r.distanceClass] }));
  const networkAvg = eff.reduce((a, r) => a + r.share * r.ms, 0);
  const tailRegions = eff.filter((r) => r.share >= MODEL.tailShare);
  const networkTail = Math.max(...(tailRegions.length ? tailRegions : eff).map((r) => r.ms));

  const h = traffic.cacheHitRate ?? MODEL.defaultCacheHitRate;
  const hTail = 1 - h > MODEL.tailShare ? 0 : 1;
  const spike = traffic.spikeFactor ?? 1;
  const demand = traffic.rps * spike;
  const coldTail = spike > 1 || demand < MODEL.warmRps;

  const isEdge = (id: string) => svc(id)?.zone === "edge";
  const frontCache = (id: string) => {
    const c = concept(id);
    return c === "cdn" || c === "cache" || res.get(id)!.node.config?.cached === true;
  };
  const sideCache = (from: string, to: string): string | undefined => {
    const c = concept(to);
    if (!c || !DATA_CONCEPTS.has(c) || frontCache(from)) return undefined;
    return out.get(from)!.find((k) => k !== to && concept(k) === "cache");
  };
  const syncChildren = (id: string) => (isAsyncOut(res.get(id)) ? [] : out.get(id)!);

  // Wait along request paths. Memoized per mode; the waiting links form no loops (checked above).
  type Mode = "avg" | "tail";
  const memo: Record<Mode, Map<string, { ms: number; next?: string }>> = { avg: new Map(), tail: new Map() };
  const coldUsed = new Set<string>();
  const cost = (id: string, mode: Mode): { ms: number; next?: string } => {
    const hit = memo[mode].get(id);
    if (hit) return hit;
    const s = svc(id);
    let own = s ? s.latency.typicalMs : 0;
    if (mode === "tail" && s?.latency.coldMs !== undefined && coldTail) {
      own = s.latency.coldMs;
      coldUsed.add(id);
    }
    let best = 0;
    let next: string | undefined;
    for (const c of syncChildren(id)) {
      const b = branch(id, c, mode);
      if (next === undefined || b > best) {
        best = b;
        next = c;
      }
    }
    const v = { ms: own + best, next };
    memo[mode].set(id, v);
    return v;
  };
  const branch = (from: string, to: string, mode: Mode): number => {
    const hop = isEdge(from) && !isEdge(to) ? (mode === "avg" ? networkAvg : networkTail) : 0;
    const base = cost(to, mode).ms + hop;
    const hitRate = mode === "avg" ? h : hTail;
    if (frontCache(from)) return (1 - hitRate) * base;
    const k = sideCache(from, to);
    if (k) return cost(k, mode).ms + (1 - hitRate) * base;
    return base;
  };
  const trace = (start: string, mode: Mode) => {
    const nodes = [start];
    let cur = cost(start, mode).next;
    while (cur !== undefined) {
      nodes.push(cur);
      cur = cost(cur, mode).next;
    }
    return nodes;
  };

  const paths: RequestPath[] = [];
  for (const n of graph.nodes) {
    if (res.get(n.id)!.kind !== "actor") continue;
    for (const first of out.get(n.id)!) {
      const hopAvg = isEdge(first) ? MODEL.distanceMs.same : networkAvg;
      const hopTail = isEdge(first) ? MODEL.distanceMs.same : networkTail;
      paths.push({ from: n.id, nodes: [n.id, ...trace(first, "avg")], latencyMs: r1(hopAvg + cost(first, "avg").ms), p95LatencyMs: r1(hopTail + cost(first, "tail").ms) });
    }
  }
  let critical: RequestPath | undefined;
  for (const p of paths) if (!critical || p.latencyMs > critical.latencyMs) critical = p;
  const latencyMs = critical?.latencyMs ?? 0;
  const p95LatencyMs = paths.reduce((m, p) => Math.max(m, p.p95LatencyMs), 0);

  // Load: share of the demand each part receives. Fire and forget links that loop back are
  // counted once, so the order of work stays a straight line.
  const warnings: string[] = [];
  const adj = new Map<string, { to: string; sync: boolean }[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  const reaches = (a: string, b: string) => {
    const seen = new Set<string>();
    const stack = [a];
    while (stack.length) {
      const x = stack.pop()!;
      if (x === b) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const e of adj.get(x)!) stack.push(e.to);
    }
    return false;
  };
  for (const e of graph.edges) if (!isAsyncOut(res.get(e.from))) adj.get(e.from)!.push({ to: e.to, sync: true });
  for (const e of graph.edges) {
    if (!isAsyncOut(res.get(e.from))) continue;
    if (reaches(e.to, e.from)) warnings.push(`${name(e.from)} sends work back to ${name(e.to)} in a loop. The model counts the first pass only.`);
    else adj.get(e.from)!.push({ to: e.to, sync: false });
  }
  const indeg = new Map<string, number>(graph.nodes.map((n) => [n.id, 0]));
  for (const list of adj.values()) for (const e of list) indeg.set(e.to, indeg.get(e.to)! + 1);
  const order: string[] = [];
  const ready = graph.nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    for (const e of adj.get(id)!) {
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to) === 0) ready.push(e.to);
    }
  }
  const share = new Map<string, number>(graph.nodes.map((n) => [n.id, res.get(n.id)!.kind === "actor" ? 1 : 0]));
  const syncShare = new Map(share);
  const factor = (from: string, to: string) => (frontCache(from) || sideCache(from, to) ? 1 - h : 1);
  for (const id of order) {
    for (const e of adj.get(id)!) {
      const f = factor(id, e.to);
      share.set(e.to, share.get(e.to)! + share.get(id)! * f);
      if (e.sync) syncShare.set(e.to, syncShare.get(e.to)! + syncShare.get(id)! * f);
    }
  }

  const loads: NodeLoad[] = [];
  let capacityRps = Infinity;
  const bottleneckRows: { nodeId: string; util: number; reason: string }[] = [];
  for (const n of graph.nodes) {
    const s = svc(n.id);
    if (!s) continue;
    const sh = share.get(n.id)!;
    const cap = s.throughputRps * replicas(n.id);
    const load = sh * demand;
    const util = cap > 0 ? load / cap : 0;
    const onPath = syncShare.get(n.id)! > 0;
    loads.push({ nodeId: n.id, loadRps: r1(load), capacityRps: cap, utilization: Math.round(util * 1000) / 1000, onRequestPath: onPath });
    if (onPath && sh > 0) capacityRps = Math.min(capacityRps, cap / sh);
    if (load > cap) {
      if (onPath) {
        bottleneckRows.push({ nodeId: n.id, util, reason: `${name(n.id)} gets ${whole(load)} requests a second but can handle ${whole(cap)}. Add copies, a cache or a queue in front.` });
      } else {
        warnings.push(`${name(n.id)} gets ${whole(load)} requests a second and handles ${whole(cap)}. The queue in front holds the extra work, so it finishes later instead of failing.`);
      }
    } else if (onPath && util > MODEL.nearLimit) {
      warnings.push(`${name(n.id)} is near its limit at ${Math.round(util * 100)} percent of what it can carry.`);
    }
  }
  if (!Number.isFinite(capacityRps)) capacityRps = 0;
  const bottlenecks = bottleneckRows.sort((a, b) => b.util - a.util || a.nodeId.localeCompare(b.nodeId)).map(({ nodeId, reason }) => ({ nodeId, reason }));
  const throughputRps = r1(paths.length ? Math.min(demand, capacityRps) : 0);
  if (!paths.length) warnings.push("Nothing is linked to a visitor yet, so no request can reach the plan.");

  // Cost: pay per call for use, plus what runs while nobody is there.
  let callCost = 0;
  let idleSpend = 0;
  let hourly = false;
  const leaks: string[] = [];
  for (const n of graph.nodes) {
    const s = svc(n.id);
    if (!s) continue;
    const load = share.get(n.id)! * demand;
    if (s.costTier === "per_call") callCost += (load / MODEL.rpsPerCostPoint) * (s.callWeight ?? 1);
    idleSpend += s.idleCostScore * replicas(n.id);
    if (s.costTier === "per_hour" || s.costTier === "always_on") hourly = true;
    if (s.costTier === "always_on" && s.idleCostScore > 0 && (load === 0 || demand < MODEL.lowTrafficRps)) leaks.push(n.id);
  }
  for (const id of leaks) warnings.push(`Leak warning: ${name(id)} runs and charges every hour, but almost no requests reach it.`);
  const costTier: CostLabel = leaks.length ? "leak warning" : hourly ? "pay per hour" : callCost > 0 ? "pay per call" : "free or cached";

  // Security: start at 100 and take points away for each open door.
  const has = (c: Concept) => graph.nodes.some((n) => concept(n.id) === c);
  const entries = graph.nodes.filter((n) => res.get(n.id)!.kind === "actor").flatMap((n) => out.get(n.id)!);
  const securityNotes: string[] = [];
  let security = 100;
  const penalty = (points: number, note: string) => {
    security -= points;
    securityNotes.push(note);
  };
  for (const id of new Set(entries)) {
    const c = concept(id);
    if (c && DATA_CONCEPTS.has(c)) penalty(20, `${name(id)} is open to the whole internet. Keep it private and serve it through CloudFront.`);
    if (c === "compute-server") penalty(15, `${name(id)} faces the internet with no door. Put a load balancer or an API door in front.`);
  }
  const doors: Concept[] = ["api-door", "realtime-api", "load-balancer"];
  if (graph.nodes.some((n) => doors.includes(concept(n.id)!) && share.get(n.id)! > 0) && !has("sign-in")) {
    penalty(15, "Nobody checks who is calling. Add Cognito so visitors sign in.");
  }
  const fronts: Concept[] = ["api-door", "load-balancer", "cdn", "hosting", "realtime-api", "compute-server"];
  if (entries.some((id) => fronts.includes(concept(id)!)) && !has("security-wall")) {
    penalty(10, "There is no security wall at the front. Add WAF to turn away known bad traffic.");
  }
  const secretNeeders = graph.nodes.filter((n) => svc(n.id)?.needsSecret);
  if (secretNeeders.length && !has("secrets")) {
    penalty(10, `${secretNeeders.map((n) => name(n.id)).join(" and ")} need${secretNeeders.length === 1 ? "s" : ""} a password, and without Secrets Manager it would live in the code.`);
  }
  const serviceCount = graph.nodes.filter((n) => svc(n.id)).length;
  if (serviceCount >= 6 && !has("audit-log")) penalty(5, "There is no record of who changed what. Turn on CloudTrail.");
  const securityScore = Math.max(0, security);

  // Availability: single points of failure, one region and nobody watching.
  const availabilityNotes: string[] = [];
  const singlePoints: string[] = [];
  let availability = 100;
  for (const n of graph.nodes) {
    const s = svc(n.id);
    if (!s || share.get(n.id)! === 0 || s.multiAz || replicas(n.id) >= 2) continue;
    singlePoints.push(n.id);
    availability -= 15;
    availabilityNotes.push(`${name(n.id)} is a single point of failure: one copy in one zone. Run two copies.`);
  }
  if (regions.length === 1) {
    availability -= 10;
    availabilityNotes.push("The whole app lives in one region. A second region keeps it up if the first has trouble.");
  }
  if (serviceCount > 0 && !has("monitoring")) {
    availability -= 5;
    availabilityNotes.push("Nobody hears when it breaks. Add CloudWatch alarms.");
  }
  const availabilityScore = Math.max(0, availability);

  // Words for the slow parts and cold starts on the slowest path.
  if (critical) {
    for (const id of critical.nodes) {
      const s = svc(id);
      if (s && s.latency.typicalMs >= MODEL.slowPartMs) warnings.push(`${name(id)} adds about ${whole(s.latency.typicalMs)} ms to every request on this path.`);
    }
  }
  for (const id of graph.nodes.map((n) => n.id).filter((id) => coldUsed.has(id))) {
    warnings.push(`At a quiet or sudden moment ${name(id)} starts cold and takes about ${whole(svc(id)!.latency.coldMs!)} ms.`);
  }

  return {
    latencyMs,
    p95LatencyMs,
    demandRps: r1(demand),
    throughputRps,
    capacityRps: r1(capacityRps),
    costScore: r1(callCost + idleSpend),
    callCost: r1(callCost),
    idleSpend: r1(idleSpend),
    costTier,
    securityScore,
    availabilityScore,
    bottlenecks,
    path: critical?.nodes ?? [],
    paths,
    loads,
    singlePoints,
    securityNotes,
    availabilityNotes,
    warnings,
  };
}

/** The numbers a what if or a comparison reports, and which way is better. */
export const METRICS = [
  { key: "latencyMs", better: "lower", label: "The usual wait", unit: " ms" },
  { key: "throughputRps", better: "higher", label: "Requests served each second", unit: "" },
  { key: "costScore", better: "lower", label: "The cost score", unit: "" },
  { key: "securityScore", better: "higher", label: "Safety", unit: " out of 100" },
  { key: "availabilityScore", better: "higher", label: "Staying up", unit: " out of 100" },
  { key: "p95LatencyMs", better: "lower", label: "The wait on a slow moment", unit: " ms" },
  { key: "capacityRps", better: "higher", label: "Room to grow", unit: " requests a second" },
] as const satisfies readonly { key: keyof SimMetrics; better: "lower" | "higher"; label: string; unit: string }[];
export type MetricKey = (typeof METRICS)[number]["key"];
export type Deltas = Record<MetricKey, number>;

export type Change =
  | { kind: "removeNode"; id: string }
  | { kind: "addNode"; node: CloudNode; edges?: CloudEdge[] }
  | { kind: "setConfig"; id: string; config: NodeConfig }
  | { kind: "scaleTraffic"; factor: number }
  | { kind: "addRegion"; name: string };

export type WhatIfResult =
  | { ok: true; before: SimMetrics; after: SimMetrics; graph: CloudGraph; traffic: Traffic; deltas: Deltas; plainSummary: string[] }
  | { ok: false; before: SimMetrics; issues: GraphIssue[]; plainSummary: string[] };

const fmt = (x: number) => (Number.isInteger(x) ? whole(x) : x.toFixed(1));

function deltas(before: SimMetrics, after: SimMetrics): Deltas {
  return Object.fromEntries(METRICS.map((m) => [m.key, r1(after[m.key] - before[m.key])])) as Deltas;
}

/** Up to four facts about what moved, most important first. */
function summarize(before: SimMetrics, after: SimMetrics): string[] {
  const facts: string[] = [];
  for (const m of METRICS) {
    if (m.key === "capacityRps") continue;
    const a = before[m.key];
    const b = after[m.key];
    if (a === b) continue;
    const dir = b > a ? "goes up" : "goes down";
    const by = m.unit === " ms" ? " ms" : "";
    facts.push(`${m.label} ${dir} by ${fmt(Math.abs(r1(b - a)))}${by}, from ${fmt(a)} to ${fmt(b)}${m.unit}.`);
    if (m.key === "throughputRps") {
      const fresh = after.bottlenecks.filter((x) => !before.bottlenecks.some((y) => y.nodeId === x.nodeId));
      if (fresh[0]) facts.push(`New bottleneck: ${fresh[0].reason}`);
    }
  }
  if (!facts.length) return ["Nothing changes in the numbers."];
  return facts.slice(0, 4);
}

function applyChange(graph: CloudGraph, traffic: Traffic, change: Change): { graph: CloudGraph; traffic: Traffic } | GraphIssue {
  const has = (id: string) => graph.nodes.some((n) => n.id === id);
  switch (change.kind) {
    case "removeNode":
      if (!has(change.id)) return { code: "unknown-node", nodeId: change.id, message: `There is no part called ${change.id} to remove.` };
      return {
        traffic,
        graph: { ...graph, nodes: graph.nodes.filter((n) => n.id !== change.id), edges: graph.edges.filter((e) => e.from !== change.id && e.to !== change.id) },
      };
    case "addNode":
      return { traffic, graph: { ...graph, nodes: [...graph.nodes, change.node], edges: [...graph.edges, ...(change.edges ?? [])] } };
    case "setConfig":
      if (!has(change.id)) return { code: "unknown-node", nodeId: change.id, message: `There is no part called ${change.id} to change.` };
      return { traffic, graph: { ...graph, nodes: graph.nodes.map((n) => (n.id === change.id ? { ...n, config: { ...n.config, ...change.config } } : n)) } };
    case "scaleTraffic":
      return { graph, traffic: { ...traffic, rps: traffic.rps * change.factor } };
    case "addRegion": {
      const regions = graph.regions ?? ["main"];
      return { traffic, graph: { ...graph, regions: regions.includes(change.name) ? regions : [...regions, change.name] } };
    }
  }
}

/** Runs the plan, makes one change, runs it again and says what moved. */
export function whatIf(graph: CloudGraph, traffic: Traffic, change: Change, cat: Catalog = defaultCatalog): WhatIfResult {
  const before = simulate(graph, traffic, cat);
  const applied = applyChange(graph, traffic, change);
  if ("code" in applied) return { ok: false, before, issues: [applied], plainSummary: [applied.message] };
  const check = validateGraph(applied.graph, cat);
  if (!check.ok) return { ok: false, before, issues: check.issues, plainSummary: check.issues.slice(0, 4).map((i) => i.message) };
  const t = Traffic.safeParse(applied.traffic);
  if (!t.success) {
    const issues: GraphIssue[] = t.error.issues.map((i) => ({ code: "schema", message: `traffic ${i.path.join(".")}: ${i.message}` }));
    return { ok: false, before, issues, plainSummary: issues.slice(0, 4).map((i) => i.message) };
  }
  const after = simulate(check.graph, t.data, cat);
  return { ok: true, before, after, graph: check.graph, traffic: t.data, deltas: deltas(before, after), plainSummary: summarize(before, after) };
}

export type Winner = "A" | "B" | "tie";

export interface Comparison {
  a: SimMetrics;
  b: SimMetrics;
  metrics: Record<MetricKey, { a: number; b: number; delta: number; better: "lower" | "higher"; winner: Winner }>;
  idleSpend: { a: number; b: number; winner: Winner };
  resilience: { a: { score: number; singlePoints: string[] }; b: { score: number; singlePoints: string[] }; winner: Winner };
  scaling: { a: number; b: number; winner: Winner; notes: string[] };
  wins: { A: number; B: number };
  summary: string[];
}

const pick = (a: number, b: number, better: "lower" | "higher"): Winner => (a === b ? "tie" : (better === "lower" ? a < b : a > b) ? "A" : "B");

/** Runs two plans on the same traffic and says which wins each number, in at most four lines. */
export function compare(planA: CloudGraph, planB: CloudGraph, traffic: Traffic, cat: Catalog = defaultCatalog): Comparison {
  const a = simulate(planA, traffic, cat);
  const b = simulate(planB, traffic, cat);
  const metrics = Object.fromEntries(
    METRICS.map((m) => [m.key, { a: a[m.key], b: b[m.key], delta: r1(b[m.key] - a[m.key]), better: m.better, winner: pick(a[m.key], b[m.key], m.better) }]),
  ) as Comparison["metrics"];
  const wins = { A: 0, B: 0 };
  for (const m of Object.values(metrics)) if (m.winner !== "tie") wins[m.winner]++;
  const idleSpend = { a: a.idleSpend, b: b.idleSpend, winner: pick(a.idleSpend, b.idleSpend, "lower") };
  const resilience = {
    a: { score: a.availabilityScore, singlePoints: a.singlePoints },
    b: { score: b.availabilityScore, singlePoints: b.singlePoints },
    winner: metrics.availabilityScore.winner,
  };
  const scaling = {
    a: a.capacityRps,
    b: b.capacityRps,
    winner: metrics.capacityRps.winner,
    notes: [a, b].map((m, i) => {
      const plan = i === 0 ? "Plan A" : "Plan B";
      const g = i === 0 ? planA : planB;
      const label = (id: string) => {
        const node = g.nodes.find((n) => n.id === id);
        const r = node && resolveNode(node, cat);
        return r ? nodeName(r) : id;
      };
      const limit = m.loads.filter((l) => l.onRequestPath && l.loadRps > 0).sort((x, y) => x.capacityRps / Math.max(x.loadRps, 1e-9) - y.capacityRps / Math.max(y.loadRps, 1e-9))[0];
      return limit ? `${plan} carries up to ${fmt(m.capacityRps)} requests a second; ${label(limit.nodeId)} fills up first.` : `${plan} has no request path yet.`;
    }),
  };
  const say = (w: Winner, better: string, tie: string, av: number, bv: number, unit: string) =>
    w === "tie" ? `${tie} ${fmt(av)}${unit}.` : `Plan ${w} ${better}: ${fmt(w === "A" ? av : bv)}${unit} against ${fmt(w === "A" ? bv : av)}${unit}.`;
  const summary = [
    say(metrics.latencyMs.winner, "answers faster", "Both plans answer in", a.latencyMs, b.latencyMs, " ms"),
    `${say(metrics.costScore.winner, "costs less", "Both plans have a cost score of", a.costScore, b.costScore, "")} Idle spend is ${fmt(a.idleSpend)} for A and ${fmt(b.idleSpend)} for B.`,
    say(metrics.securityScore.winner, "is safer", "Both plans score a safety of", a.securityScore, b.securityScore, " out of 100"),
    `${say(resilience.winner, "stays up better", "Both plans score for staying up", a.availabilityScore, b.availabilityScore, " out of 100")} ${scaling.winner === "tie" ? "Both carry the same peak." : `Plan ${scaling.winner} has more room to grow.`}`,
  ];
  return { a, b, metrics, idleSpend, resilience, scaling, wins, summary };
}
