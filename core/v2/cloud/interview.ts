import { catalog as defaultCatalog, type Catalog, type Concept } from "./catalog";
import { validateGraph, type CloudGraph } from "./graph";
import { CloudGraphError, simulate, type SimMetrics, type Traffic } from "./simulator";

/**
 * AWS Playground by Ear: a calm practice design interview. The student hears a scenario, builds a
 * plan, then hears a review grounded only in the simulator and a few fixed rules. The review
 * names what is good first, then what to add, in a kind voice.
 */

export interface Scenario {
  id: "photo-share" | "online-shop" | "live-quiz" | "world-news";
  title: string;
  prompt: string;
  traffic: Traffic;
  /** Kinds of part a strong answer usually has, most important first. */
  needs: Concept[];
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "photo-share",
    title: "A photo sharing app",
    prompt: "Design an app where students upload photos of their class work and friends can look at them. Expect about 200 visitors a second.",
    traffic: { rps: 200, regions: [{ name: "home", share: 1, distanceClass: "near" }] },
    needs: ["storage", "cdn", "sign-in", "api-door", "compute-worker", "security-wall"],
  },
  {
    id: "online-shop",
    title: "A small online shop",
    prompt: "Design a shop that takes orders and sends a receipt by email. Evenings are five times busier than mornings.",
    traffic: { rps: 100, regions: [{ name: "home", share: 1, distanceClass: "same" }], spikeFactor: 5 },
    needs: ["api-door", "compute-worker", "database", "queue", "email", "secrets", "security-wall"],
  },
  {
    id: "live-quiz",
    title: "A live class quiz",
    prompt: "Design a quiz where a teacher asks a question and thirty students answer at the same moment. Answers must arrive at once.",
    traffic: { rps: 50, regions: [{ name: "school", share: 1, distanceClass: "same" }], spikeFactor: 3 },
    needs: ["realtime-api", "sign-in", "compute-worker", "database", "monitoring"],
  },
  {
    id: "world-news",
    title: "A news site read around the world",
    prompt: "Design a news site read by people in many countries. Most readers are far from where the app runs.",
    traffic: { rps: 2000, regions: [{ name: "home", share: 0.3, distanceClass: "same" }, { name: "abroad", share: 0.7, distanceClass: "far" }] },
    needs: ["cdn", "hosting", "storage", "security-wall", "ddos-shield"],
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);

export interface DesignReview {
  scenarioId: string;
  strengths: string[];
  missingSecurity: string[];
  costTraps: string[];
  nextTwoServices: [string, string];
  metrics: SimMetrics;
}

/** The usual service for a kind of part, used to name what to add next. */
const USUAL: Partial<Record<Concept, string>> = {
  storage: "s3", cdn: "cloudfront", "sign-in": "cognito", "api-door": "api-gateway", "compute-worker": "lambda",
  "security-wall": "waf", database: "dynamodb", queue: "sqs", email: "ses", secrets: "secrets-manager",
  "realtime-api": "appsync", monitoring: "cloudwatch", hosting: "amplify", "ddos-shield": "shield", "audit-log": "cloudtrail",
};
const FALLBACK = ["cloudwatch", "cloudtrail", "waf", "secrets-manager", "x-ray", "guardduty"];

/** Reviews a plan against one scenario. Throws when the plan is not valid or the scenario is unknown. */
export function reviewDesign(graph: CloudGraph, scenarioId: string, cat: Catalog = defaultCatalog): DesignReview {
  const scenario = scenarioById(scenarioId);
  if (!scenario) throw new Error(`There is no interview scenario called ${scenarioId}.`);
  const check = validateGraph(graph, cat);
  if (!check.ok) throw new CloudGraphError(check.issues);
  const m = simulate(graph, scenario.traffic, cat);
  const services = graph.nodes.map((n) => (n.service ? cat.byId(n.service) : undefined)).filter((s) => s !== undefined);
  const has = (c: Concept) => services.some((s) => s.concept === c);

  const strengths: string[] = [];
  if (m.securityScore >= 80) strengths.push(`Safety is strong at ${m.securityScore} out of 100.`);
  if (has("sign-in")) strengths.push("Visitors sign in, so the app knows who is calling.");
  if (has("security-wall")) strengths.push("A security wall at the front turns away known bad traffic.");
  if (has("cdn") && scenario.traffic.regions.some((r) => r.distanceClass === "far")) strengths.push("CloudFront keeps copies near far away readers.");
  if (has("queue")) strengths.push("A queue keeps busy moments calm, so no request is dropped.");
  if (m.capacityRps >= m.demandRps * (scenario.traffic.spikeFactor ?? 1)) strengths.push("The plan can carry the busiest moment in this scenario.");
  if (m.availabilityScore >= 80) strengths.push(`It stays up well, at ${m.availabilityScore} out of 100.`);
  if (m.costTier === "pay per call" || m.costTier === "free or cached") strengths.push("It costs little while nobody is using it.");
  if (!strengths.length) strengths.push("You have a working plan the simulator can run, and that is the hardest first step.");

  const missingSecurity = [...m.securityNotes];
  const costTraps = m.warnings.filter((w) => /leak warning/i.test(w));
  if (has("outbound-door")) costTraps.push("A NAT Gateway charges every hour and for every byte, even on a quiet day.");
  for (const s of services) {
    if (s.costTier === "always_on" || (s.costTier === "per_hour" && s.idleCostScore >= 5)) {
      costTraps.push(`${s.name} charges while it waits. Check that the traffic needs it.`);
    }
  }

  const ids = new Set(services.map((s) => s.id));
  const wanted = [
    ...(missingSecurity.some((n) => /Cognito/.test(n)) ? ["cognito"] : []),
    ...(missingSecurity.some((n) => /Secrets Manager/.test(n)) ? ["secrets-manager"] : []),
    ...(missingSecurity.some((n) => /WAF/.test(n)) ? ["waf"] : []),
    ...scenario.needs.filter((c) => !has(c)).map((c) => USUAL[c]).filter((id): id is string => id !== undefined),
    ...FALLBACK,
  ].filter((id, i, all) => !ids.has(id) && all.indexOf(id) === i && cat.byId(id) !== undefined);
  const nextTwoServices: [string, string] = [wanted[0] ?? "cloudwatch", wanted[1] ?? "cloudtrail"];

  return { scenarioId, strengths, missingSecurity: [...new Set(missingSecurity)], costTraps: [...new Set(costTraps)], nextTwoServices, metrics: m };
}
