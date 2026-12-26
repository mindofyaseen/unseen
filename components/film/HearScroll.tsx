"use client";

import { useSyncExternalStore } from "react";
import { stage } from "@/components/stage/store";
import { Icon } from "@/components/ui/Icon";

const heard = () => stage.get().soundOn;
const never = () => false;

/**
 * The first chapter's one button: the sound of the point as you scroll. The same choice as Film sound in
 * Settings, put where the words ask you to listen.
 */
export function HearScroll() {
  const on = useSyncExternalStore(stage.subscribe, heard, never);
  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => stage.set({ soundOn: !on })}
      >
        <Icon name="sound" />
        {on ? "Turn off sound" : "Turn on sound"}
      </button>
      <span className="muted" role="status">
        {on && "Sound is on. Now scroll."}
      </span>
    </>
  );
}
