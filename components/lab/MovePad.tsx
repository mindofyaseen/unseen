"use client";

import type { Command, ExplorerMode } from "@unseen/engine";
import { Icon } from "@/components/ui/Icon";
import { padFor } from "@/scenes/lab/plot";
import s from "./lab.module.css";

interface Props {
  run: (cmd: Command) => boolean;
  active: boolean;
  mode: ExplorerMode;
  /** How many curves the diagram has: Next curve shows only when there is more than one. */
  curves: number;
  /** Explore offers the key points; Find by sound does not (they would give the answer away). */
  keyPoints: boolean;
  /** Called on every press, so a challenge run can say it was made by touch or pointer. */
  onPress?: () => void;
}

const SPAN = { 2: "", 3: "padHalf", 6: "padWide" } as const;

/**
 * The movement pad: a small controller under the graph with the same actions as the keys (Motion
 * Guide, "Sliders and touch"), laid out for the explorer's mode by `padFor`: every button either moves
 * the point or says exactly what it does.
 */
export function MovePad({
  run,
  active,
  mode,
  curves,
  keyPoints,
  onPress,
}: Props) {
  return (
    <div className={s.pad6} role="group" aria-label="Move">
      {padFor(mode, { curves, keyPoints }).map((b) => (
        <button
          key={b.label}
          type="button"
          className={`${s.padBtn} ${SPAN[b.span] ? s[SPAN[b.span]] : ""} ${b.icon === "where" ? s.whereBtn : ""} ${b.icon.endsWith("point") ? s.pointBtn : ""}`}
          disabled={!active}
          onClick={() => {
            onPress?.();
            run(b.command);
          }}
        >
          <Icon name={b.icon} />
          {b.label}
        </button>
      ))}
    </div>
  );
}
