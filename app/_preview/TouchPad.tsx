"use client";

import { useRef } from "react";
import type { Command, Explorer } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * Touch and phone exploration (Phase 7, item 3). Temporary preview UI: the 3D frontend replaces
 * the look, but keeps the contract (finger x maps to `moveTo`, large buttons send commands).
 *
 * - Drag a finger, pen or mouse across the touch area: left to right is x, and in free mode top to
 *   bottom is y. In trace mode the sound follows the curve. Landmark cues vibrate where the phone can.
 * - TalkBack and VoiceOver take over single finger gestures, so every action also has a large
 *   button that works with a screen reader's double tap. To drag with a screen reader on, use the
 *   pass through gesture: double tap and hold, then drag.
 */

type Props = {
  doc: TactileDoc;
  /** The live explorer, read on each event so the pad never holds a stale one. */
  explorer: () => Explorer | null;
  /** Run a command; the challenge passes its guarded `command`. Defaults to the explorer's. */
  run?: (cmd: Command) => void;
  /** Called on the first touch or pen input, so a run can record `inputKind: "touch"`. */
  onTouch?: () => void;
  /** Buttons to show: exploring has key points, the challenge has Lock instead. */
  variant?: "explore" | "challenge";
  onLock?: () => void;
  /** Dark styling for the blacked out challenge screen. */
  dark?: boolean;
};

export default function TouchPad({ doc, explorer, run, onTouch, variant = "explore", onLock, dark }: Props) {
  const padRef = useRef<HTMLDivElement>(null);
  const down = useRef(false);
  const frame = useRef<number | null>(null);
  const pending = useRef<{ x: number; y: number } | null>(null);

  const send = (cmd: Command) => {
    if (run) run(cmd);
    else explorer()?.command(cmd);
  };

  const flush = () => {
    frame.current = null;
    const p = pending.current;
    const e = explorer();
    const pad = padRef.current;
    if (!p || !e || !pad) return;
    const rect = pad.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (p.x - rect.left) / rect.width));
    const fy = Math.min(1, Math.max(0, (p.y - rect.top) / rect.height));
    const { x, y } = doc.space;
    const cmd: Command = { type: "moveTo", x: x.min + fx * (x.max - x.min) };
    if (e.currentMode === "free") cmd.y = y.max - fy * (y.max - y.min);
    send(cmd);
  };

  const queue = (ev: React.PointerEvent) => {
    pending.current = { x: ev.clientX, y: ev.clientY };
    frame.current ??= requestAnimationFrame(flush);
  };

  const onDown = (ev: React.PointerEvent) => {
    if (ev.pointerType === "touch" || ev.pointerType === "pen") onTouch?.();
    down.current = true;
    padRef.current?.setPointerCapture(ev.pointerId);
    queue(ev);
  };

  const big = dark ? "pv-touch-btn pv-touch-btn-dark" : "pv-touch-btn";

  return (
    <div className={dark ? "pv-touch pv-touch-dark" : "pv-touch"}>
      <div
        ref={padRef}
        className="pv-touch-pad"
        role="application"
        aria-roledescription="touch area"
        aria-label="Touch area. Drag a finger across to hear the diagram: left to right is x, pitch is height. With TalkBack or VoiceOver, double tap and hold, then drag."
        onPointerDown={onDown}
        onPointerMove={(ev) => {
          if (down.current || ev.pointerType === "pen") queue(ev);
        }}
        onPointerUp={() => (down.current = false)}
        onPointerCancel={() => (down.current = false)}
      >
        <span aria-hidden="true">Drag here to explore by sound</span>
      </div>
      <div className="pv-touch-row" role="group" aria-label="Touch controls">
        <button type="button" className={big} onClick={() => { onTouch?.(); send({ type: "move", dx: -1 }); }}>
          Left
        </button>
        <button type="button" className={big} onClick={() => { onTouch?.(); send({ type: "move", dx: 1 }); }}>
          Right
        </button>
        {variant === "explore" ? (
          <>
            <button type="button" className={big} onClick={() => send({ type: "prevLandmark" })}>
              Previous key point
            </button>
            <button type="button" className={big} onClick={() => send({ type: "nextLandmark" })}>
              Next key point
            </button>
          </>
        ) : (
          <button type="button" className={`${big} pv-touch-lock`} onClick={() => { onTouch?.(); onLock?.(); }}>
            Lock my guess
          </button>
        )}
        {doc.elements.filter((e) => e.type === "function").length > 1 && (
          <button type="button" className={big} onClick={() => send({ type: "nextElement" })}>
            Next curve
          </button>
        )}
        <button type="button" className={big} onClick={() => send({ type: "whereAmI" })}>
          Where am I
        </button>
      </div>
    </div>
  );
}
