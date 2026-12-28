import type { ElementSymbol, MoleculeInput } from "@unseen/engine";

const SYMBOLS = new Set<ElementSymbol>(["H", "C", "N", "O", "F", "Cl", "S", "P"]);

/**
 * A molecule typed in words a screen reader user can write quickly (3.1):
 *   atoms "C H H H H", bonds "1-2 1-3 1-4 1-5" with "=" for a double and "#" for a triple bond.
 * Atoms are placed by the bonds: the first atom in the middle, its neighbours around it, and so on,
 * so no coordinates are ever typed.
 */
export function parseMolecule(title: string, atomsText: string, bondsText: string): { ok: true; input: MoleculeInput } | { ok: false; problem: string } {
  const atoms = atomsText.trim().split(/[\s,]+/).filter(Boolean);
  if (!atoms.length) return { ok: false, problem: "Type at least one atom, for example C H H H H." };
  if (atoms.length > 40) return { ok: false, problem: "Up to 40 atoms." };
  for (const a of atoms) if (!SYMBOLS.has(a as ElementSymbol)) return { ok: false, problem: `${a} is not an element the lab knows. Use H, C, N, O, F, Cl, S or P.` };
  const bonds: MoleculeInput["bonds"] = [];
  for (const b of bondsText.trim().split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d+)([-=#])(\d+)$/.exec(b);
    if (!m) return { ok: false, problem: `${b} is not a bond. Write two atom numbers, like 1-2, 1=2 or 1#2.` };
    const [i, j] = [Number(m[1]), Number(m[3])];
    if (i < 1 || j < 1 || i > atoms.length || j > atoms.length || i === j) return { ok: false, problem: `${b}: atoms are numbered 1 to ${atoms.length}.` };
    bonds.push({ a: `a${i}`, b: `a${j}`, order: m[2] === "=" ? 2 : m[2] === "#" ? 3 : 1 });
  }
  // Place by breadth first search from atom 1.
  const at = new Map<number, [number, number]>([[1, [0, 0]]]);
  const queue = [1];
  while (queue.length) {
    const i = queue.shift()!;
    const next = bonds.map((b) => (b.a === `a${i}` ? Number(b.b.slice(1)) : b.b === `a${i}` ? Number(b.a.slice(1)) : 0)).filter((j) => j && !at.has(j));
    const [cx, cy] = at.get(i)!;
    const start = i === 1 ? 0 : Math.atan2(cy, cx) - Math.PI / 2;
    next.forEach((j, k) => {
      const angle = i === 1 ? (2 * Math.PI * k) / Math.max(1, next.length) : start + (Math.PI * (k + 1)) / (next.length + 1);
      at.set(j, [Math.round((cx + Math.cos(angle)) * 1000) / 1000, Math.round((cy + Math.sin(angle)) * 1000) / 1000]);
      queue.push(j);
    });
  }
  atoms.forEach((_, k) => {
    if (!at.has(k + 1)) at.set(k + 1, [k * 1.2, -3]);
  });
  return {
    ok: true,
    input: { id: "chem-built", title: title.trim() || "My molecule", atoms: atoms.map((e, k) => ({ id: `a${k + 1}`, element: e as ElementSymbol, at: at.get(k + 1)! })), bonds },
  };
}
