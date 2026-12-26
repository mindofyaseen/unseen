"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  type AnimationEvent,
  type RefObject,
} from "react";

export type SheetPhase = "closed" | "open" | "closing";

/**
 * A sheet that opens in 180 ms from an 8 px offset and closes with the same move in reverse in 140 ms
 * (Motion Guide). Spread `sheet` on the element with the `sheet` class: it leaves the page only when
 * its own closing animation has ended, never part way through. With no motion that is at once.
 */
export function useSheet(open: boolean) {
  const [gone, setGone] = useState(!open);
  if (open && gone) setGone(false);
  const phase: SheetPhase = open ? "open" : gone ? "closed" : "closing";
  return {
    phase,
    sheet: {
      "data-phase": phase,
      hidden: phase === "closed",
      onAnimationEnd: (e: AnimationEvent) => {
        // The sheet itself has finished closing, not something inside it.
        if (e.target === e.currentTarget && e.animationName === "sheet-out")
          setGone(true);
      },
    },
  };
}

const FIRST = "a[href], button, select, input";

/**
 * A sheet as the top layer: its first control takes focus when it opens; Escape puts it away and gives
 * focus back to its button; going somewhere else with a click or the keyboard puts it away too.
 */
export function useTopLayer(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
  away: () => void,
) {
  const onAway = useEffectEvent(away);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>(FIRST)?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A dialog opened from the sheet is above it and takes this Escape for itself.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      button.current?.focus();
      onAway();
    };
    const onElsewhere = (e: Event) => {
      const at = e.target as Node;
      if (!box.current?.contains(at) && !button.current?.contains(at)) onAway();
    };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onElsewhere);
    addEventListener("focusin", onElsewhere);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("pointerdown", onElsewhere);
      removeEventListener("focusin", onElsewhere);
    };
  }, [open, box, button]);
}
