"use client";

import { useEffect, useState } from "react";
import { emptyGraph, type Role } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import type { TaskProps } from "./CurveTask";
import { BUILD, PARTS, tryMove, type CloudMove } from "./tasks";

export const CLOUD_INTRO =
  "Build a tiny website in the cloud by ear. Each step is spoken. Press Tab to move between the part list, " +
  "Add part, the two link lists and Link. Hear the step again repeats what to do.";

/** Task 2: Level 1, a static website, built with only spoken steps and the keyboard. */
export function CloudTask({ say, onWrong, onSolve }: TaskProps) {
  const [graph, setGraph] = useState(emptyGraph);
  const [step, setStep] = useState(0);
  const [part, setPart] = useState<Role>("visitor");
  const [from, setFrom] = useState<Role>("visitor");
  const [to, setTo] = useState<Role>("storage");
  const [note, setNote] = useState("");

  useEffect(() => say(`${CLOUD_INTRO} First step. ${BUILD.steps[0]!.say}`), [say]);

  const move = (m: CloudMove) => {
    const out = tryMove(graph, step, m);
    const words = `${out.result.feedback} ${out.result.say}`.trim();
    setGraph(out.graph);
    setStep(out.step);
    setNote(words);
    if (!out.result.pass) onWrong();
    if (out.result.done) return onSolve();
    say(words);
  };

  const name = (id: string) => PARTS.find((p) => p.node.id === id)?.name ?? id;
  const options = PARTS.map((p) => (
    <option key={p.role} value={p.role}>
      {p.name}
    </option>
  ));

  return (
    <section aria-labelledby="lo-focus">
      <h2 id="lo-focus" tabIndex={-1}>
        Build a tiny website in the cloud
      </h2>
      <p>{CLOUD_INTRO}</p>
      <p>
        Step {Math.min(step + 1, BUILD.steps.length)} of {BUILD.steps.length}. {BUILD.steps[step]?.say}
      </p>
      <div className={s.row}>
        <label htmlFor="lo-part">Part</label>
        <select id="lo-part" value={part} onChange={(e) => setPart(e.target.value as Role)}>
          {options}
        </select>
        <button type="button" onClick={() => move({ add: part })}>
          Add part
        </button>
      </div>
      <div className={s.row}>
        <label htmlFor="lo-from">Link from</label>
        <select id="lo-from" value={from} onChange={(e) => setFrom(e.target.value as Role)}>
          {options}
        </select>
        <label htmlFor="lo-to">to</label>
        <select id="lo-to" value={to} onChange={(e) => setTo(e.target.value as Role)}>
          {options}
        </select>
        <button type="button" onClick={() => move({ link: [from, to] })}>
          Link
        </button>
      </div>
      <div className={s.row}>
        <button type="button" onClick={() => say(BUILD.steps[step]?.say ?? "")}>
          Hear the step again
        </button>
      </div>
      {note && <p>{note}</p>}
      <h3>Your plan</h3>
      {graph.nodes.length ? (
        <ul aria-label="Your plan">
          {graph.nodes.map((n) => (
            <li key={n.id}>{name(n.id)}</li>
          ))}
          {graph.edges.map((e) => (
            <li key={`${e.from}-${e.to}`}>
              {name(e.from)} sends to {name(e.to)}
            </li>
          ))}
        </ul>
      ) : (
        <p>The plan is empty.</p>
      )}
    </section>
  );
}
