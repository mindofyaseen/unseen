"use client";

import { useState } from "react";
import { validateGraph } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import { coach } from "./api";
import type { Studio } from "./useStudio";

/** Say a change in your own words. The coach turns it into steps and the playground checks each one. */
export function TalkBuild({ st }: { st: Studio }) {
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (busy) return;
    const w = words.trim();
    if (!w) return st.say("Write a change first, for example: add a queue after the door.");
    setBusy(true);
    st.say("Working on it.");
    const r = await coach({ mode: "build", graph: st.graph, words: w });
    setBusy(false);
    if (!r.ok) return st.say(r.words);
    const g = validateGraph(r.data.graph);
    if (g.ok) st.setGraph(g.graph);
    st.sayLong(r.data.said);
    setWords("");
  };

  return (
    <section className={s.panel} aria-labelledby="studio-talk">
      <h2 id="studio-talk">Build by talking</h2>
      <div className={s.row}>
        <label htmlFor="studio-change">Say a change</label>
        <input
          id="studio-change"
          type="text"
          maxLength={300}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void run();
          }}
        />
        <button type="button" onClick={run} aria-disabled={busy}>
          Do it
        </button>
      </div>
    </section>
  );
}
