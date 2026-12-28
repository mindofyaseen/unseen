import { describe, expect, it } from "vitest";
import { gateScene } from "../sceneGraph";
import { reliefV2 } from "../exporters/relief";
import { distinct, earconFor } from "../walk/earcons";
import { MOLECULES, buildMolecule, moleculeDoc } from "./molecules";

describe("chemistry lab (3.1)", () => {
  it("every library molecule is a valid diagram that passes the gate and prints watertight", () => {
    for (const m of MOLECULES) {
      const doc = moleculeDoc(m.id)!;
      expect(gateScene(doc).ok, m.id).toBe(true);
      expect(reliefV2(doc).check.ok, m.id).toBe(true);
    }
  });

  it("gives the right formula and mass", () => {
    const water = buildMolecule(MOLECULES[0]!);
    expect(water.ok && water.formula).toBe("H2O");
    expect(water.ok && water.molarMass).toBeCloseTo(18.02, 1);
    const ethanol = buildMolecule(MOLECULES.find((m) => m.id === "chem-ethanol")!);
    expect(ethanol.ok && ethanol.formula).toBe("C2H6O");
  });

  it("refuses a molecule with the wrong number of bonds, in words", () => {
    const r = buildMolecule({ id: "x", title: "Bad", atoms: [{ id: "c", element: "C", at: [0, 0] }, { id: "h", element: "H", at: [1, 0] }], bonds: [{ a: "c", b: "h" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.join(" ")).toMatch(/carbon/i);
  });
});

describe("walk earcons (1.3)", () => {
  it("gives each atom a sound that differs by more than pitch", () => {
    const doc = moleculeDoc("chem-ethanol")!;
    const by = (label: RegExp) => earconFor(doc.elements.find((e) => e.type === "node" && re(e.label, label))!);
    const re = (l: string | undefined, r: RegExp) => !!l && r.test(l);
    expect(by(/^Carbon/).kind).toBe("carbon");
    expect(by(/^Oxygen/).kind).toBe("oxygen");
    expect(distinct(by(/^Carbon/), by(/^Hydrogen/))).toBe(true);
    expect(distinct(by(/^Oxygen/), by(/^Hydrogen/))).toBe(true);
  });

  it("knows circuit parts, food webs and cells", () => {
    expect(earconFor({ id: "e", type: "edge", from: "a", to: "b", directed: false, component: "battery", style: {} } as never).kind).toBe("battery");
    expect(earconFor({ id: "n", type: "node", at: [0, 0], label: "Grass", style: {} } as never).kind).toBe("producer");
    expect(earconFor({ id: "n", type: "node", at: [0, 0], label: "Hawk", style: {} } as never).kind).toBe("predator");
    expect(earconFor({ id: "n", type: "node", at: [0, 0], label: "Mitochondria", style: {} } as never).kind).toBe("mitochondrion");
    expect(earconFor({ id: "n", type: "node", at: [0, 0], label: "Box", style: {} } as never).kind).toBe("node");
  });
});

describe("typed molecules (3.1)", async () => {
  const { parseMolecule } = await import("./parse");
  it("builds methane from words and places every atom", () => {
    const r = parseMolecule("Methane", "C H H H H", "1-2 1-3 1-4 1-5");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const built = buildMolecule(r.input);
    expect(built.ok && built.formula).toBe("CH4");
    expect(new Set(r.input.atoms.map((a) => a.at.join())).size).toBe(5);
  });
  it("reads double bonds and explains mistakes", () => {
    const co2 = parseMolecule("", "C O O", "1=2 1=3");
    expect(co2.ok && buildMolecule(co2.input).ok).toBe(true);
    expect(parseMolecule("", "C X", "")).toMatchObject({ ok: false });
    expect(parseMolecule("", "C H", "1-3")).toMatchObject({ ok: false });
  });
});

describe("walking a molecule is the hint", () => {
  it("tells a newcomer to use walk mode", async () => {
    const { gateScene } = await import("../sceneGraph");
    const { layerHint } = await import("../layers/layers");
    const { MOLECULES, moleculeDoc } = await import("./molecules");
    const g = gateScene(moleculeDoc(MOLECULES[0]!.id)!);
    if (!g.ok) throw new Error("gate");
    expect(layerHint(g.scene, 1)).toMatch(/walk mode/);
  });
});
