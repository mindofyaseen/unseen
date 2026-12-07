import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { parseValue, solveCircuit, speakQuantity } from "./circuit";
import { PRESET_CATEGORIES, presetById, presets } from "./presets";
import { docFromBarChart, docFromTree, measurePolygon } from "./shapes";
import { verifyTactileDoc } from "./verify";
import { Explorer } from "./explorer";

describe("parseValue", () => {
  it.each([
    ["100 ohm", "ohm", 100],
    ["4.7 kΩ", "ohm", 4700],
    ["2.2kohm", "ohm", 2200],
    ["1 MΩ", "ohm", 1e6],
    ["9 V", "volt", 9],
    ["1.5V", "volt", 1.5],
    ["9", "volt", null],
    ["9 V", "ohm", null],
    [undefined, "ohm", null],
  ] as const)("%s as %s", (v, unit, expected) => {
    expect(parseValue(v, unit)).toBe(expected);
  });
});

describe("solveCircuit", () => {
  it("solves parallel resistors exactly", () => {
    const s = solveCircuit(assertTactileDoc(fixtures.parallelResistors));
    if (!s.ok) throw new Error(s.reason);
    expect(s.nodeVolts.nC).toBeCloseTo(9);
    expect(s.nodeVolts.nA).toBe(0);
    const r1 = s.components.find((c) => c.id === "r1")!;
    const r2 = s.components.find((c) => c.id === "r2")!;
    expect(r1.amps).toBeCloseTo(0.09);
    expect(r2.amps).toBeCloseTo(0.045);
    expect(s.supplyAmps).toBeCloseTo(0.135);
  });

  it("solves a series voltage divider", () => {
    const s = solveCircuit(presetById("preset-series-circuit")!.doc);
    if (!s.ok) throw new Error(s.reason);
    expect(s.nodeVolts.nC).toBeCloseTo(4); // 12 V * 100 / 300
    expect(s.components.find((c) => c.id === "r1")!.volts).toBeCloseTo(8);
    expect(s.supplyAmps).toBeCloseTo(0.04);
  });

  it("refuses a short circuit and missing values", () => {
    const shorted = structuredClone(fixtures.parallelResistors);
    shorted.elements.push({ id: "wx", type: "edge", from: "nB", to: "nA", component: "wire" });
    expect(solveCircuit(assertTactileDoc(shorted)).ok).toBe(false);
    const noValue = structuredClone(fixtures.parallelResistors);
    noValue.elements = noValue.elements.map((e) => (e.id === "r1" ? { ...e, value: undefined } : e));
    expect(solveCircuit(assertTactileDoc(noValue))).toMatchObject({ ok: false });
  });

  it("speaks quantities with friendly units", () => {
    expect(speakQuantity(0.045, "amp")).toBe("45 milliamps");
    expect(speakQuantity(9, "volt")).toBe("9 volts");
    expect(speakQuantity(1, "amp")).toBe("1 amp");
  });
});

describe("geometry", () => {
  it("measures a 3-4-5 right triangle", () => {
    const m = measurePolygon([
      [0, 0],
      [4, 0],
      [0, 3],
    ]);
    expect(m.sides).toEqual([4, 5, 3]);
    expect(m.angles[0]).toBeCloseTo(90);
    expect(m.angles.reduce((s, a) => s + a, 0)).toBeCloseTo(180);
    expect(m.area).toBe(6);
    expect(m.kind).toBe("scalene right triangle");
  });

  it("measures clockwise polygons the same way", () => {
    const m = measurePolygon([
      [0, 0],
      [0, 2],
      [2, 2],
      [2, 0],
    ]);
    expect(m.kind).toBe("square");
    expect(m.angles.every((a) => Math.abs(a - 90) < 1e-9)).toBe(true);
  });
});

describe("charts and trees", () => {
  it("builds a bar chart with highest and lowest landmarks", () => {
    const d = docFromBarChart({ id: "c1", title: "t", categories: ["a", "b", "c"], values: [3, 9, 1] });
    expect(d.landmarks.find((l) => l.id === "highest")!.say).toContain("b");
    expect(d.landmarks.find((l) => l.id === "lowest")!.say).toContain("c");
    expect(() => docFromBarChart({ id: "c2", title: "t", categories: ["a"], values: [1, 2] })).toThrow();
  });

  it("lays out a tree with the root on top and children below their parent", () => {
    const d = docFromTree({ id: "t1", title: "t", root: { label: "r", children: [{ label: "a" }, { label: "b" }] } });
    const node = (label: string) => d.elements.find((e) => e.type === "node" && e.label === label) as { at: [number, number] };
    expect(node("r").at[1]).toBe(0);
    expect(node("a").at[1]).toBe(-1);
    expect(node("r").at[0]).toBeCloseTo((node("a").at[0] + node("b").at[0]) / 2);
    expect(d.narration!.summary).toContain("leaves are a, b");
  });
});

describe("presets", () => {
  it("covers all seven categories", () => {
    const covered = new Set(presets().map((p) => p.category));
    expect(covered.size).toBe(PRESET_CATEGORIES.length);
  });

  it("every preset passes verification and can be explored", () => {
    for (const { doc } of presets()) {
      const r = verifyTactileDoc(doc);
      expect(r.summary.fail, `${doc.id}: ${JSON.stringify(r.checks.filter((c) => c.status !== "pass"))}`).toBe(0);
      const ex = new Explorer(doc);
      ex.command({ type: "describe" });
      ex.command({ type: "nextLandmark" });
      ex.dispose();
    }
  });

  it("finds the tangent point of contact and the projectile peak", () => {
    const tangent = presetById("preset-tangent")!.doc;
    expect(tangent.landmarks.some((l) => l.kind === "intersection" && Math.abs(l.at[0] - 1) < 1e-3)).toBe(true);
    const proj = presetById("preset-projectile")!.doc;
    const top = proj.landmarks.find((l) => l.kind === "vertex" || l.kind === "max")!;
    expect(top.at[0]).toBeCloseTo(11.48, 1); // v^2 sin(2t) / (2g)
    expect(top.at[1]).toBeCloseTo(5.74, 1); // v^2 sin^2 t / (2g)
  });
});
