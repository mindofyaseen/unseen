import { describe, expect, it } from "vitest";
import type { CloudGraph } from "../graph";
import { MISSIONS } from "./missions";
import { challengeStart, checkFix, pickChallenge, type Challenge } from "./challenges";

const api: CloudGraph = {
  nodes: [
    { id: "visitor", actor: "user" },
    { id: "door", service: "api-gateway" },
    { id: "worker", service: "lambda" },
    { id: "db", service: "dynamodb" },
    { id: "watch", service: "cloudwatch" },
  ],
  edges: [
    { from: "visitor", to: "door" },
    { from: "door", to: "worker" },
    { from: "worker", to: "db" },
    { from: "worker", to: "watch" },
  ],
};
const traffic = { rps: 200, regions: [{ name: "main", share: 1, distanceClass: "same" as const }] };
const withConfig = (g: CloudGraph, id: string, config: object): CloudGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, config } : n)) });

describe("challenges", () => {
  it("picks the same challenge every time", () => {
    for (const g of [api, ...MISSIONS.map((m) => m.plan)]) expect(pickChallenge(g)).toEqual(pickChallenge(g));
  });
  it("a spike is fixed by more copies of the busy worker, not by no change", () => {
    const ch: Challenge = { id: "spike-10", kind: "spike", title: "Rush", briefing: "A rush.", change: { kind: "scaleTraffic", factor: 10 }, traffic };
    const fix = checkFix(api, withConfig(api, "worker", { replicas: 3 }), ch);
    expect(fix.fixed).toBe(true);
    expect(fix.better.join(" ")).toMatch(/Requests served each second is better/);
    expect(fix.summary).toMatch(/^Fixed\./);
    const none = checkFix(api, api, ch);
    expect(none.fixed).toBe(false);
    expect(none.summary).toMatch(/Nothing has changed/);
    expect(checkFix(api, { ...api, nodes: api.nodes.map((n) => (n.id === "db" ? { ...n, label: "Notes" } : n)) }, ch).fixed).toBe(false);
  });
  it("a region going dark is fixed by a second region", () => {
    const ch = pickChallenge(api);
    expect(ch.kind).toBe("region-down");
    expect(checkFix(api, { ...api, regions: ["main", "backup"] }, ch).fixed).toBe(true);
    expect(checkFix(api, api, ch).fixed).toBe(false);
    expect(checkFix(api, withConfig(api, "worker", { replicas: 2 }), ch).fixed).toBe(false);
  });
  it("moves on to another pressure once the plan has two regions", () => {
    const two = { ...api, regions: ["main", "backup"] };
    expect(pickChallenge(two).kind).not.toBe("region-down");
  });
  it("a cost leak is fixed by removing the forgotten server", () => {
    const ch: Challenge = { ...pickChallenge(api), id: "cost-leak", kind: "cost-leak", change: { kind: "addNode", node: { id: "forgotten-server", service: "ec2" } } };
    const start = challengeStart(api, ch);
    expect(start.nodes.some((n) => n.id === "forgotten-server")).toBe(true);
    expect(checkFix(api, api, ch).fixed).toBe(true);
    expect(checkFix(start, start, ch).fixed).toBe(false);
  });
  it("a failed part is fixed by a second copy", () => {
    const ch: Challenge = { id: "part-fails-worker", kind: "part-fails", title: "Worker fails", briefing: "It fails.", change: { kind: "removeNode", id: "worker" }, traffic };
    expect(checkFix(api, withConfig(api, "worker", { replicas: 2 }), ch).fixed).toBe(true);
    expect(checkFix(api, api, ch).fixed).toBe(false);
  });
});
