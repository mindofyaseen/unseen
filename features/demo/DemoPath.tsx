"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSpeaker } from "@/components/learn/useSpeaker";
import s from "../v2/lab/v2.module.css";
import { BreatheStop, DrillStop } from "./CloudStops";
import { LightsOutStop, MathStop, ReaderStop, RealStop } from "./Stops";
import { demoReducer, DONE_KEY, freshDemo, progressLabel, stopAnnouncement, STOPS, type DemoAction } from "./steps";

/** Whether this browser has finished the demo before, kept under unseen.demo.done. */
const doneListeners = new Set<() => void>();
const readDone = () => localStorage.getItem(DONE_KEY) === "1";
const writeDone = () => {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {
    /* storage is blocked: the demo still works for this visit */
  }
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

/**
 * N goes to the next stop, B back and S skips, except while typing or inside an embedded tool that has
 * its own keys. The persona simulator showed a screen reader user tries N first.
 */
const KEYS: Record<string, DemoAction["type"]> = { n: "next", b: "back", s: "skip" };
const demoKey = (e: globalThis.KeyboardEvent): DemoAction["type"] | null => {
  const t = e.target as HTMLElement;
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (t.closest("input, textarea, select, [contenteditable=true], [data-demo-keys]")) return null;
  return KEYS[e.key.toLowerCase()] ?? null;
};

/** The judges' path: six short stops in about three minutes, each one can be skipped. */
export function DemoPath() {
  const speaker = useSpeaker();
  const [state, setState] = useState(freshDemo);
  const [said, setSaid] = useState("");
  const [heard, setHeard] = useState<readonly string[]>([]);
  const [restarted, setRestarted] = useState(false);
  const seenBefore = useSyncExternalStore(subscribeDone, readDone, () => false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(state);

  /** Every move goes through here: the new stop is announced and a finished demo is remembered. */
  const go = (action: DemoAction) => {
    const next = demoReducer(state, action);
    if (next.done) writeDone();
    if (action.type === "goto" || action.type === "restart") setRestarted(true);
    speaker.stop();
    setHeard([]);
    setState(next);
    setSaid(next.done ? "The demo is done. Start again or open any stop." : stopAnnouncement(next.index));
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  // Focus follows the stop, but not on the first render.
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    heading.current?.focus();
  }, [state]);

  /** Do it for me: the lines are read aloud by the device voice and shown under the stop. */
  const speak = (lines: readonly string[]) => {
    setHeard(lines);
    void speaker.read(lines);
  };

  const showDone = state.done || (seenBefore && !restarted);
  const stop = STOPS[state.index]!;
  useEffect(() => {
    if (showDone) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const type = demoKey(e);
      if (!type) return;
      e.preventDefault();
      goRef.current({ type } as DemoAction);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showDone]);
  useEffect(() => speaker.stop, [speaker.stop]);

  return (
    <main id="main" className={s.page}>
      <h1>Three minute demo</h1>
      <p>The same path as the demo video: six short stops. Sound helps, but every stop also shows its words, so it works without headphones. Keys: N for the next stop, B to go back and S to skip, or use the buttons under each stop.</p>
      <p aria-live="polite" role="status" className={s.sr}>{said}</p>
      {speaker.regions}
      {showDone ? (
        <section aria-labelledby="demo-done" className={s.panel}>
          <h2 id="demo-done" ref={heading} tabIndex={-1}>You have seen the demo</h2>
          <p>Open any stop again, or take the whole path from the start.</p>
          <ul aria-label="Stops">
            {STOPS.map((x, i) => (
              <li key={x.id}>
                <button type="button" onClick={() => go({ type: "goto", index: i })}>{`${i + 1}. ${x.title}`}</button>
              </li>
            ))}
          </ul>
          <div className={s.row}>
            <button type="button" onClick={() => go({ type: "restart" })}>Start again</button>
          </div>
        </section>
      ) : (
        <section aria-labelledby="demo-stop" className={s.panel}>
          <p className={s.badge}>{progressLabel(state.index)}</p>
          <h2 id="demo-stop" ref={heading} tabIndex={-1}>{stop.title}</h2>
          {stop.id === "lights-out" && <LightsOutStop speak={speak} />}
          {stop.id === "reader" && <ReaderStop speak={speak} />}
          {stop.id === "math" && <MathStop speak={speak} />}
          {stop.id === "breathe" && <BreatheStop speak={speak} />}
          {stop.id === "drill" && <DrillStop speak={speak} />}
          {stop.id === "real" && <RealStop />}
          {heard.length > 0 && (
            <div data-demo-heard>
              <h3>You heard</h3>
              {heard.map((line, i) => <p key={i}>{line}</p>)}
            </div>
          )}
          <div className={s.row}>
            {state.index > 0 && <button type="button" onClick={() => go({ type: "back" })}>Back</button>}
            <button type="button" onClick={() => go({ type: "next" })}>{state.index === STOPS.length - 1 ? "Finish" : "Next"}</button>
            {state.index < STOPS.length - 1 && <button type="button" onClick={() => go({ type: "skip" })}>Skip this step</button>}
          </div>
          <p>Press S to skip a step, outside text fields and the embedded tools.</p>
        </section>
      )}
    </main>
  );
}
