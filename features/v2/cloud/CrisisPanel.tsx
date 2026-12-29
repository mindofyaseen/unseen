"use client";

import { useState } from "react";
import { CRISES, briefingBreaths, evaluateFix, markCrisis, studentStart } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import type { PanelProps } from "./useCloud";

/** Level 2, real pressure: a calm crisis is briefed, the student changes the plan, then checks the fix. */
export function CrisisPanel({ graph, setGraph, say, progress, setProgress }: PanelProps) {
  const [id, setId] = useState(CRISES[0]!.id);
  const [active, setActive] = useState<string | null>(null);
  const crisis = CRISES.find((c) => c.id === id)!;

  const start = () => {
    setGraph(studentStart(crisis));
    setActive(crisis.id);
    say(briefingBreaths(crisis).map((b) => b.join(" ")).join(" ") + " Change the plan in the builder, then press Check my fix.");
  };

  const check = () => {
    const r = evaluateFix(crisis, graph);
    if (r.solved) setProgress(markCrisis(progress, crisis.id));
    say([r.why, ...r.debrief].join(" "));
  };

  return (
    <section aria-labelledby="cloud-crisis" className={s.panel}>
      <h2 id="cloud-crisis">Real pressure</h2>
      <p>Something goes wrong in a calm, made up world. Nothing real breaks and nothing costs money.</p>
      <label>
        Crisis{" "}
        <select value={id} onChange={(e) => setId(e.target.value)}>
          {CRISES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
              {progress.crisesSolved.includes(c.id) ? " (solved)" : ""}
            </option>
          ))}
        </select>
      </label>
      <ul className={s.buttons}>
        <li>
          <button type="button" onClick={start}>Start this crisis</button>
        </li>
        <li>
          <button type="button" onClick={check} disabled={active !== crisis.id}>Check my fix</button>
        </li>
      </ul>
      {active === crisis.id && (
        <ul aria-label="Briefing">
          {crisis.briefing.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <p>{progress.crisesSolved.length} of {CRISES.length} crises solved.</p>
    </section>
  );
}
