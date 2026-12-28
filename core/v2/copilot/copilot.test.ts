import { TACTILE_SCHEMA_ID, parseTactileDoc } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { compileScene } from "../sceneGraph";
import { explainScene } from "./explain";
import { routeUtterance } from "./router";

describe("two tier co-pilot router (2.2)", () => {
  it("answers Unseen 2.0 phrases in the browser", () => {
    expect(routeUtterance("layer two")).toEqual({ tier: 1, kind: "v2", action: { kind: "layer", layer: 2 } });
    expect(routeUtterance("What is near me?")).toMatchObject({ tier: 1, action: { kind: "sonar" } });
    expect(routeUtterance("parat ek")).toMatchObject({ tier: 1, action: { kind: "layer", layer: 1 } });
  });

  it("uses the app's grammar for its own commands", () => {
    expect(routeUtterance("next key point")).toMatchObject({ tier: 1, kind: "voice" });
    expect(routeUtterance("where am I")).toMatchObject({ tier: 1, kind: "voice" });
  });

  it("sends only real questions to the grounded tutor", () => {
    expect(routeUtterance("why does the curve go up after the vertex")).toMatchObject({ tier: 2, kind: "ask" });
    expect(routeUtterance("   ")).toEqual({ tier: 0, kind: "empty" });
  });
});

describe("grounded explainer (2.1)", () => {
  const r = parseTactileDoc({ schema: TACTILE_SCHEMA_ID, id: "t", meta: { title: "Two curves", subject: "math.functions" }, space: { dimensions: 2, x: { min: -5, max: 5 }, y: { min: -5, max: 5 } }, elements: [{ id: "f", type: "function", expr: "x^2 - 4", label: "f" }, { id: "g", type: "function", expr: "sqrt(x)", label: "g", lineStyle: "dashed" }] });
  if (!r.ok) throw new Error("bad");
  const lines = explainScene(r.doc, compileScene(r.doc));

  it("reads formulas through the prosody compiler and names line styles", () => {
    expect(lines).toContain("f: y equals x squared, minus 4.");
    expect(lines).toContain("g: y equals the square root of x, dashed line.");
  });

  it("states key points and gaps from the engine", () => {
    expect(lines.some((l) => /crosses the x axis/.test(l))).toBe(true);
    expect(lines.some((l) => /^g has no value from x -5/.test(l) || /^g has no value from x minus 5/.test(l))).toBe(true);
  });

  it("has an Urdu version", () => {
    expect(explainScene(r.doc, compileScene(r.doc), "ur").join(" ")).toMatch(/[\u0600-\u06FF]/);
  });
});
