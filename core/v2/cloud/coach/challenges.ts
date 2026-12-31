import { catalog as defaultCatalog, type Catalog } from "../catalog";
import { nodeName, resolveNode, type CloudGraph } from "../graph";
import { METRICS, compare, deployedRegions, simulate, whatIf, type Change, type SimMetrics, type Traffic } from "../simulator";

/**
 * Cloud coach: one pressure aimed at the student's own plan. The coach tries each kind of trouble
 * with whatIf, picks the one that hurts this plan most and later checks the fix by the numbers.
 * Nothing here is random, so the same plan always meets the same challenge.
 */

export type ChallengeKind = "spike" | "region-down" | "part-fails" | "cost-leak";

export interface Challenge {
  id: string;
  kind: ChallengeKind;
  title: string;
  /** Spoken before the student starts. */
  briefing: string;
  change: Change;
  /** The everyday traffic the change is applied to. */
  traffic: Traffic;
}

/** Everyday traffic for a challenge: 200 requests a second from the plan's own region. */
export const CHALLENGE_TRAFFIC: Traffic = { rps: 200, regions: [{ name: "main", share: 1, distanceClass: "same" }] };

const METRIC_LABEL: Record<string, string> = Object.fromEntries(METRICS.map((m) => [m.key, m.label]));
const KIND_ORDER: readonly ChallengeKind[] = ["spike", "region-down", "part-fails", "cost-leak"];
const LEAK_ID = "forgotten-server";

const served = (m: SimMetrics) => (m.demandRps > 0 ? Math.min(1, m.throughputRps / m.demandRps) : 1);

/** Ids of parts a visitor or device can reach by following links. */
function reachable(graph: CloudGraph): Set<string> {
  const seen = new Set(graph.nodes.filter((n) => n.actor !== undefined).map((n) => n.id));
  const todo = [...seen];
  while (todo.length) {
    const id = todo.pop()!;
    for (const e of graph.edges) {
      if (e.from === id && !seen.has(e.to)) {
        seen.add(e.to);
        todo.push(e.to);
      }
    }
  }
  return seen;
}

function spokenName(graph: CloudGraph, id: string, cat: Catalog): string {
  const n = graph.nodes.find((x) => x.id === id);
  const r = n && resolveNode(n, cat);
  return r ? nodeName(r) : id;
}

function leakId(graph: CloudGraph): string {
  if (!graph.nodes.some((n) => n.id === LEAK_ID)) return LEAK_ID;
  for (let n = 2; ; n++) if (!graph.nodes.some((x) => x.id === `${LEAK_ID}-${n}`)) return `${LEAK_ID}-${n}`;
}

type Candidate = { ch: Challenge; score: number };

/** True when the plan keeps going after this part is lost, because it has a copy or a second home. */
function survives(graph: CloudGraph, kind: ChallengeKind, id: string): boolean {
  const n = graph.nodes.find((x) => x.id === id);
  if (!n) return true;
  if (kind === "region-down") return deployedRegions(graph).length >= 2 || n.config?.region !== undefined;
  return (n.config?.replicas ?? 1) >= 2;
}

function removalHarm(graph: CloudGraph, kind: ChallengeKind, id: string, cat: Catalog): { score: number; breaks: boolean } {
  if (survives(graph, kind, id)) return { score: 0, breaks: false };
  const r = whatIf(graph, CHALLENGE_TRAFFIC, { kind: "removeNode", id }, cat);
  if (!r.ok) return { score: -1, breaks: false };
  const lost = [...reachable(graph)].filter((x) => x !== id && !reachable(r.graph).has(x)).length;
  const drop = served(r.before) - served(r.after);
  const breaks = drop > 0 || lost > 0;
  return { score: (breaks ? 1000 : 0) + drop * 100 + lost * 10 + Math.max(0, r.before.availabilityScore - r.after.availabilityScore), breaks };
}

function candidates(graph: CloudGraph, cat: Catalog): Candidate[] {
  const out: Candidate[] = [];
  const base = simulate(graph, CHALLENGE_TRAFFIC, cat);
  const factor = [10, 50].find((f) => served(simulate(graph, { ...CHALLENGE_TRAFFIC, rps: CHALLENGE_TRAFFIC.rps * f }, cat)) < 1) ?? 10;
  const spiked = simulate(graph, { ...CHALLENGE_TRAFFIC, rps: CHALLENGE_TRAFFIC.rps * factor }, cat);
  const spikeDrop = served(base) - served(spiked);
  out.push({
    score: (served(spiked) < 1 ? 1000 : 0) + spikeDrop * 100 + spiked.bottlenecks.length * 5,
    ch: {
      id: `spike-${factor}`,
      kind: "spike",
      title: `${factor} times the visitors`,
      briefing: `A teacher shared your app and ${factor} times the usual visitors arrived at once. Find the part that cannot keep up and help it carry the crowd.`,
      change: { kind: "scaleTraffic", factor },
      traffic: CHALLENGE_TRAFFIC,
    },
  });
  const reach = reachable(graph);
  const services = graph.nodes.filter((n) => n.service !== undefined && reach.has(n.id));
  const front = base.path.find((id) => services.some((n) => n.id === id)) ?? services[0]?.id;
  if (front) {
    const h = removalHarm(graph, "region-down", front, cat);
    const name = spokenName(graph, front, cat);
    out.push({
      score: h.score,
      ch: {
        id: `region-down-${front}`,
        kind: "region-down",
        title: "A region goes dark",
        briefing: `The region that holds ${name} loses power. With one home, nothing is left to answer. Give the app a second home so it keeps going.`,
        change: { kind: "removeNode", id: front },
        traffic: CHALLENGE_TRAFFIC,
      },
    });
  }
  let worst: { id: string; score: number } | undefined;
  for (const n of services) {
    if (n.id === front) continue;
    const h = removalHarm(graph, "part-fails", n.id, cat);
    if (!worst || h.score > worst.score) worst = { id: n.id, score: h.score };
  }
  if (worst) {
    const name = spokenName(graph, worst.id, cat);
    out.push({
      score: worst.score,
      ch: {
        id: `part-fails-${worst.id}`,
        kind: "part-fails",
        title: `${name} fails`,
        briefing: `${name} stops working and its single copy is gone. Change the plan so one broken copy does not stop the work.`,
        change: { kind: "removeNode", id: worst.id },
        traffic: CHALLENGE_TRAFFIC,
      },
    });
  }
  const leak = leakId(graph);
  const lr = whatIf(graph, CHALLENGE_TRAFFIC, { kind: "addNode", node: { id: leak, service: "ec2", label: "A forgotten test server" } }, cat);
  out.push({
    score: lr.ok ? Math.max(0, lr.after.idleSpend - lr.before.idleSpend) * 2 : 0,
    ch: {
      id: "cost-leak",
      kind: "cost-leak",
      title: "Money leaking at night",
      briefing: "Someone left a test server switched on with no visitors at all. It costs money every hour. Find it and stop the leak.",
      change: { kind: "addNode", node: { id: leak, service: "ec2", label: "A forgotten test server" } },
      traffic: CHALLENGE_TRAFFIC,
    },
  });
  return out;
}

/** The pressure that hurts this plan most. A pressure that breaks something wins; ties keep kind order. */
export function pickChallenge(graph: CloudGraph, cat: Catalog = defaultCatalog): Challenge {
  const all = candidates(graph, cat);
  let best = all[0]!;
  for (const c of all.slice(1)) {
    if (c.score > best.score || (c.score === best.score && KIND_ORDER.indexOf(c.ch.kind) < KIND_ORDER.indexOf(best.ch.kind))) best = c;
  }
  return best.ch;
}

/** The plan the student starts fixing: for a cost leak it holds the forgotten part, else it is the plan itself. */
export function challengeStart(graph: CloudGraph, ch: Challenge, cat: Catalog = defaultCatalog): CloudGraph {
  if (ch.kind !== "cost-leak" || ch.change.kind !== "addNode") return graph;
  const id = ch.change.node.id;
  if (graph.nodes.some((n) => n.id === id)) return graph;
  const r = whatIf(graph, ch.traffic, ch.change, cat);
  return r.ok ? r.graph : graph;
}

export interface FixCheck {
  fixed: boolean;
  better: string[];
  worse: string[];
  summary: string;
}

type Pressed = { graph: CloudGraph; traffic: Traffic };

/** The plan and traffic as they stand once the challenge hits. */
function press(g: CloudGraph, ch: Challenge, cat: Catalog): Pressed {
  const c = ch.change;
  if (c.kind === "scaleTraffic") return { graph: g, traffic: { ...ch.traffic, rps: ch.traffic.rps * c.factor } };
  if (c.kind === "removeNode" && !survives(g, ch.kind, c.id)) {
    const r = whatIf(g, ch.traffic, c, cat);
    if (r.ok) return { graph: r.graph, traffic: ch.traffic };
  }
  return { graph: g, traffic: ch.traffic };
}

function healthy(g: CloudGraph, p: Pressed, ch: Challenge, start: CloudGraph, cat: Catalog): boolean {
  const m = simulate(p.graph, p.traffic, cat);
  if (ch.kind === "spike") return served(m) >= 1;
  if (ch.kind === "cost-leak") {
    const leak = ch.change.kind === "addNode" ? ch.change.node.id : LEAK_ID;
    return !g.nodes.some((n) => n.id === leak) && m.idleSpend < simulate(start, ch.traffic, cat).idleSpend;
  }
  const target = ch.change.kind === "removeNode" ? ch.change.id : "";
  const after = reachable(p.graph);
  const lost = [...reachable(g)].filter((x) => x !== target && !after.has(x)).length;
  return lost === 0 && served(m) >= served(simulate(g, ch.traffic, cat));
}

const NOT_YET: Record<ChallengeKind, string> = {
  spike: "Not yet. Some visitors are still turned away. Give the busy part more copies or a place to keep answers.",
  "region-down": "Not yet. Losing that region still stops the app. Run the app in a second region.",
  "part-fails": "Not yet. Losing that part still stops the work. Run a second copy of it.",
  "cost-leak": "Not yet. The forgotten server is still running. Remove it.",
};

/** Checks the student's plan against the challenge by the numbers. The same plans always give the same answer. */
export function checkFix(before: CloudGraph, after: CloudGraph, ch: Challenge, cat: Catalog = defaultCatalog): FixCheck {
  const start = challengeStart(before, ch, cat);
  const changed = JSON.stringify(after) !== JSON.stringify(start);
  const pb = press(start, ch, cat);
  const pa = press(after, ch, cat);
  const cmp = compare(pb.graph, pa.graph, pa.traffic, cat);
  const better: string[] = [];
  const worse: string[] = [];
  for (const [key, v] of Object.entries(cmp.metrics)) {
    const label = METRIC_LABEL[key] ?? key;
    if (v.winner === "B") better.push(`${label} is better, from ${v.a} to ${v.b}.`);
    if (v.winner === "A") worse.push(`${label} is worse, from ${v.a} to ${v.b}.`);
  }
  const fixed = changed && healthy(after, pa, ch, start, cat);
  const summary = !changed ? "Nothing has changed yet. Listen to the briefing again and try one change." : fixed ? `Fixed. ${better[0] ?? "The plan now carries the challenge."}` : NOT_YET[ch.kind];
  return { fixed, better, worse, summary };
}
