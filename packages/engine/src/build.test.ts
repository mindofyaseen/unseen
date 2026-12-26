import { describe, expect, it } from "vitest";
import { parseTactileDoc } from "@unseen/tactile-schema";
import { buildDoc, isBuildSpec, parseBuild, spokenToExpr } from "./build";
import { isVoiceAction, parseVoiceCommand } from "./voicecommands";

describe("draw by ear", () => {
  it("reads spoken maths", () => {
    expect(spokenToExpr("x squared minus 4 x plus 3")).toBe("x^2 - 4x + 3");
    expect(spokenToExpr("two times sine of x")).toBe("2 * sin(x)");
    expect(spokenToExpr("x to the power of 3 minus one")).toBe("x^3 - 1");
    expect(spokenToExpr("1 over x")).toBe("1 / x");
  });

  it("parses functions, circuits and triangles", () => {
    expect(parseBuild("plot y equals x squared minus four")).toEqual({ kind: "function", expr: "x^2 - 4" });
    expect(parseBuild("Draw y = 2x + 1")).toEqual({ kind: "function", expr: "2x + 1" });
    expect(parseBuild("build a circuit with a 9 volt battery and 100 and 200 ohm resistors in parallel")).toEqual({ kind: "circuit", volts: 9, ohms: [100, 200], layout: "parallel" });
    expect(parseBuild("make a circuit with a twelve volt battery and three 100 ohm resistors")).toEqual({ kind: "circuit", volts: 12, ohms: [100, 100, 100], layout: "series" });
    expect(parseBuild("build a circuit with a 6 V battery and a 2.2 k resistor")).toEqual({ kind: "circuit", volts: 6, ohms: [2200], layout: "series" });
    expect(parseBuild("draw a triangle with sides 3, 4 and 5")).toEqual({ kind: "triangle", sides: [3, 4, 5] });
    expect(parseBuild("draw a right triangle with legs 6 and 8")).toEqual({ kind: "triangle", sides: [6, 10, 8] });
  });

  it("reads numbers the way people say them", () => {
    expect(parseBuild("build a circuit with a 9 volt battery and a one thousand ohm resistor")).toEqual({ kind: "circuit", volts: 9, ohms: [1000], layout: "series" });
    expect(parseBuild("build a circuit with a 9 volt battery and one hundred and fifty ohm resistor")).toEqual({ kind: "circuit", volts: 9, ohms: [150], layout: "series" });
    expect(parseBuild("build a circuit with a 9 volt battery and a 1,000 ohm resistor")).toEqual({ kind: "circuit", volts: 9, ohms: [1000], layout: "series" });
    expect(parseBuild("plot y equals one thousand x")).toEqual({ kind: "function", expr: "1000x" });
    expect(parseBuild("draw a triangle with sides 20, 5 and 18")).toEqual({ kind: "triangle", sides: [20, 5, 18] });
    expect(parseBuild("draw a triangle with sides twenty, five and eighteen")).toEqual({ kind: "triangle", sides: [20, 5, 18] });
  });

  it("counts resistors apart from their values", () => {
    const ohms = (said: string) => {
      const spec = parseBuild(`build a circuit with a 9 volt battery and ${said}`);
      return spec?.kind === "circuit" ? spec.ohms : null;
    };
    expect(ohms("two resistors of 50 ohms each")).toEqual([50, 50]);
    expect(ohms("two resistors, 10 and 20 ohms")).toEqual([10, 20]);
    expect(ohms("a 100 ohm resistor and two 50 ohm resistors")).toEqual([100, 50, 50]);
    expect(ohms("one 100 ohm and one 200 ohm resistor")).toEqual([100, 200]);
    expect(ohms("100, 200 and 300 ohm resistors")).toEqual([100, 200, 300]);
    expect(ohms("100 200 and 300 ohm resistors")).toEqual([100, 200, 300]);
    expect(ohms("a 4.7 kilo ohm resistor and a 330 ohm resistor")).toEqual([4700, 330]);
  });

  it("does not make up a value that was not said", () => {
    for (const p of [
      "build a circuit with a 9 volt battery and two resistors",
      "build a circuit with a 9 volt battery and three resistors of 10 and 20 ohms",
      "build a circuit with two 9 volt batteries and a 10 ohm resistor",
      "build a circuit with a battery and a 10 ohm resistor",
    ])
      expect(parseBuild(p), p).toBeNull();
  });

  it("leaves other phrases alone", () => {
    for (const p of ["next point", "open the library", "what is the slope at x equals 3", "draw a triangle", "build a circuit", "plot y equals banana", "teach me circuits"]) expect(parseBuild(p)).toBeNull();
  });

  it("builds an exact function with computed key points", () => {
    const r = buildDoc({ kind: "function", expr: "x^2 - 4" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parseTactileDoc(r.doc).ok).toBe(true);
    expect(r.doc.landmarks.some((l) => l.kind === "root" && Math.abs(l.at[0] - 2) < 1e-6)).toBe(true);
    expect(r.say).toMatch(/^Built the graph of y = x\^2 - 4\./);
  });

  it("builds and solves series and parallel circuits", () => {
    const s = buildDoc({ kind: "circuit", volts: 9, ohms: [100, 200], layout: "series" });
    expect(s.ok && s.say).toContain("The total resistance is 300 ohms and the battery supplies 30 milliamps");
    const p = buildDoc({ kind: "circuit", volts: 9, ohms: [100, 200], layout: "parallel" });
    expect(p.ok && p.say).toContain("The total resistance is 66.67 ohms and the battery supplies 135 milliamps");
    if (p.ok) expect(parseTactileDoc(p.doc).ok).toBe(true);
  });

  it("builds a triangle and refuses one that cannot exist", () => {
    const t = buildDoc({ kind: "triangle", sides: [3, 4, 5] });
    expect(t.ok && t.say).toMatch(/right triangle/);
    expect(t.ok && t.say).toContain("area is 6");
    const bad = buildDoc({ kind: "triangle", sides: [1, 2, 10] });
    expect(bad).toEqual({ ok: false, say: "Sides 1, 2 and 10 cannot make a triangle: the two shorter sides must add up to more than the longest side." });
  });

  it("is a checked voice action, and too large specs are refused", () => {
    const a = parseVoiceCommand("draw a triangle with sides 3, 4 and 5");
    expect(a).toEqual({ kind: "build", spec: { kind: "triangle", sides: [3, 4, 5] } });
    expect(isVoiceAction(a)).toBe(true);
    expect(isBuildSpec({ kind: "circuit", volts: 9, ohms: Array(7).fill(10), layout: "series" })).toBe(false);
    expect(isBuildSpec({ kind: "function", expr: "x", extra: 1 })).toBe(false);
    expect(isVoiceAction({ kind: "build", spec: { kind: "triangle", sides: [3, 4, -5] } })).toBe(false);
  });
});
