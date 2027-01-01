"use client";

import { useState } from "react";
import { explainNode } from "@/core/v2/cloud";
import { hintFor, missionById, type HintRung } from "@/core/v2/cloud/coach";
import s from "../lab/v2.module.css";
import { partName } from "../cloud/plan";
import { coach } from "./api";
import { splitAnswer, useFastListener } from "./fastListener";
import type { Studio } from "./useStudio";

/** Ask the coach about the plan, ask why a part is there or climb the hint ladder one rung at a time. */
export function CoachPanel({ st }: { st: Studio }) {
  const [question, setQuestion] = useState("");
  const [part, setPart] = useState("");
  const [busy, setBusy] = useState(false);
  const [fast, setFast] = useFastListener();
  // In "Point first" mode: the rest of the last answer, said when the student presses Say more.
  const [more, setMore] = useState("");
  const chosen = st.graph.nodes.find((n) => n.id === part) ?? st.graph.nodes[0];

  /** Asks online. Returns the words to say when the coach could not answer, so the caller can fall back, else null. */
  const ask = async (q: string, rung?: HintRung, quiet = false): Promise<string | null> => {
    setBusy(true);
    setMore("");
    const r = await coach({ mode: "ask", graph: st.graph, question: q, history: st.history, missionId: st.missionId ?? undefined, rung, ...(fast ? { brief: true } : {}) });
    setBusy(false);
    if (!r.ok) {
      if (!quiet) st.say(r.words);
      return r.words;
    }
    st.remember([
      { role: "student", text: q },
      { role: "coach", text: r.data.answer },
    ]);
    const { first, more: rest } = splitAnswer(r.data.answer, r.data.core, fast);
    setMore(rest);
    st.say(rest ? `${first.replace(/[.!?]+$/, "")}. Press Say more for the rest.` : first);
    return null;
  };

  const onAsk = async () => {
    if (busy) return;
    const q = question.trim();
    if (!q) return st.say("Write a question first.");
    if ((await ask(q)) === null) setQuestion("");
  };

  const onWhy = async () => {
    if (busy) return;
    if (!chosen) return st.say("Your plan has no parts yet. Choose a mission or add a part first.");
    const failed = await ask(`Why is ${partName(chosen)} in my plan?`, undefined, true);
    if (failed) st.say(`${failed} ${explainNode(st.graph, chosen.id).facts.join(" ")}`);
  };

  const onHint = async () => {
    if (busy) return;
    const rung = Math.max(1, st.hint()) as HintRung;
    const m = st.missionId ? missionById(st.missionId) : undefined;
    const failed = await ask("Give me a hint.", rung, true);
    if (!failed) return;
    st.say(m ? `Hint ${rung} of 3. ${hintFor(m.hints, rung)}` : failed);
  };

  const onMore = () => {
    if (!more) return st.say("There is nothing more to say yet. Ask a question first.");
    st.say(more);
    setMore("");
  };

  return (
    <section className={s.panel} aria-labelledby="studio-coach">
      <h2 id="studio-coach">Ask your coach</h2>
      <div className={s.row}>
        <input id="studio-fast" type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} aria-describedby="studio-fast-help" />
        <label htmlFor="studio-fast">Point first</label>
        <span id="studio-fast-help">The coach says the point in a few words first. Press Say more for the rest.</span>
      </div>
      <div className={s.row}>
        <label htmlFor="studio-question">Your question</label>
        <input id="studio-question" type="text" maxLength={300} value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button type="button" onClick={onAsk} aria-disabled={busy}>
          Ask
        </button>
        {fast ? (
          <button type="button" onClick={onMore} aria-disabled={!more}>
            Say more
          </button>
        ) : null}
      </div>
      <div className={s.row}>
        <label htmlFor="studio-part">Plan part</label>
        <select id="studio-part" value={chosen?.id ?? ""} onChange={(e) => setPart(e.target.value)}>
          {st.graph.nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {partName(n)}
            </option>
          ))}
        </select>
        <button type="button" onClick={onWhy} aria-disabled={busy}>
          Why is this here?
        </button>
      </div>
      <div className={s.row}>
        <button type="button" onClick={onHint} aria-disabled={busy}>
          Give me a hint
        </button>
        <span>{st.rung > 0 ? `Hint ${st.rung} of 3 used.` : "No hints used yet."}</span>
      </div>
    </section>
  );
}
