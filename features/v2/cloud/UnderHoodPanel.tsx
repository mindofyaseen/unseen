"use client";

import { useState } from "react";
import { EXAM, SCENARIOS, answerExam, cloudFormationSnippet, markExam, revealNames, reviewDesign, summary, type DesignReview } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import type { PanelProps } from "./useCloud";

/** Level 3, under the hood: real names and a template sketch only when asked, exam questions and a design review. */
export function UnderHoodPanel({ graph, say, progress, setProgress }: PanelProps) {
  const [yaml, setYaml] = useState<string | null>(null);
  const [scenario, setScenario] = useState<string>(SCENARIOS[0]!.id);
  const [review, setReview] = useState<DesignReview | null>(null);
  const [picked, setPicked] = useState<Record<string, number>>({});

  const names = () => {
    const r = revealNames(graph, { asked: true });
    say(r.ok ? r.say.join(" ") : r.say);
  };
  const sketch = () => {
    const r = cloudFormationSnippet(graph, { asked: true });
    if (!r.ok) return say(r.say);
    setYaml(r.yaml);
    say(`The sketch is below, ${r.yaml.split("\n").length} lines. It is for learning and will not deploy as it is.`);
  };
  const doReview = () => {
    try {
      const r = reviewDesign(graph, scenario);
      setReview(r);
      say([...r.strengths.slice(0, 1), ...r.missingSecurity.slice(0, 1), `Study next: ${r.nextTwoServices.join(" and ")}.`].join(" "));
    } catch {
      say("Your plan is not complete yet. Add a visitor and at least one part.");
    }
  };
  const check = (id: string) => {
    const choice = picked[id];
    if (choice === undefined) return say("Choose an answer first.");
    const r = answerExam(id, choice);
    if (!r) return;
    if (r.correct) setProgress(markExam(progress, id));
    say(r.say);
  };

  return (
    <section aria-labelledby="cloud-hood" className={s.panel}>
      <h2 id="cloud-hood">Under the hood</h2>
      <ul className={s.buttons}>
        <li><button type="button" onClick={names}>Tell me the real names</button></li>
        <li><button type="button" onClick={() => say(summary(graph).join(" "))}>Summary of my plan</button></li>
        <li><button type="button" onClick={sketch}>Show the CloudFormation sketch</button></li>
      </ul>
      {yaml && (
        <figure>
          <figcaption>A teaching sketch of your plan as a CloudFormation template. It will not deploy as it is.</figcaption>
          <pre tabIndex={0}>{yaml}</pre>
        </figure>
      )}
      <h3>Design review</h3>
      <label>
        Scenario{" "}
        <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
          {SCENARIOS.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
      </label>{" "}
      <button type="button" onClick={doReview}>Review my design</button>
      {review && (
        <dl>
          <dt>Strengths</dt>{review.strengths.map((t) => <dd key={t}>{t}</dd>)}
          <dt>Missing safety</dt>{review.missingSecurity.map((t) => <dd key={t}>{t}</dd>)}
          <dt>Cost traps</dt>{review.costTraps.map((t) => <dd key={t}>{t}</dd>)}
          <dt>Study next</dt><dd>{review.nextTwoServices.join(" and ")}</dd>
        </dl>
      )}
      <h3>Exam practice</h3>
      {EXAM.map((q) => (
        <fieldset key={q.id}>
          <legend>{q.scenario}{progress.examCorrect.includes(q.id) ? " (done)" : ""}</legend>
          {q.choices.map((c, i) => (
            <label key={c}>
              <input type="radio" name={`exam-${q.id}`} checked={picked[q.id] === i} onChange={() => setPicked({ ...picked, [q.id]: i })} /> {c}
            </label>
          ))}
          <button type="button" onClick={() => check(q.id)}>Check answer</button>
        </fieldset>
      ))}
    </section>
  );
}
