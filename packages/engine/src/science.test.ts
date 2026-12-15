import { describe, expect, it } from "vitest";
import { contourLines, docFromContours, docFromLayers, docFromMolecule, hillFormula, moleculeFacts, moleculeProblems, peaksAndPasses, speakFormula, vsepr } from "./science";
import { GraphWalk } from "./graphwalk";
import { Explorer } from "./explorer";

const ethanolAtoms = [
  { id: "c1", element: "C" as const, at: [0, 0] as [number, number] },
  { id: "c2", element: "C" as const, at: [2, 0] as [number, number] },
  { id: "o", element: "O" as const, at: [4, 0] as [number, number] },
  { id: "ho", element: "H" as const, at: [5, 1] as [number, number] },
  { id: "h1", element: "H" as const, at: [-1, 0] as [number, number] },
  { id: "h2", element: "H" as const, at: [0, 1] as [number, number] },
  { id: "h3", element: "H" as const, at: [0, -1] as [number, number] },
  { id: "h4", element: "H" as const, at: [2, 1] as [number, number] },
  { id: "h5", element: "H" as const, at: [2, -1] as [number, number] },
];
const ethanolBonds = [
  { a: "c1", b: "c2" },
  { a: "c2", b: "o" },
  { a: "o", b: "ho" },
  { a: "c1", b: "h1" },
  { a: "c1", b: "h2" },
  { a: "c1", b: "h3" },
  { a: "c2", b: "h4" },
  { a: "c2", b: "h5" },
];

describe("molecules (F31)", () => {
  it("computes the formula, molar mass and 3D shape around each atom", () => {
    expect(moleculeFacts({ atoms: ethanolAtoms })).toEqual({ formula: "C2H6O", molarMass: 46.07 });
    expect(speakFormula("C2H6O")).toBe("C 2, H 6, O");
    expect(hillFormula(["O", "H", "H"])).toBe("H2O");
    expect(vsepr(2, 2)).toEqual({ neighbours: 2, lonePairs: 2, shape: "bent", angle: 104.5 });
    expect(vsepr(2, 0).shape).toBe("linear");
    const doc = docFromMolecule({ id: "ethanol", title: "Ethanol", atoms: ethanolAtoms, bonds: ethanolBonds });
    expect(doc.landmarks.find((l) => l.id === "o-lm")?.say).toBe("Oxygen, 2 bonds. 2 lone pairs. In 3D the bonds around it are bent, about 104.5 degrees apart.");
    expect(doc.narration?.summary).toContain("formula C 2, H 6, O, molar mass 46.1 grams per mole");
  });

  it("refuses a molecule with the wrong number of bonds", () => {
    expect(moleculeProblems({ atoms: [{ id: "c", element: "C", at: [0, 0] }, { id: "o", element: "O", at: [1, 0] }], bonds: [{ a: "c", b: "o", order: 2 }] })).toEqual(["carbon c has 2 bonds; a neutral carbon has 4."]);
  });

  it("is walked atom by atom with the bond type", () => {
    const co2 = docFromMolecule({
      id: "co2",
      title: "Carbon dioxide",
      atoms: [
        { id: "o1", element: "O", at: [0, 0] },
        { id: "c", element: "C", at: [2, 0] },
        { id: "o2", element: "O", at: [4, 0] },
      ],
      bonds: [
        { a: "o1", b: "c", order: 2 },
        { a: "c", b: "o2", order: 2 },
      ],
    });
    const w = new GraphWalk(co2);
    w.goTo("c");
    expect(w.arrival()).toBe("Carbon. 2 ways on: to Oxygen 1, double bond; to Oxygen 2, double bond.");
  });
});

describe("layers (F31)", () => {
  it("stacks layers and walks down one at a time", () => {
    const doc = docFromLayers({ id: "leaf", title: "Leaf", layers: [{ name: "Upper epidermis" }, { name: "Palisade layer", thickness: 2 }, { name: "Spongy layer" }, { name: "Lower epidermis" }] });
    const e = new Explorer(doc);
    expect(e.currentMode).toBe("walk");
    const w = new GraphWalk(doc);
    expect(w.isChain).toBe(true);
    expect(w.arrival()).toBe("1 of 4: Upper epidermis. Down: Palisade layer.");
    expect(w.follow().text).toBe("2 of 4: Palisade layer. Down: Spongy layer.");
  });
});

describe("contour maps (F31)", () => {
  const hill = (x: number, y: number) => 300 * Math.exp(-(x * x + y * y));
  it("traces closed contour rings around a hill", () => {
    const lines = contourLines(hill, [-2, 2], [-2, 2], 150, 41);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.closed).toBe(true);
    const r = Math.sqrt(Math.log(2));
    for (const [x, y] of lines[0]!.points) expect(Math.abs(Math.hypot(x, y) - r)).toBeLessThan(0.03);
  });

  it("finds two peaks and the pass between them", () => {
    const two = (x: number, y: number) => 300 * Math.exp(-((x - 1) ** 2 + y * y)) + 300 * Math.exp(-((x + 1) ** 2 + y * y));
    const f = peaksAndPasses(two, [-3, 3], [-2, 2], 61);
    expect(f.filter((p) => p.kind === "peak")).toHaveLength(2);
    const pass = f.filter((p) => p.kind === "pass");
    expect(pass).toHaveLength(1);
    expect(Math.abs(pass[0]!.at[0])).toBeLessThan(0.1);
    const doc = docFromContours({ id: "hills", title: "Two hills", expr: "300*exp(-((x-1)^2+y^2)) + 300*exp(-((x+1)^2+y^2))", x: [-3, 3], y: [-2, 2], levels: [100, 200, 300] });
    expect(doc.narration?.summary).toContain("2 peaks and 1 pass");
    expect(doc.elements.every((e) => e.type === "curve")).toBe(true);
  });
});
