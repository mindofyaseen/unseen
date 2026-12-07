import { describe, expect, it } from "vitest";
import { compileExpr, ExprError, tryCompileExpr } from "./expr";

const ev = (src: string, scope: Record<string, number> = {}) => compileExpr(src)(scope);

describe("compileExpr", () => {
  it.each([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["2^3^2", 512],
    ["2**3", 8],
    ["-2^2", -4],
    ["2^-1", 0.5],
    ["10 / 4", 2.5],
    ["1e3 + .5", 1000.5],
    ["sqrt(16) + abs(-3)", 7],
    ["max(1, 5, 3) - min(4, 2)", 3],
    ["pow(2, 10)", 1024],
    ["2pi", 2 * Math.PI],
    ["3(1+1)", 6],
    ["(1+1)(2+2)", 8],
  ])("%s = %d", (src, expected) => {
    expect(ev(src)).toBeCloseTo(expected, 12);
  });

  it("evaluates variables and params", () => {
    const f = compileExpr("a*x^2 + b*x + c");
    expect([...f.variables].sort()).toEqual(["a", "b", "c", "x"]);
    expect(f({ a: 1, b: -4, c: 3, x: 2 })).toBe(-1);
    expect(ev("2x + 1", { x: 3 })).toBe(7);
    expect(ev("x sin(x)", { x: Math.PI / 2 })).toBeCloseTo(Math.PI / 2, 12);
  });

  it("treats a name before parentheses as multiplication, so vertex form works", () => {
    expect(ev("a(x-h)^2 + k", { a: 2, h: 1, k: 3, x: 4 })).toBe(21);
  });

  it("returns NaN for unknown variables instead of throwing", () => {
    expect(Number.isNaN(ev("y + 1"))).toBe(true);
  });

  it.each(["1 +", "(1 + 2", "sin x", "1 $ 2", "max()", "pow(1)", ")"])("rejects %s", (src) => {
    expect(() => compileExpr(src)).toThrow(ExprError);
  });

  it("rejects very long and deeply nested input", () => {
    expect(() => compileExpr("x+".repeat(300) + "x")).toThrow(/too long/);
    expect(() => compileExpr("(".repeat(100) + "x" + ")".repeat(100))).toThrow(/nested/);
  });

  it("never runs code: property names are just variables", () => {
    expect(Number.isNaN(ev("constructor + __proto__"))).toBe(true);
    expect(tryCompileExpr("process.exit(1)").ok).toBe(false);
  });
});
