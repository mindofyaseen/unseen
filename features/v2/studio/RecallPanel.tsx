"use client";

import { useState } from "react";
import { checkRecall, recallQuestion, recallTask, type RecallTask } from "@/core/v2/cloud/coach";
import s from "../lab/v2.module.css";
import type { Studio } from "./useStudio";
import { useStudioVoice } from "./voice";

/** Walk a path through the plan from memory. Pure code checks every link, so it works offline. */
export function RecallPanel({ st }: { st: Studio }) {
  const [task, setTask] = useState<RecallTask | null>(null);
  const [seed, setSeed] = useState(0);
  const [words, setWords] = useState("");

  const give = () => {
    const t = recallTask(st.graph, seed);
    setSeed(seed + 1);
    setTask(t);
    setWords("");
    st.sayLong(t ? recallQuestion(st.graph, t) : "Your plan has no path of two links yet. Choose a mission first.");
  };

  const check = () => {
    if (!task) return st.say("Ask for a path to walk first.");
    if (!words.trim()) return st.say("Say the path first, part by part.");
    st.sayLong(checkRecall(st.graph, task, words).said);
  };
  useStudioVoice("walk_path", give);
  useStudioVoice("check_path", check);

  return (
    <section className={s.panel} aria-labelledby="studio-recall">
      <h2 id="studio-recall">Mental map</h2>
      <div className={s.row}>
        <button type="button" onClick={give}>
          Give me a path to walk
        </button>
      </div>
      <div className={s.row}>
        <label htmlFor="studio-recall-path">The path, part by part</label>
        <input
          id="studio-recall-path"
          type="text"
          maxLength={400}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              check();
            }
          }}
        />
        <button type="button" onClick={check}>
          Check my path
        </button>
      </div>
    </section>
  );
}
