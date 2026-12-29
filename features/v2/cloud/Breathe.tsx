"use client";

import { useRef, useState } from "react";
import { renderSpec } from "@unseen/engine";
import { breathe, toSoundSpecs, type Score } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import { PLAY_TRAFFIC } from "./plan";
import type { PanelProps } from "./useCloud";

/**
 * Hear your architecture breathe: the plan plays as calm sound for a few seconds. Each path is a voice,
 * its pace is the traffic, its echo is the wait, a stumble is a part that cannot keep up and a slow drip
 * is money spent while nothing happens. The legend is said first, so the sound is never a riddle.
 */
export function Breathe({ graph, say }: PanelProps) {
  const ctx = useRef<AudioContext | null>(null);
  const [score, setScore] = useState<Score | null>(null);

  const play = () => {
    let sc: Score;
    try {
      sc = breathe(graph, PLAY_TRAFFIC);
    } catch {
      return say("Your plan cannot run yet. Add a visitor and link it to a part.");
    }
    setScore(sc);
    say(sc.legend.join(" "));
    const ac = (ctx.current ??= new AudioContext());
    void ac.resume();
    const specs = toSoundSpecs(sc);
    const t0 = ac.currentTime + 1.2;
    sc.events.forEach((e, i) => renderSpec(ac, specs[i]!, { dest: ac.destination, pan: e.pan, when: t0 + e.atMs / 1000 }));
  };

  return (
    <section aria-labelledby="cloud-breathe" className={s.panel}>
      <h2 id="cloud-breathe">Hear it breathe</h2>
      <p>Your plan as calm sound for a few seconds: pace is traffic, echo is waiting, a stumble is a part that cannot keep up, a drip is money spent while idle.</p>
      <button type="button" onClick={play}>Play my plan</button>
      {score && (
        <ul aria-label="What you hear">
          {score.streams.map((st) => (
            <li key={st.id}>
              {st.label}: {Math.round(st.bpm)} beats a minute, echo after {Math.round(st.echoMs)} milliseconds{st.stumbleShare > 0 ? ", it stumbles" : ""}
            </li>
          ))}
          {score.leak && <li>A slow drip: money spent while idle.</li>}
        </ul>
      )}
    </section>
  );
}
