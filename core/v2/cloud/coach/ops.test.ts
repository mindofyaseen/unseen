import { describe, expect, it } from "vitest";
import { validateGraph, type CloudGraph } from "../graph";
import { BuildOps, applyOps, type BuildOp } from "./ops";

const start: CloudGraph = { nodes: [{ id: "visitor", actor: "user" }], edges: [] };

describe("applyOps", () => {
  it("applies valid steps with stable ids", () => {
    const ops: BuildOp[] = [
      { op: "add", service: "api-gateway" },
      { op: "add", service: "lambda", label: "Worker" },
      { op: "connect", from: "visitor", to: "api-gateway-1" },
      { op: "connect", from: "api-gateway-1", to: "lambda-1" },
      { op: "rename", id: "lambda-1", label: "Homework worker" },
    ];
    const r = applyOps(start, ops);
    expect(r.refused).toEqual([]);
    expect(r.done).toHaveLength(5);
    expect(r.graph.nodes.map((n) => n.id)).toEqual(["visitor", "api-gateway-1", "lambda-1"]);
    expect(validateGraph(r.graph).ok).toBe(true);
    expect(applyOps(r.graph, [{ op: "add", service: "lambda" }]).graph.nodes.at(-1)!.id).toBe("lambda-2");
  });
  it("refuses an unknown service, an unknown id and a blocked link with a reason", () => {
    const r = applyOps(start, [
      { op: "add", service: "flux-capacitor" },
      { op: "add", service: "dynamodb", id: "db" },
      { op: "connect", from: "visitor", to: "db" },
      { op: "remove", id: "ghost" },
    ]);
    expect(r.done).toHaveLength(1);
    expect(r.refused.map((x) => x.op.op)).toEqual(["add", "connect", "remove"]);
    expect(r.refused[0]!.reason).toMatch(/no part called flux-capacitor/);
    expect(r.refused[1]!.reason).toMatch(/behind a door/);
    expect(r.refused[2]!.reason).toMatch(/ghost/);
    expect(r.graph.edges).toEqual([]);
  });
  it("removes a part with its links and caps the steps at five", () => {
    const g = applyOps(start, [{ op: "add", service: "cloudfront", id: "near" }, { op: "connect", from: "visitor", to: "near" }]).graph;
    const r = applyOps(g, [{ op: "remove", id: "near" }]);
    expect(r.graph).toEqual(start);
    const six: BuildOp[] = Array.from({ length: 6 }, () => ({ op: "add", service: "s3" }));
    expect(BuildOps.safeParse(six).success).toBe(false);
    expect(applyOps(start, six).refused).toHaveLength(1);
  });
});
