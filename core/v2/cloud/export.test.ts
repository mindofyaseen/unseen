import { parseTactileDoc } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { glueStencilPdf, slateGuidePdf, swellSvg } from "../exporters/paper";
import { reliefV2 } from "../exporters/relief";
import { BLUEPRINTS } from "./blueprints";
import { depths, toTactileDoc } from "./export";
import { CloudGraphError } from "./simulator";
import type { CloudGraph } from "./graph";

const small: CloudGraph = {
  nodes: [{ id: "u", actor: "user" }, { id: "door", service: "api-gateway" }, { id: "fn", service: "lambda" }, { id: "db", service: "dynamodb" }],
  edges: [{ from: "u", to: "door" }, { from: "door", to: "fn" }, { from: "fn", to: "db" }],
};

describe("cloud plan to tactile document", () => {
  it("lays out columns by links from the visitor and rows by order", () => {
    expect([...depths(small).values()]).toEqual([0, 1, 2, 3]);
    const doc = toTactileDoc(small, "A small API");
    const nodes = doc.elements.filter((e) => e.type === "node");
    expect(nodes.map((n) => (n.type === "node" ? n.at : null))).toEqual([[0, 0], [4, 0], [8, 0], [12, 0]]);
    expect(doc.elements.filter((e) => e.type === "edge")).toHaveLength(3);
    expect(doc.elements.some((e) => e.type === "label" && e.text === "A small API")).toBe(true);
    expect(doc.meta.subject).toBe("cs.cloud");
  });

  it("is deterministic and round trips through the schema", () => {
    const a = toTactileDoc(small, "A small API");
    expect(toTactileDoc(small, "A small API")).toEqual(a);
    const back = parseTactileDoc(JSON.parse(JSON.stringify(a)));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.doc).toEqual(a);
  });

  it("refuses an invalid plan", () => {
    expect(() => toTactileDoc({ nodes: [{ id: "u", actor: "user" }, { id: "db", service: "rds" }], edges: [{ from: "u", to: "db" }] }, "Bad")).toThrow(CloudGraphError);
  });

  it("is accepted by all four exporters for every blueprint", () => {
    for (const b of BLUEPRINTS) {
      const doc = toTactileDoc(b.graph, b.title);
      expect(swellSvg(doc)).toContain("<svg");
      expect(new TextDecoder().decode(slateGuidePdf(doc)).startsWith("%PDF")).toBe(true);
      expect(new TextDecoder().decode(glueStencilPdf(doc)).startsWith("%PDF")).toBe(true);
      expect(reliefV2(doc).check.ok, b.id).toBe(true);
    }
  }, 60_000);
});
