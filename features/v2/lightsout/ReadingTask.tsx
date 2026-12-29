"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import s from "../lab/v2.module.css";
import type { TaskProps } from "./CurveTask";
import { CHOICES, CORRECT, QUESTION, READING } from "./tasks";

export const READING_INTRO =
  "Answer a question from a page read aloud. The page is read one sentence at a time. " +
  "Space repeats the sentence, Down arrow reads the next one and Up arrow the one before. " +
  "Then press Tab to reach the choices, pick one with the arrow keys and press Check answer.";

/** Task 3: a short built in passage and one multiple choice question, read by sentence. */
export function ReadingTask({ say, onWrong, onSolve }: TaskProps) {
  const [at, setAt] = useState(0);
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => say(`${READING_INTRO} ${READING[0]}`), [say]);

  const read = (n: number) => {
    const k = Math.max(0, Math.min(READING.length - 1, n));
    setAt(k);
    say(k === n ? READING[k]! : `${n < 0 ? "This is the first sentence." : "This is the last sentence."} ${READING[k]}`);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === " ") read(at);
    else if (e.key === "ArrowDown") read(at + 1);
    else if (e.key === "ArrowUp") read(at - 1);
    else return;
    e.preventDefault();
  };

  const check = () => {
    if (choice === CORRECT) return onSolve();
    onWrong();
    const msg = choice ? "Not that one. Listen to the passage again, then try once more." : "Choose one answer first.";
    setNote(msg);
    say(msg);
  };

  return (
    <section aria-labelledby="lo-reading-title">
      <h2 id="lo-reading-title">Answer a question from a page read aloud</h2>
      <p>{READING_INTRO}</p>
      <div
        id="lo-focus"
        tabIndex={0}
        role="group"
        aria-label="Page read aloud. Space repeats, Down arrow next sentence, Up arrow previous sentence."
        className={s.field}
        onKeyDown={onKey}
      >
        <p>
          Sentence {at + 1} of {READING.length}: {READING[at]}
        </p>
      </div>
      <div className={s.row}>
        <button type="button" onClick={() => read(at - 1)}>Previous sentence</button>
        <button type="button" onClick={() => read(at)}>Repeat sentence</button>
        <button type="button" onClick={() => read(at + 1)}>Next sentence</button>
      </div>
      <fieldset>
        <legend>{QUESTION}</legend>
        {CHOICES.map((c) => (
          <div key={c.key} className={s.row}>
            <input
              id={`lo-choice-${c.key}`}
              type="radio"
              name="lo-choice"
              value={c.key}
              checked={choice === c.key}
              onChange={() => setChoice(c.key)}
            />
            <label htmlFor={`lo-choice-${c.key}`}>
              {c.key}. {c.text}
            </label>
          </div>
        ))}
      </fieldset>
      <div className={s.row}>
        <button type="button" onClick={check}>Check answer</button>
      </div>
      {note && <p>{note}</p>}
    </section>
  );
}
