"use client";

import { useEffect, useRef, useState } from "react";
import { AudioRenderer } from "@unseen/engine";

/** Where a station sits in the stereo field: the first is on the left, the last on the right. */
export function stationPan(index: number, count: number): number {
  if (count <= 1) return 0;
  return Number(((index / (count - 1)) * 1.6 - 0.8).toFixed(3));
}

/**
 * Sound for the 3D world (ADR-045). Off until the reader turns it on, so a screen reader is
 * never talked over by surprise. When on, each station change plays the product's own "element"
 * earcon, placed left to right where the station stands in the world, so the walk through the
 * stations is heard as well as seen.
 */
export default function WorldSound({ active, count }: { active: number | null; count: number }) {
  const [on, setOn] = useState(false);
  const audio = useRef<AudioRenderer | null>(null);

  useEffect(() => {
    if (!on || active === null) return;
    audio.current?.play("element", stationPan(active, count));
  }, [on, active, count]);

  useEffect(() => () => void audio.current?.close(), []);

  const toggle = async () => {
    if (on) {
      setOn(false);
      return;
    }
    if (!audio.current) {
      audio.current = new AudioRenderer();
      await audio.current.start();
    }
    audio.current.play("ready", 0);
    setOn(true);
  };

  return (
    <button type="button" className="world-sound" aria-pressed={on} onClick={toggle}>
      World sound: {on ? "on" : "off"}
    </button>
  );
}
