"use client";

import { useEffect, useState } from "react";
import { brailleGraph } from "@unseen/braille";
import type { Explorer } from "@unseen/engine";

const KEY = "unseen.brailleCells";
const SIZES = [14, 20, 32, 40, 80] as const;

/**
 * The traced curve as one line of 8-dot Braille, for refreshable Braille displays (ADR-040).
 * It is not a live region, so speech users never hear it: a Braille reader moves the screen
 * reader to it (it follows the heading "Braille line") and reads the shape with their fingers.
 * The filled column is the cursor. It redraws whenever the cursor or a parameter changes.
 */
export default function BrailleLine({ explorer, cursor, params }: { explorer: () => Explorer | null; cursor: unknown; params: unknown }) {
  const [cells, setCells] = useState<number>(40);
  const [line, setLine] = useState("");

  useEffect(() => {
    const saved = Number(localStorage.getItem(KEY));
    if ((SIZES as readonly number[]).includes(saved)) setCells(saved);
  }, []);

  useEffect(() => {
    const s = explorer()?.sampleCurve(cells * 2);
    setLine(s ? brailleGraph(s.ys, { cells, yMin: s.yMin, yMax: s.yMax, cursor: s.cursor }) : "");
  }, [explorer, cursor, params, cells]);

  if (!line) return null;
  return (
    <section aria-labelledby="braille-line-h">
      <h3 id="braille-line-h">Braille line</h3>
      <p className="pv-caption">
        For a refreshable Braille display: the whole curve on one line of 8-dot cells, low dots for low values and a full column where the cursor is. Move to the line
        below with your screen reader to feel it.
      </p>
      <p style={{ fontSize: "1.5rem", letterSpacing: 0, overflowWrap: "anywhere" }}>{line}</p>
      <label>
        Cells on my display{" "}
        <select
          value={cells}
          onChange={(e) => {
            const n = Number(e.target.value);
            setCells(n);
            try {
              localStorage.setItem(KEY, String(n));
            } catch {
              // Private mode: the size lasts for this page only.
            }
          }}
        >
          {SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
