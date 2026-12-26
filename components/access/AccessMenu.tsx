"use client";

import { useRef, useState } from "react";
import { useSheet, useTopLayer } from "@/components/ui/useSheet";
import { AccessPanel } from "./AccessPanel";

/** Settings in the header of a wide screen. On a smaller one the same panel is part of the Menu. */
export function AccessMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { phase, sheet } = useSheet(open);
  useTopLayer(open, box, button, () => setOpen(false));

  return (
    <div className="access-menu">
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="access-sheet"
        onClick={() => setOpen(!open)}
      >
        Settings
      </button>
      <div id="access-sheet" ref={box} className="sheet menu-sheet" {...sheet}>
        {phase !== "closed" && (
          <section className="menu-inner" aria-label="Settings">
            <AccessPanel leave={() => setOpen(false)} />
          </section>
        )}
      </div>
    </div>
  );
}
