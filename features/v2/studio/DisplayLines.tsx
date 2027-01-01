"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ueb, wrapBraille, type DisplayAction } from "@unseen/braille";
import { planCardLines } from "@/core/v2/cloud/coach/card";
import { canUseHid, connectBrailleDisplay, type BrailleDisplay } from "@/components/lab/brailleDisplay";
import s from "../lab/v2.module.css";
import type { Studio } from "./useStudio";

/** The card as display lines: each card line in UEB, wrapped to the display, with its print words. */
export function displayLines(lines: string[], cells: number): { braille: string; print: string }[] {
  return lines.flatMap((print) => wrapBraille(ueb(print), cells).map((braille) => ({ braille, print })));
}

/**
 * The Braille card on a refreshable display, over the same WebHID path as the lab's Braille line.
 * One card line at a time; Next line, Previous line, the pan keys and the joystick move through it.
 */
export function DisplayLines({ st, title }: { st: Studio; title: string }) {
  const hidOk = useSyncExternalStore(() => () => {}, canUseHid, () => false);
  const [display, setDisplay] = useState<BrailleDisplay | null>(null);
  const [at, setAt] = useState(0);
  const ref = useRef<BrailleDisplay | null>(null);
  useEffect(() => () => void ref.current?.close(), []);
  const lines = display ? displayLines(planCardLines(st.graph, title), display.cells) : [];
  const line = lines[Math.min(at, lines.length - 1)];

  const say = st.say;
  const cells = line?.braille ?? "";
  useEffect(() => {
    if (display && cells) display.show(cells).catch(() => say("The display stopped answering. Connect it again."));
  }, [display, cells, say]);

  const move = (by: number) => {
    if (!display) return st.say("Send the card to a Braille display first.");
    const next = Math.max(0, Math.min(lines.length - 1, at + by));
    if (next === at) return st.say(by > 0 ? "This is the last line of the card." : "This is the first line of the card.");
    setAt(next);
    st.say(`Line ${next + 1} of ${lines.length}: ${lines[next]!.print}`);
  };
  const keys = useRef<(a: DisplayAction) => void>(() => {});
  useEffect(() => {
    keys.current = (a) => {
      if (a.kind === "pan") move(a.dir);
      else if (a.kind === "key" && a.key !== "select") move(a.key === "left" || a.key === "up" ? -1 : 1);
      else if (line) st.say(`Line ${Math.min(at, lines.length - 1) + 1} of ${lines.length}: ${line.print}`);
    };
  });

  const send = async () => {
    try {
      const d = await connectBrailleDisplay(
        (a) => keys.current(a),
        () => {
          ref.current = null;
          setDisplay(null);
          st.say("The display was disconnected. The card is still here to read or download.");
        },
      );
      ref.current = d;
      setAt(0);
      setDisplay(d);
      st.say(`Sent to ${d.name}, ${d.cells} cells. Line 1. Press Next line or pan right for the next line.`);
    } catch (e) {
      st.say(e instanceof Error && e.name !== "NotFoundError" ? e.message : "No display was chosen.");
    }
  };

  if (!hidOk) return null;
  return (
    <div className={s.row}>
      <button type="button" onClick={() => void send()} aria-pressed={display !== null}>
        Send to Braille display
      </button>
      <button type="button" onClick={() => move(-1)} aria-disabled={!display}>
        Previous line
      </button>
      <button type="button" onClick={() => move(1)} aria-disabled={!display}>
        Next line
      </button>
    </div>
  );
}
