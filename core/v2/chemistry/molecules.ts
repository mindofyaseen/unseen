import { docFromMolecule, moleculeFacts, moleculeProblems, type MoleculeInput } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The chemistry lab (Unseen 2.0, item 3.1): school molecules drawn as exact structural formulas, so
 * a student can walk from atom to atom by ear, print the structure, or build their own. Every
 * molecule here is checked by the engine (bond counts per element) before it becomes a diagram.
 * Positions are a flat drawing in bond lengths, the way a textbook draws them.
 */
const s = Math.sqrt(3) / 2;

export const MOLECULES: readonly MoleculeInput[] = [
  { id: "chem-water", title: "Water", atoms: [{ id: "o", element: "O", at: [0, 0] }, { id: "h1", element: "H", at: [-0.8, -0.6] }, { id: "h2", element: "H", at: [0.8, -0.6] }], bonds: [{ a: "o", b: "h1" }, { a: "o", b: "h2" }] },
  { id: "chem-carbon-dioxide", title: "Carbon dioxide", atoms: [{ id: "c", element: "C", at: [0, 0] }, { id: "o1", element: "O", at: [-1, 0] }, { id: "o2", element: "O", at: [1, 0] }], bonds: [{ a: "c", b: "o1", order: 2 }, { a: "c", b: "o2", order: 2 }] },
  { id: "chem-methane", title: "Methane", atoms: [{ id: "c", element: "C", at: [0, 0] }, { id: "h1", element: "H", at: [0, 1] }, { id: "h2", element: "H", at: [1, 0] }, { id: "h3", element: "H", at: [0, -1] }, { id: "h4", element: "H", at: [-1, 0] }], bonds: [{ a: "c", b: "h1" }, { a: "c", b: "h2" }, { a: "c", b: "h3" }, { a: "c", b: "h4" }] },
  { id: "chem-ammonia", title: "Ammonia", atoms: [{ id: "n", element: "N", at: [0, 0] }, { id: "h1", element: "H", at: [-1, -0.5] }, { id: "h2", element: "H", at: [1, -0.5] }, { id: "h3", element: "H", at: [0, 1] }], bonds: [{ a: "n", b: "h1" }, { a: "n", b: "h2" }, { a: "n", b: "h3" }] },
  { id: "chem-hydrogen-chloride", title: "Hydrogen chloride", atoms: [{ id: "h", element: "H", at: [0, 0] }, { id: "cl", element: "Cl", at: [1, 0] }], bonds: [{ a: "h", b: "cl" }] },
  { id: "chem-oxygen", title: "Oxygen gas", atoms: [{ id: "o1", element: "O", at: [0, 0] }, { id: "o2", element: "O", at: [1, 0] }], bonds: [{ a: "o1", b: "o2", order: 2 }] },
  { id: "chem-nitrogen", title: "Nitrogen gas", atoms: [{ id: "n1", element: "N", at: [0, 0] }, { id: "n2", element: "N", at: [1, 0] }], bonds: [{ a: "n1", b: "n2", order: 3 }] },
  {
    id: "chem-ethene",
    title: "Ethene",
    atoms: [{ id: "c1", element: "C", at: [-0.5, 0] }, { id: "c2", element: "C", at: [0.5, 0] }, { id: "h1", element: "H", at: [-1, s] }, { id: "h2", element: "H", at: [-1, -s] }, { id: "h3", element: "H", at: [1, s] }, { id: "h4", element: "H", at: [1, -s] }],
    bonds: [{ a: "c1", b: "c2", order: 2 }, { a: "c1", b: "h1" }, { a: "c1", b: "h2" }, { a: "c2", b: "h3" }, { a: "c2", b: "h4" }],
  },
  { id: "chem-ethyne", title: "Ethyne", atoms: [{ id: "h1", element: "H", at: [-1.5, 0] }, { id: "c1", element: "C", at: [-0.5, 0] }, { id: "c2", element: "C", at: [0.5, 0] }, { id: "h2", element: "H", at: [1.5, 0] }], bonds: [{ a: "h1", b: "c1" }, { a: "c1", b: "c2", order: 3 }, { a: "c2", b: "h2" }] },
  {
    id: "chem-ethanol",
    title: "Ethanol",
    atoms: [
      { id: "c1", element: "C", at: [-1, 0] }, { id: "c2", element: "C", at: [0, 0] }, { id: "o", element: "O", at: [1, 0] }, { id: "ho", element: "H", at: [1.8, 0] },
      { id: "h1", element: "H", at: [-1, 1] }, { id: "h2", element: "H", at: [-1, -1] }, { id: "h3", element: "H", at: [-2, 0] }, { id: "h4", element: "H", at: [0, 1] }, { id: "h5", element: "H", at: [0, -1] },
    ],
    bonds: [{ a: "c1", b: "c2" }, { a: "c2", b: "o" }, { a: "o", b: "ho" }, { a: "c1", b: "h1" }, { a: "c1", b: "h2" }, { a: "c1", b: "h3" }, { a: "c2", b: "h4" }, { a: "c2", b: "h5" }],
  },
  {
    id: "chem-methanol",
    title: "Methanol",
    atoms: [{ id: "c", element: "C", at: [0, 0] }, { id: "o", element: "O", at: [1, 0] }, { id: "ho", element: "H", at: [1.8, 0] }, { id: "h1", element: "H", at: [0, 1] }, { id: "h2", element: "H", at: [0, -1] }, { id: "h3", element: "H", at: [-1, 0] }],
    bonds: [{ a: "c", b: "o" }, { a: "o", b: "ho" }, { a: "c", b: "h1" }, { a: "c", b: "h2" }, { a: "c", b: "h3" }],
  },
  { id: "chem-hydrogen-sulfide", title: "Hydrogen sulfide", atoms: [{ id: "s", element: "S", at: [0, 0] }, { id: "h1", element: "H", at: [-0.8, -0.6] }, { id: "h2", element: "H", at: [0.8, -0.6] }], bonds: [{ a: "s", b: "h1" }, { a: "s", b: "h2" }] },
];

export function moleculeDoc(id: string): TactileDoc | null {
  const m = MOLECULES.find((x) => x.id === id);
  return m ? docFromMolecule(m) : null;
}

/** What a student builds: atoms and bonds. Problems in plain words, or the diagram. */
export function buildMolecule(input: MoleculeInput): { ok: true; doc: TactileDoc; formula: string; molarMass: number } | { ok: false; problems: string[] } {
  const problems = moleculeProblems(input);
  if (problems.length) return { ok: false, problems };
  return { ok: true, doc: docFromMolecule(input), ...moleculeFacts(input) };
}

export { moleculeFacts };
