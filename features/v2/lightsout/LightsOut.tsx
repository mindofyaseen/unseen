"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { SpeechBridge } from "@unseen/engine";
import { loadVoiceSettings, saveVoiceSettings } from "@/components/settings/voice";
import s from "../lab/v2.module.css";
import { CloudTask } from "./CloudTask";
import { CurveTask } from "./CurveTask";
import l from "./lightsout.module.css";
import { ReadingTask } from "./ReadingTask";
import { LightsEnd, LightsIntro } from "./Screens";
import { initialSession, parseBest, recordBest, secondsLeft, sessionReducer, spokenDuration, type TaskId } from "./session";

export const BEST_KEY = "unseen.lightsout.best";

// The best times live in localStorage only; this tiny store lets the page re-read them after a write.
const bestListeners = new Set<() => void>();
const subscribeBest = (fn: () => void) => (bestListeners.add(fn), () => void bestListeners.delete(fn));
const readBest = () => localStorage.getItem(BEST_KEY);

/** Lights Out: a sighted teacher, parent or judge spends two minutes in a blind student's place. */
export function LightsOut() {
  const [session, dispatch] = useReducer(sessionReducer, undefined, initialSession);
  const [voice, setVoice] = useState(true);
  const bestJson = useSyncExternalStore(subscribeBest, readBest, () => null);
  const best = useMemo(() => parseBest(bestJson), [bestJson]);
  const polite = useRef<HTMLParagraphElement>(null);
  const assertive = useRef<HTMLParagraphElement>(null);
  const bridge = useRef<SpeechBridge | null>(null);
  const restoreVoice = useRef(false);
  const endHeading = useRef<HTMLHeadingElement>(null);
  const { phase, task } = session;

  useEffect(() => {
    const b = new SpeechBridge({ mode: voice ? "voice" : "screen-reader", politeRegion: polite.current, assertiveRegion: assertive.current });
    bridge.current = b;
    return () => b.detach();
  }, [voice]);

  const say = useCallback((text: string, calm = false) => {
    if (text) bridge.current?.say({ text, priority: calm ? "polite" : "assertive" });
  }, []);

  // The session's own words: the timer warnings and the end.
  useEffect(() => say(session.say, session.ending === null), [session.sayId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The clock, only while the lights are off.
  useEffect(() => {
    if (phase !== "dark") return;
    const t = setInterval(() => dispatch({ type: "tick", at: Date.now() }), 500);
    return () => clearInterval(t);
  }, [phase]);

  // Escape stops, unless a control inside the task used it first (the Lab stops exploring).
  useEffect(() => {
    if (phase !== "dark") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      dispatch({ type: "stop", at: Date.now() });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  // Focus goes into the task in the dark, and to the results when the lights come back.
  useEffect(() => {
    if (phase === "dark") document.getElementById("lo-focus")?.focus();
    if (phase === "end") endHeading.current?.focus();
    if (phase !== "dark" && restoreVoice.current) {
      restoreVoice.current = false;
      saveVoiceSettings({ selfVoicing: false });
    }
  }, [phase, task]);

  // Give the visitor's own voice setting back if they leave in the dark.
  useEffect(() => () => void (restoreVoice.current && saveVoiceSettings({ selfVoicing: false })), []);

  // Keep a best solved time on this device only.
  useEffect(() => {
    if (phase !== "end") return;
    const old = parseBest(readBest());
    const next = recordBest(old, session);
    if (next === old) return;
    localStorage.setItem(BEST_KEY, JSON.stringify(next));
    bestListeners.forEach((fn) => fn());
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (id: TaskId) => {
    // The Lab speaks only when speak aloud is on, so it is turned on for the visit and given back after.
    if (voice && !loadVoiceSettings().selfVoicing) {
      saveVoiceSettings({ selfVoicing: true });
      restoreVoice.current = true;
    }
    dispatch({ type: "start", task: id, at: Date.now() });
  };

  const props = {
    say,
    onWrong: () => dispatch({ type: "wrong", at: Date.now() }),
    onSolve: () => dispatch({ type: "solve", at: Date.now() }),
  };

  return (
    <main id="main" className={s.page}>
      {phase === "dark" && (
        <>
          <div className={l.cover} aria-hidden="true" data-testid="lights-out-cover" />
          <button type="button" className={l.stop} onClick={() => dispatch({ type: "stop", at: Date.now() })}>
            Stop and turn the lights on
          </button>
          {task === "curve" && <CurveTask {...props} />}
          {task === "cloud" && <CloudTask {...props} />}
          {task === "reading" && <ReadingTask {...props} />}
          <div className={s.buttons}>
            <button type="button" onClick={() => say(`${spokenDuration(secondsLeft(session) * 1000)} left.`)}>
              Hear time left
            </button>
            <button type="button" onClick={() => dispatch({ type: "give-up", at: Date.now() })}>
              Give up
            </button>
          </div>
        </>
      )}
      {phase === "intro" && <LightsIntro voice={voice} setVoice={setVoice} best={best} start={start} />}
      {phase === "end" && <LightsEnd session={session} best={best} headingRef={endHeading} again={() => dispatch({ type: "again" })} retry={() => task && start(task)} />}
      <p aria-live="polite" className={s.sr} ref={polite} />
      <p aria-live="assertive" className={s.sr} ref={assertive} />
    </main>
  );
}
