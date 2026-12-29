"use client";

import { useState } from "react";
import { resolveProblem, type MentorSuggestion } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import { addPart, serviceName } from "./plan";
import type { PanelProps } from "./useCloud";

/** Tell me your problem: plain words in, a few parts that help out, each one ready to add. */
export function Mentor({ graph, setGraph, say }: PanelProps) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<MentorSuggestion[] | null>(null);

  const ask = () => {
    if (!text.trim()) return say("Describe your problem first.");
    const r = resolveProblem(text);
    setHits(r);
    if (!r.length) return say("I did not find a part for that. Try other words, like slow, crash or password.");
    const first = r[0]!;
    say(`${r.length} ${r.length === 1 ? "idea" : "ideas"}. First: ${serviceName(first.serviceId)}. ${first.why} ${first.offer}`);
  };

  const add = (id: string) => {
    const r = addPart(graph, { service: id });
    setGraph(r.graph);
    say(`Added ${serviceName(id)}. Link it in with Connect two parts.`);
  };

  return (
    <section aria-labelledby="cloud-mentor-h" className={s.panel}>
      <h2 id="cloud-mentor-h">Mentor</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <label htmlFor="cloud-problem">Tell me your problem</label>
        <div className={s.row}>
          <input id="cloud-problem" className={s.field} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">Ask the mentor</button>
        </div>
      </form>
      {hits && hits.length > 0 && (
        <ul aria-label="Mentor ideas">
          {hits.map((h) => (
            <li key={h.serviceId} className={s.row}>
              <span>
                {serviceName(h.serviceId)}: {h.why} {h.analogy}
              </span>
              <button type="button" aria-label={`Add ${serviceName(h.serviceId)}`} onClick={() => add(h.serviceId)}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
