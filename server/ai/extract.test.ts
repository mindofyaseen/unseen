import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));

const { normalizeCandidate, toolSchema } = await import("./extract");

describe("normalizeCandidate", () => {
  it("drops a grid without a usable major step", () => {
    const c = normalizeCandidate({ space: { grid: { major: 0, minor: 0.5 } } });
    expect((c.space as { grid?: unknown }).grid).toBeUndefined();
  });
  it("drops only a bad minor step", () => {
    const c = normalizeCandidate({ space: { grid: { major: 1, minor: 0 } } });
    expect((c.space as { grid: unknown }).grid).toEqual({ major: 1 });
  });
});

describe("toolSchema", () => {
  it("removes keywords some model decoders reject", () => {
    const text = JSON.stringify(toolSchema());
    expect(text).not.toContain("propertyNames");
    expect(text).not.toContain("$schema");
  });
});
describe("a model never sets layers, line styles or captions", () => {
  it("does not offer them in the photo tool schema", () => {
    const text = JSON.stringify(toolSchema());
    for (const k of ["layer", "lineStyle", "brailleCaption"]) expect(text).not.toContain(`"${k}"`);
    expect(text).toContain('"label"');
  });

  it("drops them from a model's answer", () => {
    const out = normalizeCandidate({ elements: [{ id: "f", type: "function", expr: "x", layer: 3, lineStyle: "dashed", brailleCaption: "x" }] });
    expect((out.elements as Record<string, unknown>[])[0]).toEqual({ id: "f", type: "function", expr: "x" });
  });
});

describe("a model never sets the per kind confidence", () => {
  it("is not offered in the tool schema and is dropped from an answer", () => {
    expect(JSON.stringify(toolSchema())).not.toContain("categoryConfidence");
    const out = normalizeCandidate({ meta: { title: "t", categoryConfidence: [{ category: "geometry", level: "high", reason: "trust me" }] } });
    expect(out.meta).toEqual({ title: "t" });
  });
});
