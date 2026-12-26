"use client";

import { useRef, type PointerEvent } from "react";
import type { Command, ExplorerMode } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { touchCommand } from "@/scenes/lab/plot";

interface Options {
  space: TactileDoc["space"];
  /** Run a command; the challenge passes its guarded one. */
  run: (cmd: Command) => boolean;
  mode: ExplorerMode;
  on: boolean;
  /** Called on the first touch or pen input, so a challenge run can say it was made by touch. */
  onTouch?: () => void;
}

/**
 * A finger or a pen that moves the point: left to right is x; in free mode top to bottom is y. Spread
 * the result on the area it works in: its edges are the edges of the plot. One move per frame.
 */
export function useFinger({ space, run, mode, on, onTouch }: Options) {
  const down = useRef(false);
  const frame = useRef(0);
  const last = useRef<{ area: Element; x: number; y: number } | null>(null);

  const move = () => {
    frame.current = 0;
    if (!last.current) return;
    const { area, x, y } = last.current;
    const r = area.getBoundingClientRect();
    run(
      touchCommand(space, mode, (x - r.left) / r.width, (y - r.top) / r.height),
    );
  };
  const follow = (e: PointerEvent<HTMLElement>) => {
    last.current = { area: e.currentTarget, x: e.clientX, y: e.clientY };
    frame.current ||= requestAnimationFrame(move);
  };
  const up = () => void (down.current = false);

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!on) return;
      if (e.pointerType !== "mouse") onTouch?.();
      down.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      follow(e);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (on && (down.current || e.pointerType === "pen")) follow(e);
    },
    onPointerUp: up,
    onPointerCancel: up,
  };
}
