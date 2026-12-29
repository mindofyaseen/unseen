import { describe, expect, it } from "vitest";
import { assertTactileDoc, parseTactileDoc, tactileJsonSchema, TACTILE_SCHEMA_ID } from "./index";
import { fixtures, parabola } from "./fixtures";

const clone = <T>(v: T): T => structuredClone(v);

describe("fixtures", () => {
  for (const [name, doc] of Object.entries(fixtures)) {
    it(`${name} is a valid Tactile document`, () => {
      const result = parseTactileDoc(doc);
      expect(result.ok, JSON.stringify(!result.ok && result.issues)).toBe(true);
    });
  }

  it("parabola landmarks match y = x^2 - 4x + 3", () => {
    const f = (x: number) => x * x - 4 * x + 3;
    for (const lm of assertTactileDoc(parabola).landmarks) {
      expect(f(lm.at[0])).toBeCloseTo(lm.at[1], 10);
    }
  });

  it("sine and cosine landmarks lie on their curves", () => {
    const doc = assertTactileDoc(fixtures.sineCosine);
    for (const lm of doc.landmarks) {
      const [x, y] = lm.at;
      if (lm.on?.includes("sin")) expect(Math.sin(x)).toBeCloseTo(y, 10);
      if (lm.on?.includes("cos")) expect(Math.cos(x)).toBeCloseTo(y, 10);
    }
  });
});

describe("defaults", () => {
  it("fills landmarks, params and meta defaults", () => {
    const doc = assertTactileDoc({
      schema: TACTILE_SCHEMA_ID,
      id: "min",
      meta: { title: "Minimal", subject: "math.functions" },
      space: { dimensions: 2, x: { min: 0, max: 1 }, y: { min: 0, max: 1 } },
      elements: [{ id: "p", type: "point", at: [0.5, 0.5] }],
    });
    expect(doc.landmarks).toEqual([]);
    expect(doc.params).toEqual([]);
    expect(doc.meta.locale).toBe("en");
    expect(doc.meta.verification.status).toBe("draft");
    expect(doc.elements[0]).toMatchObject({ style: "dot" });
  });
});

describe("rejections", () => {
  it("rejects a wrong schema id", () => {
    const bad = { ...clone(parabola), schema: "unseen.tactile/v0" };
    expect(parseTactileDoc(bad).ok).toBe(false);
  });

  it("rejects duplicate element ids", () => {
    const bad = clone(parabola);
    bad.elements.push({ id: "f1", type: "point", at: [0, 0] });
    const result = parseTactileDoc(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.some((i) => i.message.includes("duplicate element id"))).toBe(true);
  });

  it("rejects edges that point to missing nodes", () => {
    const bad = clone(fixtures.parallelResistors);
    bad.elements.push({ id: "wx", type: "edge", from: "nA", to: "nZ", component: "wire" });
    const result = parseTactileDoc(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues).toContainEqual(expect.objectContaining({ path: expect.stringContaining("to") }));
  });

  it("rejects landmarks on unknown elements", () => {
    const bad = clone(parabola);
    bad.landmarks = [{ id: "v", kind: "vertex", at: [2, -1], on: ["nope"] }];
    expect(parseTactileDoc(bad).ok).toBe(false);
  });

  it("rejects params outside their range", () => {
    const bad = clone(parabola);
    bad.params = [{ id: "a", label: "a", value: 9, min: -5, max: 5, step: 0.1 }];
    expect(parseTactileDoc(bad).ok).toBe(false);
  });

  it("rejects inverted axes and non-finite numbers", () => {
    const inverted = clone(parabola);
    inverted.space.x = { min: 5, max: 1 };
    expect(parseTactileDoc(inverted).ok).toBe(false);

    const nan = clone(parabola);
    nan.landmarks = [{ id: "v", kind: "vertex", at: [Number.NaN, 0] }];
    expect(parseTactileDoc(nan).ok).toBe(false);
  });

  it("never throws on garbage", () => {
    for (const junk of [null, undefined, 42, "x", [], { schema: TACTILE_SCHEMA_ID }]) {
      expect(() => parseTactileDoc(junk)).not.toThrow();
      expect(parseTactileDoc(junk).ok).toBe(false);
    }
  });
});

describe("json schema", () => {
  it("exports a JSON Schema with the element union", () => {
    const schema = tactileJsonSchema();
    expect(schema.$schema).toContain("2020-12");
    expect(JSON.stringify(schema)).toContain("function");
    expect(JSON.stringify(schema)).toContain("unseen.tactile/v1");
  });
});

describe("category confidence", () => {
  const withCategories = (categoryConfidence: unknown) => ({ ...parabola, meta: { ...parabola.meta, categoryConfidence } });

  it("is optional, so older documents stay valid", () => {
    const r = parseTactileDoc(parabola);
    expect(r.ok && r.doc.meta.categoryConfidence).toBeUndefined();
  });

  it("holds one level per kind of content", () => {
    const list = [
      { category: "geometry", level: "low", reason: "Shapes from photos are often measured wrong.", suggest: "exact_input" },
      { category: "function", level: "high", reason: "Same as the whole diagram." },
    ];
    const r = parseTactileDoc(withCategories(list));
    expect(r.ok && r.doc.meta.categoryConfidence).toEqual(list);
  });

  it("rejects an unknown category, level or suggestion, a missing reason and a category twice", () => {
    const good = { category: "circuit", level: "medium", reason: "x" };
    for (const bad of [
      [{ ...good, category: "music" }],
      [{ ...good, level: "certain" }],
      [{ ...good, suggest: "guess" }],
      [{ category: "circuit", level: "medium" }],
      [good, good],
    ]) {
      expect(parseTactileDoc(withCategories(bad)).ok).toBe(false);
    }
  });

  it("appears in the JSON Schema", () => {
    const text = JSON.stringify(tactileJsonSchema());
    expect(text).toContain("categoryConfidence");
    expect(text).toContain("exact_input");
  });
});
