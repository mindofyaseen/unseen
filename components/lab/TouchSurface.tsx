"use client";

import { useState } from "react";
import type { Command, ExplorerMode } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import s from "./lab.module.css";
import { useFinger } from "./useFinger";

interface Props {
  doc: TactileDoc;
  /** Run a command; the challenge passes its guarded one. */
  run: (cmd: Command) => boolean;
  mode: ExplorerMode;
  /** True while the explorer runs; the pad waits for Start exploring. */
  active: boolean;
  /** Called on the first touch or pen input, so a challenge run can say it was made by touch. */
  onTouch?: () => void;
}

/**
 * The touch surface (PLAN 5b): a pad that captures a finger only after Use the touch pad, so the page
 * scrolls normally until then, with a visible way out. Left to right is x; in free mode top to bottom
 * is y. The labelled buttons beside it (the Lab's movement buttons) do the same without dragging.
 */
export function TouchSurface({ doc, run, mode, active, onTouch }: Props) {
  const [capturing, setCapturing] = useState(false);
  const on = capturing && active;
  const finger = useFinger({ space: doc.space, run, mode, on, onTouch });

  return (
    <div className={s.touch}>
      <div
        {...finger}
        className={s.pad}
        data-capturing={on || undefined}
        role="application"
        aria-roledescription="touch pad"
        aria-label={
          on
            ? "Touch pad. Drag a finger across to hear the diagram: left to right is x, pitch is height. With a screen reader, double tap and hold, then drag."
            : "Touch pad, off."
        }
      >
        <span aria-hidden="true">
          {!active
            ? "Start exploring to use the touch pad"
            : on
              ? "Drag here to hear the diagram"
              : "Touch pad off. The page scrolls here."}
        </span>
      </div>
      <button
        type="button"
        className="btn btn-secondary"
        aria-pressed={on}
        disabled={!active}
        onClick={() => setCapturing((c) => !c)}
      >
        {on ? "Stop touch pad" : "Use the touch pad"}
      </button>
    </div>
  );
}
