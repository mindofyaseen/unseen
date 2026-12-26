"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SpeechBridge } from "@unseen/engine";

/**
 * Reading a list of parts aloud on request (Page lesson parts, Audio book pages): Previous, Repeat
 * and Next speak one part; Play reads on from the current part until the end or Pause. Speech only
 * starts from a press, never from scrolling, and `at` always names the part being read.
 */
export function useReadAloud(parts: readonly string[]) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reader = useRef<SpeechBridge | null>(null);

  const halt = useCallback(() => {
    reader.current?.detach();
    reader.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => halt, [halt]);

  const clamp = (i: number) => Math.max(0, Math.min(parts.length - 1, i));

  /** Speak one part and stop. */
  const speak = (i: number) => {
    halt();
    const n = clamp(i);
    setAt(n);
    const me = new SpeechBridge({ mode: "voice" });
    reader.current = me;
    void me.speak(parts[n] ?? "", "assertive");
  };

  /** Read on from the current part to the end. */
  const play = async () => {
    halt();
    const me = new SpeechBridge({ mode: "voice" });
    reader.current = me;
    setPlaying(true);
    for (let i = at; i < parts.length; i++) {
      if (reader.current !== me) return;
      setAt(i);
      await me.speak(parts[i]!, "polite");
    }
    if (reader.current === me) halt();
  };

  return {
    at,
    playing,
    /** Jump to a part without speaking (a section picker, a figure link). */
    go: (i: number) => {
      halt();
      setAt(clamp(i));
    },
    previous: () => speak(at - 1),
    repeat: () => speak(at),
    next: () => speak(at + 1),
    play: () => void play(),
    pause: halt,
  };
}
