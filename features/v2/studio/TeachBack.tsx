"use client";

import { useState } from "react";
import { RUBRIC } from "@/core/v2/cloud/coach";
import s from "../lab/v2.module.css";
import { coach } from "./api";
import { teachable, wordsVerdict, type Studio } from "./useStudio";

/** Explain a part of the plan in your own words and hear which points you covered. */
export function TeachBack({ st }: { st: Studio }) {
  const ideas = teachable(st.graph);
  const [pick, setPick] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = ideas.find((x) => x.rubric === pick) ?? ideas[0];

  const check = async () => {
    if (busy) return;
    if (!chosen) return st.say("Your plan has no part to explain yet. Choose a mission first.");
    const w = words.trim();
    if (!w) return st.say("Write your explanation first.");
    setBusy(true);
    const r = await coach({ mode: "teachback", concept: chosen.concept, words: w });
    setBusy(false);
    st.sayLong(r.ok ? r.data.said : `${r.words} ${wordsVerdict(chosen.rubric, w)}`);
  };

  return (
    <section className={s.panel} aria-labelledby="studio-teach">
      <h2 id="studio-teach">Teach it back</h2>
      <div className={s.row}>
        <label htmlFor="studio-concept">Idea to explain</label>
        <select id="studio-concept" value={chosen?.rubric ?? ""} onChange={(e) => setPick(e.target.value)}>
          {ideas.map((x) => (
            <option key={x.rubric} value={x.rubric}>
              {RUBRIC[x.rubric].label}
            </option>
          ))}
        </select>
      </div>
      <div className={s.row}>
        <label htmlFor="studio-explain">Explain it in your own words</label>
        <input id="studio-explain" type="text" maxLength={600} value={words} onChange={(e) => setWords(e.target.value)} />
        <button type="button" onClick={check} aria-disabled={busy}>
          Check my explanation
        </button>
      </div>
    </section>
  );
}
