"use client";

import Link from "next/link";
import { useState } from "react";
import { buildMolecule, MOLECULES, moleculeFacts } from "@/core/v2/chemistry/molecules";
import { parseMolecule } from "@/core/v2/chemistry/parse";
import { reliefV2 } from "@/core/v2/exporters/relief";
import { ExportPanel } from "../exports/ExportPanel";
import s from "../lab/v2.module.css";
import type { TactileDoc } from "@unseen/tactile-schema";

/** The chemistry lab (Unseen 2.0, 3.1): school molecules to walk by ear, and a builder that checks bonds. */
export function ChemistryLab() {
  const [title, setTitle] = useState("");
  const [atoms, setAtoms] = useState("C H H H H");
  const [bonds, setBonds] = useState("1-2 1-3 1-4 1-5");
  const [result, setResult] = useState<{ text: string; doc: TactileDoc | null } | null>(null);
  const [said, setSaid] = useState("");

  const build = () => {
    const parsed = parseMolecule(title, atoms, bonds);
    if (!parsed.ok) return setResult({ text: parsed.problem, doc: null });
    const built = buildMolecule(parsed.input);
    if (!built.ok) return setResult({ text: built.problems.join(" "), doc: null });
    const r = reliefV2(built.doc);
    setResult({ text: `${built.doc.meta.title}: formula ${built.formula}, molar mass ${built.molarMass} grams per mole. ${r.badge}`, doc: built.doc });
  };

  return (
    <main id="main" className={s.page}>
      <h1>Chemistry lab</h1>
      <p>Walk a molecule atom by atom. Each element has its own sound, then its name and its bonds are read. Open one in the Unseen 2.0 Lab and press T for walk mode.</p>
      <section aria-labelledby="chem-library" className={s.panel}>
        <h2 id="chem-library">Molecules</h2>
        <ul>
          {MOLECULES.map((m) => {
            const f = moleculeFacts(m);
            return (
              <li key={m.id}>
                <Link href={`/v2/lab?molecule=${m.id}`}>{m.title}</Link>: {f.formula}, {f.molarMass} g/mol
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="chem-build" className={s.panel}>
        <h2 id="chem-build">Build a molecule</h2>
        <p>Type the atoms in order, then the bonds by atom number.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            build();
          }}
        >
          <div className={s.row}>
            <label htmlFor="chem-title">Name</label>
            <input id="chem-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className={s.row}>
            <label htmlFor="chem-atoms">Atoms</label>
            <input id="chem-atoms" type="text" aria-describedby="chem-atoms-help" value={atoms} onChange={(e) => setAtoms(e.target.value)} />
            <span id="chem-atoms-help" className={s.hint}>Element symbols with spaces, for example O H H for water.</span>
          </div>
          <div className={s.row}>
            <label htmlFor="chem-bonds">Bonds</label>
            <input id="chem-bonds" type="text" aria-describedby="chem-bonds-help" value={bonds} onChange={(e) => setBonds(e.target.value)} />
            <span id="chem-bonds-help" className={s.hint}>Atom numbers: 1-2 single, 1=2 double, 1#2 triple, for example 1-2 1-3.</span>
          </div>
          <button type="submit">Check and build</button>
        </form>
        {result && (
          <p role="status" className={s.badge}>
            {result.text}
          </p>
        )}
        {result?.doc && <ExportPanel doc={result.doc} params={{}} say={setSaid} />}
        <p aria-live="polite" className={s.sr}>{said}</p>
      </section>
    </main>
  );
}
