import { describe, expect, it } from "vitest";
import { BLUEPRINTS, blueprintById } from "./blueprints";
import { LONG_DASH, byId } from "./catalog";
import { validateGraph, type CloudGraph } from "./graph";
import { SCENARIOS, reviewDesign } from "./interview";
import { OFFER, PROBLEMS, createWhiteboard, explainNode, resolveProblem } from "./mentor";
import { simulate, type Traffic } from "./simulator";

const near: Traffic = { rps: 100, regions: [{ name: "home", share: 1, distanceClass: "near" }] };

const cases: [string, string][] = [
  ["My password got stolen", "secrets-manager"],
  ["The app is slow for people far away", "cloudfront"],
  ["Too many visitors arrive at once", "sqs"],
  ["I want users to log in", "cognito"],
  ["Who changed the settings?", "cloudtrail"],
  ["Where do I keep files my students upload?", "s3"],
  ["I need to keep old files cheap for years", "s3-glacier"],
  ["Send email to every new user", "ses"],
  ["Speak text out loud to the student", "polly"],
  ["Turn speech to text for my notes", "transcribe"],
  ["Recognise faces in a photo", "rekognition"],
  ["Run code without a server", "lambda"],
  ["Host a website for my class", "amplify"],
  ["I bought a domain name", "route-53"],
  ["Block attacks from bots and bad traffic", "waf"],
  ["A ddos flood of traffic", "shield"],
  ["I think someone broke in, strange activity", "guardduty"],
  ["Encrypt data so nobody can read it", "kms"],
  ["Decide who can do what", "iam"],
  ["Alert me when the app is down", "cloudwatch"],
  ["Find which part is slow in one request", "x-ray"],
  ["The database is slow when asked the same question again", "elasticache"],
  ["A relational database with sql tables", "aurora"],
  ["Monthly report over all our sales", "redshift"],
  ["Live chat with real time updates", "appsync"],
  ["Sensor readings every second", "kinesis"],
  ["A chatbot that answers questions with AI", "bedrock"],
  ["Run a clean up job every night on a timer", "eventbridge"],
  ["Send a push notification to everyone", "sns"],
  ["Train a model with machine learning", "sagemaker"],
];

describe("mentor problem map", () => {
  it("has at least 25 problems that name only catalog ids", () => {
    expect(PROBLEMS.length).toBeGreaterThanOrEqual(25);
    for (const p of PROBLEMS) for (const id of p.serviceIds) expect(byId(id), id).toBeDefined();
  });

  it.each(cases)("%s resolves to %s first", (text, id) => {
    const hits = resolveProblem(text);
    expect(hits[0]?.serviceId).toBe(id);
    expect(hits[0]!.offer).toBe(OFFER);
    expect(hits[0]!.analogy).toBe(byId(id)!.analogy);
  });

  it("suggests both a queue and a load balancer for a crowd and nothing for nonsense", () => {
    expect(resolveProblem("too many visitors").map((h) => h.serviceId)).toEqual(expect.arrayContaining(["sqs", "elastic-load-balancing"]));
    expect(resolveProblem("purple banana sky")).toEqual([]);
  });

  it("uses calm English with no long dashes", () => {
    for (const p of PROBLEMS) expect(LONG_DASH.test(p.why), p.id).toBe(false);
  });
});

describe("whiteboard builder", () => {
  const plan = blueprintById("ride-sharing")!.graph;

  it("offers one part at a time in breaths of at most four facts", () => {
    const wb = createWhiteboard(plan);
    let steps = 0;
    while (!wb.done) {
      const step = wb.next()!;
      expect(wb.next()).toBe(step);
      for (const b of step.breaths) expect(b.length).toBeLessThanOrEqual(4);
      expect(step.breaths.flat().at(-1)).toBe(OFFER);
      wb.confirm();
      expect(validateGraph(wb.built).ok).toBe(true);
      steps++;
    }
    expect(steps).toBe(plan.nodes.length);
    expect(wb.built.nodes).toHaveLength(plan.nodes.length);
    expect(wb.built.edges).toHaveLength(plan.edges.length);
    expect(wb.next()).toBeUndefined();
  });

  it("skips a rejected part and its links", () => {
    const wb = createWhiteboard(plan);
    wb.next();
    wb.confirm();
    const second = wb.next()!;
    wb.reject();
    while (!wb.done) {
      wb.next();
      wb.confirm();
    }
    expect(wb.built.nodes.some((n) => n.id === second.nodes[0]!.id)).toBe(false);
    expect(wb.built.edges.some((e) => e.from === second.nodes[0]!.id || e.to === second.nodes[0]!.id)).toBe(false);
    expect(validateGraph(wb.built).ok).toBe(true);
    expect(() => wb.confirm()).toThrow();
  });

  it("explains a node from the plan, the catalog and the simulator", () => {
    const g = blueprintById("unseen")!.graph;
    const e = explainNode(g, "server", near);
    expect(e.facts[0]).toContain("Server functions");
    expect(e.facts.join(" ")).toMatch(/percent of what it can take/);
    for (const b of e.breaths) expect(b.length).toBeLessThanOrEqual(4);
    expect(() => explainNode(g, "nope")).toThrow();
  });
});

describe("blueprints", () => {
  it.each(BLUEPRINTS.map((b) => [b.id, b] as const))("%s is valid and simulates", (_id, b) => {
    const check = validateGraph(b.graph);
    expect(check.issues).toEqual([]);
    const m = simulate(b.graph, near);
    expect(m.throughputRps).toBeGreaterThan(0);
    expect(JSON.stringify(b)).not.toMatch(/\d{12}/);
    for (const line of b.story) expect(LONG_DASH.test(line)).toBe(false);
  });

  it("shows Unseen's own parts", () => {
    const ids = new Set(blueprintById("unseen")!.graph.nodes.map((n) => n.service));
    for (const id of ["amplify", "lambda", "aurora", "bedrock", "bedrock-guardrails", "polly", "s3", "appsync", "eventbridge", "cloudwatch", "sns"]) expect(ids.has(id), id).toBe(true);
  });
});

describe("design interview", () => {
  const insecure: CloudGraph = {
    nodes: [{ id: "u", actor: "user" }, { id: "server", service: "ec2" }, { id: "db", service: "rds" }, { id: "nat", service: "nat-gateway" }],
    edges: [{ from: "u", to: "server" }, { from: "server", to: "db" }, { from: "server", to: "nat" }],
  };

  it("has four scenarios", () => expect(SCENARIOS).toHaveLength(4));

  it("flags an insecure design and names two services to add", () => {
    const r = reviewDesign(insecure, "online-shop");
    expect(r.missingSecurity.join(" ")).toMatch(/no door/);
    expect(r.missingSecurity.join(" ")).toMatch(/Secrets Manager/);
    expect(r.costTraps.join(" ")).toMatch(/NAT Gateway/);
    expect(r.nextTwoServices).toHaveLength(2);
    for (const id of r.nextTwoServices) expect(byId(id)).toBeDefined();
    expect(r.nextTwoServices).toContain("secrets-manager");
    expect(r.strengths.length).toBeGreaterThan(0);
  });

  it("praises a strong design", () => {
    const r = reviewDesign(blueprintById("messaging")!.graph, "live-quiz");
    expect(r.strengths.join(" ")).toMatch(/sign in/);
    for (const s of [...r.strengths, ...r.missingSecurity, ...r.costTraps]) expect(LONG_DASH.test(s)).toBe(false);
  });
});

describe("mentor everyday words", () => {
  it("hears steal as well as stolen", () => {
    expect(resolveProblem("someone may steal my database password")[0]?.serviceId).toBe("secrets-manager");
  });
});
