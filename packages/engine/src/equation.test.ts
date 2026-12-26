import { describe, expect, it } from "vitest";
import { docFromEquations, niceStep } from "./equation";
import { verifyTactileDoc } from "./verify";

describe("docFromEquations", () => {
  it("builds an exact, verified document with landmarks", () => {
    const r = docFromEquations({ equations: ["y = x^2 - 4x + 3"], xRange: [-2, 6] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.doc.meta.source.kind).toBe("equation");
    expect(r.doc.landmarks.find((l) => l.kind === "vertex")!.at).toEqual([2, -1]);
    expect(r.doc.space.y.min).toBeLessThan(-1);
    expect(r.doc.space.y.max).toBeGreaterThan(0);
    expect(verifyTactileDoc(r.doc).confidence).toBe("high");
  });

  it("finds intersections between several equations", () => {
    const r = docFromEquations({ equations: ["sin(x)", "f(x) = cos(x)"], xRange: [0, 6.283185307179586] });
    expect(r.ok && r.doc.landmarks.filter((l) => l.kind === "intersection")).toHaveLength(2);
  });

  it("fits y around asymptotes without exploding", () => {
    const r = docFromEquations({ equations: ["1/x"] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.doc.space.y.max - r.doc.space.y.min).toBeLessThan(200);
  });

  it.each([["sin(50*x)"], ["max(0, x)"], ["0"], ["floor(x)"], ["sign(x)"], ["1e-12*x"], ["tan(x)"], ["1e9*x^3"]])("builds a document for %s", (equation) => {
    const r = docFromEquations({ equations: [equation] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.doc.landmarks.length).toBeLessThan(20);
  });

  it("builds a document when the same equation is typed twice and when the title is very long", () => {
    const same = docFromEquations({ equations: ["x^2", "x^2"] });
    expect(same.ok).toBe(true);
    const long = docFromEquations({ equations: Array(4).fill(`x + ${"1 + ".repeat(20)}1`) });
    expect(long.ok && long.doc.meta.title.length).toBeLessThanOrEqual(200);
    expect(docFromEquations({ equations: ["x"], title: "word ".repeat(60) }).ok).toBe(true);
  });

  it.each([
    [{ equations: [] }, /at least one/],
    [{ equations: ["x^^2"] }, /Cannot read/],
    [{ equations: ["a*x"] }, /Use only x/],
    [{ equations: ["x", "x", "x", "x", "x"] }, /at most four/],
    [{ equations: ["x"], xRange: [5, 1] as [number, number] }, /x range/],
  ])("rejects bad input %#", (input, message) => {
    const r = docFromEquations(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(message);
  });

  it("picks nice grid steps", () => {
    expect(niceStep(20)).toBe(2);
    expect(niceStep(8)).toBe(1);
    expect(niceStep(2 * Math.PI)).toBe(0.5);
    expect(niceStep(1000)).toBe(100);
  });
});
