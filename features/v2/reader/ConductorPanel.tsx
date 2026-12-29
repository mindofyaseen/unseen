"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { createConductor, type Conductor, type ConductorInput, type ConductorOutput, type DiagramHandoff, type ResumeState } from "@/core/v2/reader";
import s from "../lab/v2.module.css";
import { V2Sound } from "../audio/player";
import type { Earcon } from "@/core/v2/walk/earcons";

/** What the page's keys can ask of the Conductor. */
export interface ConductorControls {
  next: () => void;
  repeat: () => void;
  skip: () => void;
  back: () => void;
}

interface Props {
  handoff: DiagramHandoff;
  say: (text: string) => void;
  onResume: (state: ResumeState) => void;
  controls: Ref<ConductorControls | null>;
}

const spoken = (o: ConductorOutput) => o.breaths.map((b) => b.join(" ")).join(" ");

const STEP_WORDS: Record<ConductorOutput["step"], string> = {
  overview: "Overview",
  "layer-1": "Layer 1",
  "layer-2": "Layer 2",
  "layer-3": "Layer 3",
  predict: "Your guess",
  reveal: "The answer",
  resume: "Back to reading",
};

/**
 * One short, soft cue per Conductor step, on the C major pentatonic notes, sine and triangle only, so
 * a student hears where the tour is before the words come. The words alone still carry every step.
 */
export const STEP_CUES: Record<ConductorOutput["step"], Earcon> = {
  overview: { notes: [392, 523.25], wave: "sine", noteMs: 90, kind: "overview" },
  "layer-1": { notes: [440], wave: "sine", noteMs: 90, kind: "layer 1" },
  "layer-2": { notes: [523.25], wave: "sine", noteMs: 90, kind: "layer 2" },
  "layer-3": { notes: [587.33], wave: "sine", noteMs: 90, kind: "layer 3" },
  predict: { notes: [523.25, 587.33], wave: "triangle", noteMs: 110, kind: "your guess" },
  reveal: { notes: [523.25, 659.25, 783.99], wave: "triangle", noteMs: 90, kind: "the answer" },
  resume: { notes: [523.25, 392], wave: "sine", noteMs: 90, kind: "back to reading" },
};

/**
 * The AI Conductor at a diagram met while reading: the orienting line, the layers one step at a
 * time, a guess about the key point (Enter submits) and then the signal to go back to the exact
 * place in the reading. The Lab beside it lets the student explore the same diagram freely.
 */
export function ConductorPanel({ handoff, say, onResume, controls }: Props) {
  const [start] = useState(() => {
    try {
      const conductor = createConductor(handoff.doc, handoff.resumeState);
      return { conductor: conductor as Conductor | null, first: conductor.next() };
    } catch {
      return { conductor: null, first: null };
    }
  });
  const [out, setOut] = useState<ConductorOutput | null>(start.first);
  const [guess, setGuess] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    heading.current?.focus();
    if (start.first) say(spoken(start.first));
    // A doc that passed the interceptor but not the Conductor: say so and read on.
    else onResume(handoff.resumeState);
    // Once, when the diagram opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sound = useRef<V2Sound | null>(null);
  useEffect(() => () => void sound.current?.close(), []);
  const cue = (o: ConductorOutput) => {
    try {
      void (sound.current ??= new V2Sound()).earcon(STEP_CUES[o.step]).catch(() => undefined);
    } catch {
      // No audio on this device: the words carry the step.
    }
  };

  const send = (input?: ConductorInput) => {
    const c = start.conductor;
    if (!c) return onResume(handoff.resumeState);
    const o = c.next(input);
    setOut(o);
    cue(o);
    if (o.resume) return onResume(o.resume.resumeState);
    say(spoken(o));
  };

  useImperativeHandle(controls, () => ({ next: () => send(), repeat: () => send("repeat"), skip: () => send("skip"), back: () => send("back") }));

  const title = handoff.doc.meta.title;
  return (
    <section aria-labelledby="reader-diagram" className={s.panel}>
      <h2 id="reader-diagram" ref={heading} tabIndex={-1}>
        Diagram: {title}
      </h2>
      {out && (
        <div>
          <p className={s.badge}>{STEP_WORDS[out.step]}</p>
          {out.breaths.map((b, i) => (
            <p key={i}>{b.join(" ")}</p>
          ))}
        </div>
      )}
      {out?.awaiting === "prediction" && (
        <form
          className={s.row}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(guess.trim());
            send({ kind: "predict", value: guess.trim() !== "" && Number.isFinite(n) ? n : guess.trim() });
            setGuess("");
          }}
        >
          <label htmlFor="reader-guess">Your guess, the x value</label>
          <input id="reader-guess" type="text" inputMode="decimal" autoComplete="off" value={guess} onChange={(e) => setGuess(e.target.value)} />
          <button type="submit">Submit guess</button>
        </form>
      )}
      <ul className={s.buttons} aria-label="Conductor">
        <li>
          <button type="button" onClick={() => send()} aria-keyshortcuts="N">
            Next step
          </button>
        </li>
        <li>
          <button type="button" onClick={() => send("repeat")} aria-keyshortcuts="S">
            Repeat
          </button>
        </li>
        <li>
          <button type="button" onClick={() => send("skip")} aria-keyshortcuts="K">
            Skip
          </button>
        </li>
        <li>
          <button type="button" onClick={() => send("back")} aria-keyshortcuts="B Escape">
            Back to reading
          </button>
        </li>
      </ul>
      <p className={s.hint}>Keys: N next step, S repeat, K skip, B or Escape back to reading. Inside the diagram the Lab&apos;s own keys work.</p>
      <DiagramLab doc={handoff.doc} source={null} embed={null} />
    </section>
  );
}
