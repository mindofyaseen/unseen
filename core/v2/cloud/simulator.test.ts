import { describe, expect, it } from "vitest";
import { CloudGraphError, LONG_DASH, canLink, compare, simulate, validateEdge, validateGraph, whatIf, type CloudGraph, type Traffic } from "./index";

const user = { id: "user", actor: "user" };

/** A first app: a page from CloudFront and S3, data through API Gateway, Lambda and DynamoDB. */
const sample: CloudGraph = {
  nodes: [user, { id: "cf", service: "cloudfront" }, { id: "s3", service: "s3" }, { id: "api", service: "api-gateway" }, { id: "fn", service: "lambda" }, { id: "db", service: "dynamodb" }],
  edges: [
    { from: "user", to: "cf" },
    { from: "cf", to: "s3" },
    { from: "user", to: "api" },
    { from: "api", to: "fn" },
    { from: "fn", to: "db" },
  ],
};
const near: Traffic = { rps: 100, regions: [{ name: "Karachi", share: 1, distanceClass: "near" }] };
const same: Traffic = { rps: 100, regions: [{ name: "Karachi", share: 1, distanceClass: "same" }] };

describe("plan checks", () => {
  it("blocks a visitor going straight to a database, calmly and with a reason", () => {
    const g: CloudGraph = { nodes: [user, { id: "db", service: "rds" }], edges: [{ from: "user", to: "db" }] };
    const check = validateEdge(g, { from: "user", to: "db" });
    expect(check).toMatchObject({ ok: false, code: "blocked" });
    expect(!check.ok && check.reason).toMatch(/^A database should sit behind a door/);
    const all = validateGraph(g);
    expect(all.ok).toBe(false);
    expect(all.issues[0]).toMatchObject({ code: "blocked", from: "user", to: "db" });
    expect(() => simulate(g, same)).toThrow(CloudGraphError);
  });

  it("explains pairs that do not fit, unknown parts, self loops and links into a visitor", () => {
    expect(canLink("api-gateway", "rds")).toMatchObject({ ok: false, code: "blocked" });
    expect(canLink("api-gateway", "dynamodb")).toEqual({ ok: true });
    const odd = canLink("polly", "ec2");
    expect(odd).toMatchObject({ ok: false, code: "not-allowed" });
    expect(!odd.ok && odd.reason).toBe("Polly does not usually send work to EC2. Polly usually sends work to file storage or monitoring.");
    const g: CloudGraph = { nodes: [user, { id: "fn", service: "lambda" }, { id: "x", service: "teleporter" }], edges: [{ from: "fn", to: "fn" }, { from: "fn", to: "user" }, { from: "fn", to: "ghost" }] };
    const codes = validateGraph(g).issues.map((i) => i.code);
    expect(codes).toEqual(["unknown-service", "self-loop", "into-actor", "unknown-node"]);
  });

  it("refuses a waiting loop but allows a loop through a queue", () => {
    const loop: CloudGraph = { nodes: [{ id: "a", service: "lambda" }, { id: "b", service: "step-functions" }, { id: "c", service: "lambda" }], edges: [{ from: "a", to: "c" }, { from: "c", to: "a" }] };
    const r = validateGraph(loop);
    expect(r.issues[0]).toMatchObject({ code: "cycle" });
    expect(r.issues[0]!.message).toMatch(/call each other in a circle: Lambda, Lambda, Lambda/);
    const queued: CloudGraph = { nodes: [user, { id: "api", service: "api-gateway" }, { id: "fn", service: "lambda" }, { id: "q", service: "sqs" }], edges: [{ from: "user", to: "api" }, { from: "api", to: "fn" }, { from: "fn", to: "q" }, { from: "q", to: "fn" }] };
    expect(validateGraph(queued).ok).toBe(true);
    expect(simulate(queued, same).warnings[0]).toMatch(/in a loop. The model counts the first pass only/);
  });
});

describe("simulate", () => {
  it("gives exact numbers for the sample app", () => {
    const m = simulate(sample, near);
    expect(m).toMatchObject({
      latencyMs: 200,
      p95LatencyMs: 220,
      demandRps: 100,
      throughputRps: 100,
      capacityRps: 1000,
      callCost: 4.2,
      idleSpend: 0,
      costScore: 4.2,
      costTier: "pay per call",
      securityScore: 75,
      availabilityScore: 85,
      bottlenecks: [],
      path: ["user", "api", "fn", "db"],
    });
    expect(m.paths).toEqual([
      { from: "user", nodes: ["user", "cf", "s3"], latencyMs: 76, p95LatencyMs: 220 },
      { from: "user", nodes: ["user", "api", "fn", "db"], latencyMs: 200, p95LatencyMs: 200 },
    ]);
    expect(m.loads.find((l) => l.nodeId === "s3")).toMatchObject({ loadRps: 20, onRequestPath: true });
    expect(m.securityNotes).toHaveLength(2);
  });

  it("answers a cache hit at the edge in about 40 ms", () => {
    const g: CloudGraph = { nodes: [user, { id: "cf", service: "cloudfront" }, { id: "s3", service: "s3" }], edges: [{ from: "user", to: "cf" }, { from: "cf", to: "s3" }] };
    expect(simulate(g, { ...near, cacheHitRate: 1 }).latencyMs).toBe(40);
  });

  it("makes a far region wait about 250 ms on the network (teaching model, not a measurement) and a second region win it back", () => {
    const far: Traffic = { rps: 100, regions: [{ name: "Lahore", share: 1, distanceClass: "far" }] };
    expect(simulate(sample, far).latencyMs).toBe(300);
    const r = whatIf(sample, far, { kind: "addRegion", name: "Lahore" });
    expect(r.ok && r.after.latencyMs).toBe(70);
    expect(r.ok && r.deltas.availabilityScore).toBe(10);
  });

  it("finds the bottleneck in a 10 times spike and wakes Lambda cold", () => {
    const m = simulate(sample, { ...near, rps: 200, spikeFactor: 10 });
    expect(m.demandRps).toBe(2000);
    expect(m.throughputRps).toBe(1000);
    expect(m.bottlenecks).toEqual([{ nodeId: "fn", reason: "Lambda gets 2,000 requests a second but can handle 1,000. Add copies, a cache or a queue in front." }]);
    expect(m.p95LatencyMs).toBe(1375);
    expect(m.warnings.some((w) => w.includes("Lambda starts cold"))).toBe(true);
  });

  it("charges an AI call heavily and makes the visitor wait for it", () => {
    const g: CloudGraph = { ...sample, nodes: [...sample.nodes, { id: "ai", service: "bedrock" }], edges: [...sample.edges, { from: "fn", to: "ai" }] };
    const m = simulate(g, { ...same, rps: 5 });
    expect(m.latencyMs).toBe(1860);
    expect(m.callCost).toBe(2.7);
    expect(m.warnings).toContain("Bedrock adds about 1,800 ms to every request on this path.");
  });

  it("raises a leak warning for an always on part with no traffic", () => {
    const g: CloudGraph = { ...sample, nodes: [...sample.nodes, { id: "nat", service: "nat-gateway" }] };
    const m = simulate(g, same);
    expect(m.costTier).toBe("leak warning");
    expect(m.idleSpend).toBe(4);
    expect(m.warnings).toContain("Leak warning: NAT Gateway runs and charges every hour, but almost no requests reach it.");
  });

  it("is deterministic: the same input gives the same output", () => {
    const t: Traffic = { rps: 350, regions: [{ name: "Karachi", share: 0.7, distanceClass: "same" }, { name: "London", share: 0.3, distanceClass: "far" }], spikeFactor: 3, cacheHitRate: 0.6 };
    const a = simulate(sample, t);
    const b = simulate(structuredClone(sample), structuredClone(t));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.latencyMs).toBe(139);
  });
});

describe("what if", () => {
  const cached: CloudGraph = {
    nodes: [user, { id: "api", service: "api-gateway" }, { id: "fn", service: "lambda" }, { id: "cache", service: "elasticache" }, { id: "db", service: "dynamodb" }],
    edges: [
      { from: "user", to: "api" },
      { from: "api", to: "fn" },
      { from: "fn", to: "cache" },
      { from: "fn", to: "db" },
    ],
  };

  it("removing ElastiCache raises the usual wait by exactly 6 ms", () => {
    const r = whatIf(cached, same, { kind: "removeNode", id: "cache" });
    if (!r.ok) throw new Error("expected ok");
    expect(r.before.latencyMs).toBe(64);
    expect(r.after.latencyMs).toBe(70);
    expect(r.deltas).toEqual({ latencyMs: 6, throughputRps: 0, costScore: -2.2, securityScore: 0, availabilityScore: 15, p95LatencyMs: -2, capacityRps: 0 });
    expect(r.plainSummary).toEqual([
      "The usual wait goes up by 6 ms, from 64 to 70 ms.",
      "The cost score goes down by 2.2, from 5.2 to 3.",
      "Staying up goes up by 15, from 70 to 85 out of 100.",
      "The wait on a slow moment goes down by 2 ms, from 72 to 70 ms.",
    ]);
  });

  it("scales traffic, sets copies and adds parts with links", () => {
    const spike = whatIf(sample, { ...near, rps: 200 }, { kind: "scaleTraffic", factor: 10 });
    expect(spike.ok && spike.deltas.throughputRps).toBe(800);
    expect(spike.ok && spike.plainSummary[1]).toMatch(/^New bottleneck: Lambda gets 2,000/);
    const copies = whatIf(sample, { ...near, rps: 2000 }, { kind: "setConfig", id: "fn", config: { replicas: 2 } });
    expect(copies.ok && copies.after.bottlenecks).toEqual([]);
    const wall = whatIf(sample, near, { kind: "addNode", node: { id: "waf", service: "waf" }, edges: [{ from: "waf", to: "api" }] });
    // The wall adds 10, and a plan of six services now also wants an audit trail, minus 5.
    expect(wall.ok && wall.deltas.securityScore).toBe(5);
    expect(wall.ok && wall.after.securityNotes).toContain("There is no record of who changed what. Turn on CloudTrail.");
    const bad = whatIf(sample, near, { kind: "addNode", node: { id: "rds", service: "rds" }, edges: [{ from: "user", to: "rds" }] });
    expect(bad.ok).toBe(false);
    expect(bad.plainSummary[0]).toMatch(/^A database should sit behind a door/);
    expect(whatIf(sample, near, { kind: "removeNode", id: "nope" }).ok).toBe(false);
  });
});

describe("compare", () => {
  it("picks the right winner for each number", () => {
    const servers: CloudGraph = {
      nodes: [user, { id: "alb", service: "elastic-load-balancing" }, { id: "ec2", service: "ec2" }, { id: "rds", service: "rds" }],
      edges: [
        { from: "user", to: "alb" },
        { from: "alb", to: "ec2" },
        { from: "ec2", to: "rds" },
      ],
    };
    const c = compare(sample, servers, same);
    expect(c.metrics.latencyMs).toMatchObject({ a: 70, b: 60, delta: -10, winner: "B" });
    expect(c.metrics.costScore).toMatchObject({ a: 4.2, b: 12, winner: "A" });
    expect(c.metrics.securityScore).toMatchObject({ a: 75, b: 65, winner: "A" });
    expect(c.metrics.availabilityScore).toMatchObject({ a: 85, b: 55, winner: "A" });
    expect(c.metrics.throughputRps.winner).toBe("tie");
    expect(c.metrics.p95LatencyMs).toMatchObject({ a: 90, b: 60, winner: "B" });
    expect(c.idleSpend).toEqual({ a: 0, b: 12, winner: "A" });
    expect(c.resilience.b.singlePoints).toEqual(["ec2", "rds"]);
    expect(c.scaling).toMatchObject({ a: 1000, b: 500, winner: "A" });
    expect(c.scaling.notes[1]).toBe("Plan B carries up to 500 requests a second; EC2 fills up first.");
    expect(c.wins).toEqual({ A: 4, B: 2 });
    expect(c.summary).toHaveLength(4);
    expect(c.summary[0]).toBe("Plan B answers faster: 60 ms against 70 ms.");
    expect(c.summary.join(" ")).not.toMatch(LONG_DASH);
  });
});
