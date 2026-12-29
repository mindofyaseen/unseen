"use client";

import { useEffect, useMemo, useState } from "react";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { parabola } from "@unseen/tactile-schema/fixtures";
import { DiagramLab } from "@/components/lab/DiagramLab";
import s from "../lab/v2.module.css";
import { isVertex, parsePoint } from "./tasks";

export interface TaskProps {
  say: (text: string) => void;
  onWrong: () => void;
  onSolve: () => void;
}

export const CURVE_INTRO =
  "Find the lowest point of a curve by ear. Press Tab to reach Start exploring, then press Enter. " +
  "Arrow keys move along the curve: a lower pitch means a lower point. Press L to jump between key points. " +
  "When you know the lowest point, type its x and y in the answer box and press Enter.";

/** Task 1: the parabola in the Lab. The visitor types the coordinates of its lowest point. */
export function CurveTask({ say, onWrong, onSolve }: TaskProps) {
  const doc = useMemo(() => assertTactileDoc(parabola), []);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => say(CURVE_INTRO), [say]);

  const check = () => {
    if (isVertex(answer)) return onSolve();
    onWrong();
    const msg = parsePoint(answer)
      ? "Not yet. That is not the lowest point. Listen to the curve again."
      : "Type two numbers, x and then y, for example 3, 0.";
    setNote(msg);
    say(msg);
  };

  return (
    <section aria-labelledby="lo-focus">
      <h2 id="lo-focus" tabIndex={-1}>
        Find the lowest point of the curve
      </h2>
      <p>{CURVE_INTRO}</p>
      <DiagramLab doc={doc} source={null} embed={null} tools={["guide"]} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <div className={s.row}>
          <label htmlFor="lo-answer">Lowest point, x and then y</label>
          <input id="lo-answer" type="text" autoComplete="off" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <button type="submit">Check answer</button>
        </div>
      </form>
      {note && <p>{note}</p>}
    </section>
  );
}
