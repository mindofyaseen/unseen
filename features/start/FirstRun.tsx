"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import s from "../v2/lab/v2.module.css";
import { FirstGraph, Headphones, Welcome } from "./Panels";
import { CloudStory } from "./Story";
import { DONE_KEY, freshStart, progressLabel, stepAnnouncement, stepReducer, STEPS, TEACHER_LINK, WHERE_NEXT, type StartAction } from "./steps";

function WhereNext() {
  return (
    <>
      <ul aria-label="Where next">
        {WHERE_NEXT.map((l) => (
          <li key={l.href}><Link href={l.href}>{l.label}</Link></li>
        ))}
      </ul>
      <p><Link href={TEACHER_LINK.href}>{TEACHER_LINK.label}</Link></p>
    </>
  );
}

/** Whether this browser has finished the first run before, kept under unseen.start.done. */
const doneListeners = new Set<() => void>();
const readDone = () => localStorage.getItem(DONE_KEY) === "1";
const writeDone = () => {
  localStorage.setItem(DONE_KEY, "1");
  doneListeners.forEach((f) => f());
};
function subscribeDone(f: () => void) {
  doneListeners.add(f);
  window.addEventListener("storage", f);
  return () => {
    doneListeners.delete(f);
    window.removeEventListener("storage", f);
  };
}

/** S skips a step, except while typing or inside the Lab, which has its own letter keys. */
const skipKey = (e: globalThis.KeyboardEvent) => {
  const t = e.target as HTMLElement;
  return (e.key === "s" || e.key === "S") && !e.ctrlKey && !e.altKey && !e.metaKey &&
    !t.closest("input, textarea, select, [contenteditable=true], [data-start-lab]");
};

/** The guided first run: five short steps, each one can be skipped. Remembers when it is done. */
export function FirstRun() {
  const [state, setState] = useState(freshStart);
  const [said, setSaid] = useState("");
  const [restarted, setRestarted] = useState(false);
  const seenBefore = useSyncExternalStore(subscribeDone, readDone, () => false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(state);

  /** Every move goes through here: the new step is announced and a finished run is remembered. */
  const go = (action: StartAction) => {
    const next = stepReducer(state, action);
    if (next.done) writeDone();
    setState(next);
    setSaid(next.done ? "All done. Here is where you can go next." : stepAnnouncement(next.index));
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  // Focus follows the step, but not on the first render.
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    heading.current?.focus();
  }, [state]);

  const restart = () => {
    setRestarted(true);
    go({ type: "restart" });
  };
  const showDone = state.done || (seenBefore && !restarted);
  const step = STEPS[state.index]!;
  useEffect(() => {
    if (showDone) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!skipKey(e)) return;
      e.preventDefault();
      goRef.current({ type: "skip" });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showDone]);

  return (
    <main id="main" className={s.page}>
      <h1>Start here</h1>
      <p aria-live="polite" role="status" className={s.sr}>{said}</p>
      {showDone ? (
        <section aria-labelledby="start-done" className={s.panel}>
          <h2 id="start-done" ref={heading} tabIndex={-1}>You have done the first run</h2>
          <p>Go straight to one of these, or take the five steps again.</p>
          <WhereNext />
          <button type="button" onClick={restart}>Start again</button>
        </section>
      ) : (
        <section aria-labelledby="start-step" className={s.panel}>
          <p className={s.badge}>{progressLabel(state.index)}</p>
          <h2 id="start-step" ref={heading} tabIndex={-1}>{step.title}</h2>
          {step.id === "welcome" && <Welcome say={setSaid} />}
          {step.id === "headphones" && <Headphones say={setSaid} />}
          {step.id === "graph" && <FirstGraph />}
          {step.id === "story" && <CloudStory say={setSaid} />}
          {step.id === "next" && <WhereNext />}
          <div className={s.row}>
            {state.index > 0 && <button type="button" onClick={() => go({ type: "back" })}>Back</button>}
            <button type="button" onClick={() => go({ type: "next" })}>{state.index === STEPS.length - 1 ? "Finish" : "Next"}</button>
            {state.index < STEPS.length - 1 && <button type="button" onClick={() => go({ type: "skip" })}>Skip this step</button>}
          </div>
          <p>Press S to skip a step, outside the Lab.</p>
        </section>
      )}
    </main>
  );
}
