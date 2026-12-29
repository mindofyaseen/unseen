"use client";

import { useEffect, useRef, useState } from "react";
import { STORIES } from "@/core/v2/cloud";
import s from "../v2/lab/v2.module.css";

/** Speaks one line in the browser voice and calls done when it ends. Without speech, waits about as long as reading it. */
function speak(text: string, done: () => void): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    const t = window.setTimeout(done, Math.min(6000, 400 + text.length * 45));
    return () => window.clearTimeout(t);
  }
  const u = new SpeechSynthesisUtterance(text);
  let live = true;
  u.onend = () => live && done();
  synth.cancel();
  synth.speak(u);
  return () => {
    live = false;
    synth.cancel();
  };
}

/** Step 4: the first Level 0 cloud story, line by line, with Play and Pause. */
export function CloudStory({ say }: { say: (text: string) => void }) {
  const story = STORIES[0]!;
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const halt = () => {
    stop.current?.();
    stop.current = null;
  };
  useEffect(() => halt, []);

  const play = (i: number) => {
    const line = story.lines[i];
    if (!line) {
      setPlaying(false);
      say("The story is over. Press Next to go on.");
      return;
    }
    setAt(i);
    stop.current = speak(line.text, () => play(i + 1));
  };

  const toggle = () => {
    if (playing) {
      halt();
      setPlaying(false);
      say("Paused.");
    } else {
      setPlaying(true);
      play(at >= story.lines.length - 1 ? 0 : at);
    }
  };

  const line = story.lines[at];
  return (
    <>
      <p>
        A short story from the Cloud playground: {story.title}. It is {story.lines.length} lines long and spoken by the browser voice.
      </p>
      <div className={s.row}>
        <button type="button" onClick={toggle}>{playing ? "Pause" : "Play story"}</button>
      </div>
      {line && (
        <p>
          Line {at + 1} of {story.lines.length}, {line.speaker}: {line.text}
        </p>
      )}
    </>
  );
}
