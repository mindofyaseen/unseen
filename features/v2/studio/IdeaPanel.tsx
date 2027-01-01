"use client";

import { useState } from "react";
import { MISSIONS } from "@/core/v2/cloud/coach";
import s from "../lab/v2.module.css";
import { coach } from "./api";
import { missionPlan, missionWords, type Studio } from "./useStudio";

/** Choose a mission, which works with no connection, or tell the coach your own idea. */
export function IdeaPanel({ st }: { st: Studio }) {
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);

  const choose = (id: string) => {
    const m = MISSIONS.find((x) => x.id === id)!;
    const plan = missionPlan(m);
    st.open(plan);
    st.sayLong(missionWords(m, plan.missing));
  };

  const draw = async () => {
    if (busy) return;
    const words = idea.trim();
    if (!words) return st.say("Write your idea first, then choose Draw my idea.");
    setBusy(true);
    st.say("Drawing your idea.");
    const r = await coach({ mode: "idea", idea: words });
    setBusy(false);
    if (!r.ok) return st.say(r.words);
    const d = r.data;
    st.open({ missionId: d.missionId, title: d.title, graph: d.half, full: d.full, holes: d.holes, missing: d.missing });
    st.sayLong(d.said);
  };

  return (
    <section className={s.panel} aria-labelledby="studio-idea">
      <h2 id="studio-idea">Choose what to build</h2>
      {st.title ? <p>Now building: {st.title}.</p> : <p>Pick a mission. Each one leaves out a part for you to find.</p>}
      <ul className={s.buttons} aria-label="Missions">
        {MISSIONS.map((m) => (
          <li key={m.id}>
            <button type="button" aria-pressed={st.missionId === m.id} onClick={() => choose(m.id)}>
              {m.title}
            </button>
          </li>
        ))}
      </ul>
      <div className={s.row}>
        <label htmlFor="studio-own">Or tell me your own idea</label>
        <input id="studio-own" type="text" maxLength={300} value={idea} onChange={(e) => setIdea(e.target.value)} />
        <button type="button" onClick={draw} aria-disabled={busy}>
          Draw my idea
        </button>
      </div>
    </section>
  );
}
