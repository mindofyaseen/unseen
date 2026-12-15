"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { brailleGraph, routerToX, type DisplayAction } from "@unseen/braille";
import { canUseHid, connectBrailleDisplay, type BrailleDisplay } from "./brailleDisplay";
import type { Explorer } from "@unseen/engine";

const KEY = "unseen.brailleCells";
const SIZES = [14, 20, 32, 40, 80] as const;

function savedCells(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return (SIZES as readonly number[]).includes(saved) ? saved : 40;
  } catch {
    return 40;
  }
}

/**
 * The traced curve as one line of 8-dot Braille, for refreshable Braille displays (ADR-040).
 * It is not a live region, so speech users never hear it: a Braille reader moves the screen
 * reader to it (it follows the heading "Braille line") and reads the shape with their fingers.
 * The filled column is the cursor. It redraws whenever the cursor or a parameter changes.
 */
export default function BrailleLine({ explorer, cursor, params }: { explorer: () => Explorer | null; cursor: unknown; params: unknown }) {
  const [saved, setCells] = useState<number>(savedCells);
  const [display, setDisplay] = useState<BrailleDisplay | null>(null);
  const [status, setStatus] = useState("");
  // Known only in the browser: the server render never shows the button.
  const hidOk = useSyncExternalStore(
    () => () => {},
    canUseHid,
    () => false,
  );
  const displayRef = useRef<BrailleDisplay | null>(null);
  const cells = display?.cells ?? saved;
  useEffect(() => () => void displayRef.current?.close(), []);
  // Redrawn when the cursor or a parameter moves (both are dependencies on purpose).
  const line = useMemo(() => {
    void cursor;
    void params;
    const s = explorer()?.sampleCurve(cells * 2);
    return s ? brailleGraph(s.ys, { cells, yMin: s.yMin, yMax: s.yMax, cursor: s.cursor }) : "";
  }, [explorer, cursor, params, cells]);

  useEffect(() => {
    if (display && line) display.show(line).catch(() => setStatus("The display stopped answering. Connect it again."));
  }, [display, line]);

  function act(a: DisplayAction) {
    const ex = explorer();
    if (!ex) return;
    if (a.kind === "router") {
      const s = ex.sampleCurve(cells * 2);
      if (s) ex.command({ type: "moveTo", x: routerToX(a.cell, cells, s.xMin, s.xMax) });
    } else if (a.kind === "pan") ex.command({ type: "move", dx: a.dir, scale: "coarse" });
    else if (a.key === "left" || a.key === "right") ex.command({ type: "move", dx: a.key === "left" ? -1 : 1 });
    else if (a.key === "up") ex.command({ type: "prevElement" });
    else if (a.key === "down") ex.command({ type: "nextElement" });
    else ex.command({ type: "whereAmI" });
  }
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });

  async function connect() {
    try {
      const d = await connectBrailleDisplay((a) => actRef.current(a));
      displayRef.current = d;
      setDisplay(d);
      setStatus(`${d.name} connected with ${d.cells} cells. The curve is on the display. Press a router key over a cell to move there; pan keys move far, the joystick moves step by step and between key points.`);
    } catch (e) {
      setStatus(e instanceof Error && e.name !== "NotFoundError" ? e.message : "No display was connected.");
    }
  }
  async function disconnect() {
    await displayRef.current?.close();
    displayRef.current = null;
    setDisplay(null);
    setStatus("The display is disconnected. Your screen reader still shows the line.");
  }

  if (!line) return null;
  return (
    <section aria-labelledby="braille-line-h">
      <h3 id="braille-line-h">Braille line</h3>
      <p className="pv-caption">
        For a refreshable Braille display: the whole curve on one line of 8-dot cells, low dots for low values and a full column where the cursor is. Move to the line
        below with your screen reader to feel it.
      </p>
      <p style={{ fontSize: "1.5rem", letterSpacing: 0, overflowWrap: "anywhere" }}>{line}</p>
      {hidOk && (
        <p>
          {display ? (
            <button type="button" onClick={() => void disconnect()}>
              Disconnect {display.name}
            </button>
          ) : (
            <button type="button" onClick={() => void connect()}>
              Connect a Braille display directly
            </button>
          )}
        </p>
      )}
      <p role="status" className="pv-caption">
        {status}
      </p>
      <label>
        Cells on my display{" "}
        <select
          value={cells}
          disabled={display !== null}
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
