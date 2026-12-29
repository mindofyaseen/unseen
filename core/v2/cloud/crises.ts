import { chunkFacts } from "../neuro/chunker";
import { DATA_CONCEPTS, catalog as defaultCatalog, type Catalog, type Concept } from "./catalog";
import { resolveNode, validateGraph, type CloudGraph } from "./graph";
import { METRICS, simulate, whatIf, type Change, type SimMetrics, type Traffic } from "./simulator";

/**
 * AWS Playground by Ear, Level 2: "Real Pressure". Five calm crises. Each one starts from a
 * working plan, then one change arrives (a rush, an open door, a leak, a dark region or a lost
 * password). The student hears a short briefing, changes the plan and the playground checks
 * the fix with the same simulator. Nothing here is random, so a fix that works once always works.
 */

export interface CrisisFix {
  id: string;
  /** The idea of the fix, in plain words. */
  say: string;
  /** True when the plan has the shape of this fix. */
  applies(graph: CloudGraph, cat: Catalog): boolean;
  /** True when the numbers show the fix worked. */
  meets(after: SimMetrics, before: SimMetrics): boolean;
  /** One change that performs this fix, for a demo or a stuck moment. */
  example: Change;
}

export interface Crisis {
  id: string;
  title: string;
  startingGraph: CloudGraph;
  traffic: Traffic;
  trigger: Change;
  /** Up to four calm facts, said before the student acts. */
  briefing: string[];
  /** The student fixes the plan as the trigger left it, or the plan from before an outage. */
  studentStartsFrom: "after" | "before";
  fixes: CrisisFix[];
}

export interface Pressure {
  graph: CloudGraph;
  traffic: Traffic;
  before: SimMetrics;
  after: SimMetrics;
  /** What the trigger changed, in plain words. */
  summary: string[];
}

const conceptOf = (graph: CloudGraph, id: string, cat: Catalog): Concept | undefined => {
  const n = graph.nodes.find((x) => x.id === id);
  const r = n && resolveNode(n, cat);
  return r?.kind === "service" ? r.service.concept : undefined;
};
const hasConcept = (graph: CloudGraph, c: Concept, cat: Catalog) => graph.nodes.some((n) => conceptOf(graph, n.id, cat) === c);
const isActor = (graph: CloudGraph, id: string) => graph.nodes.some((n) => n.id === id && n.actor !== undefined);
const linksTo = (graph: CloudGraph, fromC: Concept, toC: Concept, cat: Catalog) =>
  graph.edges.some((e) => conceptOf(graph, e.from, cat) === fromC && conceptOf(graph, e.to, cat) === toC);

/** Visitor, API door, worker, database and monitoring: the plan most crises start from. */
const apiPlan = (database: "dynamodb" | "rds" = "dynamodb", extra: CloudGraph["nodes"] = [], extraEdges: CloudGraph["edges"] = []): CloudGraph => ({
  nodes: [
    { id: "visitor", actor: "user" },
    { id: "door", service: "api-gateway" },
    { id: "worker", service: "lambda" },
    { id: "notebook", service: database },
    { id: "watch", service: "cloudwatch" },
    ...extra,
  ],
  edges: [
    { from: "visitor", to: "door" },
    { from: "door", to: "worker" },
    { from: "worker", to: "notebook" },
    { from: "worker", to: "watch" },
    ...extraEdges,
  ],
});

const home: Traffic = { rps: 200, regions: [{ name: "Karachi", share: 1, distanceClass: "same" }] };

export const CRISES: readonly Crisis[] = [
  {
    id: "traffic-rush",
    title: "Ten times the visitors",
    startingGraph: apiPlan(),
    traffic: home,
    trigger: { kind: "scaleTraffic", factor: 10 },
    briefing: [
      "A teacher shared your app and ten times the usual visitors arrived.",
      "The worker can carry about 1000 requests a second.",
      "Two thousand requests a second are now knocking.",
      "Take a breath. One small change can carry them all.",
    ],
    studentStartsFrom: "after",
    fixes: [
      {
        id: "more-workers",
        say: "Run a second copy of the worker, so two share the load.",
        applies: (g, cat) => g.nodes.some((n) => conceptOf(g, n.id, cat) === "compute-worker" && (n.config?.replicas ?? 1) >= 2),
        meets: (m) => m.throughputRps >= m.demandRps,
        example: { kind: "setConfig", id: "worker", config: { replicas: 2 } },
      },
    ],
  },
  {
    id: "open-shelf",
    title: "A shelf open to strangers",
    startingGraph: apiPlan("dynamodb", [{ id: "photos", service: "s3" }], [{ from: "worker", to: "photos" }]),
    traffic: home,
    trigger: { kind: "addNode", node: { id: "public-photos", service: "s3" }, edges: [{ from: "visitor", to: "public-photos" }] },
    briefing: [
      "Someone made a copy of the photo shelf and linked it straight to the internet.",
      "Anyone who finds the link can read every photo.",
      "Stored data should sit behind a door or a content delivery network.",
    ],
    studentStartsFrom: "after",
    fixes: [
      {
        id: "close-the-shelf",
        say: "Take away the open copy, so visitors only reach data through the door.",
        applies: (g, cat) => !g.edges.some((e) => isActor(g, e.from) && DATA_CONCEPTS.has(conceptOf(g, e.to, cat)!)),
        meets: (m, base) => m.securityScore >= base.securityScore,
        example: { kind: "removeNode", id: "public-photos" },
      },
    ],
  },
  {
    id: "cost-leak",
    title: "A quiet cost leak",
    startingGraph: apiPlan(),
    traffic: home,
    trigger: { kind: "addNode", node: { id: "old-reports", service: "redshift" } },
    briefing: [
      "Last term someone set up a report warehouse for one project.",
      "Nothing uses it now, but it runs and charges every hour.",
      "Find the part that nobody calls.",
    ],
    studentStartsFrom: "after",
    fixes: [
      {
        id: "switch-off",
        say: "Switch off the part that nobody calls.",
        applies: (g, cat) => !hasConcept(g, "warehouse", cat),
        meets: (m, base) => m.costTier !== "leak warning" && m.idleSpend <= base.idleSpend,
        example: { kind: "removeNode", id: "old-reports" },
      },
    ],
  },
  {
    id: "region-dark",
    title: "A region goes dark",
    startingGraph: apiPlan(),
    traffic: home,
    trigger: { kind: "removeNode", id: "worker" },
    briefing: [
      "Imagine the one region that holds your worker loses power.",
      "With only one region, nothing is left to answer.",
      "Plan ahead: give the app a second home before the next storm.",
    ],
    studentStartsFrom: "before",
    fixes: [
      {
        id: "second-region",
        say: "Run the app in a second region too.",
        applies: (g) => (g.regions ?? ["main"]).length >= 2,
        meets: (m, base) => m.availabilityScore > base.availabilityScore,
        example: { kind: "addRegion", name: "backup" },
      },
    ],
  },
  {
    id: "leaked-secret",
    title: "A password in the open",
    startingGraph: apiPlan("rds", [{ id: "safe", service: "secrets-manager" }], [{ from: "worker", to: "safe" }]),
    traffic: home,
    trigger: { kind: "removeNode", id: "safe" },
    briefing: [
      "To save time, someone pasted the database password into the code.",
      "The code was shared, so the password is no longer secret.",
      "Passwords belong in a locked safe that only the worker can open.",
    ],
    studentStartsFrom: "after",
    fixes: [
      {
        id: "use-the-safe",
        say: "Put the password in a secrets safe and let the worker read it from there.",
        applies: (g, cat) => linksTo(g, "compute-worker", "secrets", cat),
        meets: (m, base) => m.securityScore >= base.securityScore,
        example: { kind: "addNode", node: { id: "safe", service: "secrets-manager" }, edges: [{ from: "worker", to: "safe" }] },
      },
    ],
  },
];

/** Runs the trigger with whatIf and returns the plan and numbers the student meets. */
export function pressure(crisis: Crisis, cat: Catalog = defaultCatalog): Pressure {
  const r = whatIf(crisis.startingGraph, crisis.traffic, crisis.trigger, cat);
  if (!r.ok) throw new Error(`The crisis ${crisis.id} has a trigger the playground cannot apply: ${r.plainSummary[0] ?? ""}`);
  return { graph: r.graph, traffic: r.traffic, before: r.before, after: r.after, summary: r.plainSummary };
}

/** The plan the student starts to fix. */
export function studentStart(crisis: Crisis, cat: Catalog = defaultCatalog): CloudGraph {
  return crisis.studentStartsFrom === "before" ? crisis.startingGraph : pressure(crisis, cat).graph;
}

/** The briefing in breaths of at most four facts each, ready for calm speech. */
export const briefingBreaths = (crisis: Crisis): string[][] => chunkFacts(crisis.briefing);

/** Up to four facts about what the student's plan changed against the crisis moment. */
export function debrief(during: SimMetrics, after: SimMetrics): string[] {
  const facts: string[] = [];
  for (const m of METRICS) {
    const a = during[m.key];
    const b = after[m.key];
    if (a === b) continue;
    const better = m.better === "higher" ? b > a : b < a;
    facts.push(`${m.label} ${better ? "got better" : "got worse"}: from ${a} to ${b}${m.unit}.`);
  }
  return (facts.length ? facts : ["The numbers did not move yet."]).slice(0, 4);
}

export interface FixResult {
  solved: boolean;
  why: string;
  /** The fix the plan matched, when solved. */
  fixId?: string;
  debrief: string[];
}

/** Checks a student's plan against a crisis: shape of a fix and the numbers must both agree. */
export function evaluateFix(crisis: Crisis, graph: CloudGraph, cat: Catalog = defaultCatalog): FixResult {
  const valid = validateGraph(graph, cat);
  if (!valid.ok) return { solved: false, why: `The plan needs care first. ${valid.issues[0]?.message ?? ""}`.trim(), debrief: [] };
  const p = pressure(crisis, cat);
  const metrics = simulate(valid.graph, p.traffic, cat);
  const facts = debrief(p.after, metrics);
  for (const fix of crisis.fixes) {
    if (fix.applies(valid.graph, cat) && fix.meets(metrics, p.before)) {
      return { solved: true, why: `Calm again. ${fix.say}`, fixId: fix.id, debrief: facts };
    }
  }
  const shaped = crisis.fixes.find((f) => f.applies(valid.graph, cat));
  const why = shaped
    ? "The idea is right, but the numbers are not there yet. Listen to the facts and try one more change."
    : `Not yet. One idea: ${crisis.fixes[0]!.say}`;
  return { solved: false, why, debrief: facts };
}

/** Applies a fix's example change to the student's starting plan, for a demo. */
export function demoFix(crisis: Crisis, fix: CrisisFix, cat: Catalog = defaultCatalog): CloudGraph {
  const start = studentStart(crisis, cat);
  const p = pressure(crisis, cat);
  const r = whatIf(start, p.traffic, fix.example, cat);
  if (!r.ok) throw new Error(`The fix ${fix.id} cannot be applied: ${r.plainSummary[0] ?? ""}`);
  return r.graph;
}
