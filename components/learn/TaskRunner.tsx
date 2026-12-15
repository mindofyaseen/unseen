"use client";

import { useEffect, useRef, useState } from "react";
import type { TactileDoc, Task } from "@unseen/tactile-schema";
import { HomeworkSession, KEY_BINDINGS, keyToAction, sonifyFor, soundForScore, speakPoint, type GradeResult, type HomeworkAnswer, type ToneFrame } from "@unseen/engine";
import type { HintRung } from "@unseen/curriculum/hints";
import { useVoice } from "@/app/reference/useVoice";
import { loadSoundProfile } from "@/app/_preview/soundProfile";
import { useVoiceSettings } from "@/app/_preview/voiceSettings";

/** What each kind of task asks the student to do, in one spoken line. */
export const KIND_HELP: Record<Task["kind"], string> = {
  move_landmark: "Move to the answer, then submit.",
  mark_points: "Press M at each answer to mark it. U removes the last mark.",
  set_params: "Use the sliders to set the values, then submit.",
  connect: "Press C on one junction, then C on another to connect them. U removes the last connection.",
  free: "Explore, then submit.",
};

const RUNG_LABEL: Record<HintRung, string> = { 1: "Nudge", 2: "Hint", 3: "Worked step" };

export interface SubmitOutcome {
  /** Shown and spoken after the answer is sent. */
  say: string;
  /** The graded items, when the result may be shown (practice); tests keep scores until the end. */
  grade?: GradeResult;
}

/**
 * One gradable task, worked by keyboard and sound (F40, F47). The keyboard area is the same as
 * homework: arrow keys explore, M marks, C connects, U undoes, H lists the keys, Control Enter
 * submits. Hints (practice only) climb a three rung ladder and are counted, because only an
 * attempt without hints counts toward mastery. The 3D plate beside it follows the cursor through
 * `onCursor` and `onTone`; it is decorative.
 */
export default function TaskRunner({
  doc,
  task,
  label,
  hint,
  submitLabel = "Submit",
  onSubmit,
  onCursor,
  onTone,
}: {
  doc: TactileDoc;
  task: Task;
  /** Names the task for the keyboard area, for example "Practice task 2 of 3". */
  label: string;
  /** The hint for a rung; leave out to offer no hints (tests). */
  hint?: (rung: HintRung) => string;
  submitLabel?: string;
  /** Sends the answer. Returns what to say, or null when it could not be sent (the task stays open). */
  onSubmit: (out: { answer: HomeworkAnswer; grade: GradeResult; hintsUsed: number }) => Promise<SubmitOutcome | null>;
  onCursor?: (at: [number, number] | null) => void;
  onTone?: (tone: ToneFrame | null, level: number) => void;
}) {
  const voice = useVoice();
  const { politeRef, assertiveRef } = voice;
  const [settings] = useVoiceSettings();
  const sessionRef = useRef<HomeworkSession | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState("");
  const [cursor, setCursor] = useState("");
  const [params, setParams] = useState<Record<string, number>>({});
  const [hints, setHints] = useState<{ rung: HintRung; text: string }[]>([]);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [error, setError] = useState("");
  const callbacks = useRef({ onCursor, onTone });
  useEffect(() => {
    callbacks.current = { onCursor, onTone };
  });

  const speech = () => voice.speech(settings.selfVoicing);

  useEffect(
    () => () => {
      sessionRef.current?.dispose();
      callbacks.current.onCursor?.(null);
      callbacks.current.onTone?.(null, 0);
    },
    [],
  );

  // The keyboard area replaces the start button, so focus moves to it as soon as it exists.
  useEffect(() => {
    if (active) stageRef.current?.focus();
  }, [active]);

  async function begin() {
    const audio = voice.audio();
    audio.setStyle("precise");
    await audio.start();
    const s = speech();
    const haptics = voice.haptics();
    sessionRef.current?.dispose();
    audio.detach();
    s.detach();
    haptics.detach();
    const session = new HomeworkSession(doc, task, { sonify: sonifyFor(loadSoundProfile()) });
    sessionRef.current = session;
    audio.attach(session.explorer);
    s.attach(session.explorer);
    haptics.attach(session.explorer);
    session.on("message", ({ text }) => s.say({ text, priority: "assertive" }));
    session.on("marks", ({ marks }) => {
      audio.play(marks.length ? "point" : "error");
      setProgress(`${marks.length} mark${marks.length === 1 ? "" : "s"}.`);
    });
    session.on("edges", ({ edges, selected }) => {
      audio.play(selected ? "node" : "lock");
      setProgress(`${edges.length} connection${edges.length === 1 ? "" : "s"}${selected ? ", one junction selected" : ""}.`);
    });
    session.explorer.on("params", ({ values }) => setParams({ ...values }));
    session.explorer.on("cursor", ({ at }) => {
      setCursor(`Cursor at ${speakPoint(at)}.`);
      callbacks.current.onCursor?.([at[0], at[1]]);
    });
    session.explorer.on("tone", (t) => callbacks.current.onTone?.(t, t.active ? t.gain : 0));
    setParams(session.explorer.params);
    callbacks.current.onCursor?.(session.explorer.position);
    setOutcome(null);
    setError("");
    setHints([]);
    setProgress("");
    setActive(true);
    s.say({ text: `${label}. ${task.prompt} ${KIND_HELP[task.kind]}`, priority: "assertive" });
  }

  function stop() {
    sessionRef.current?.dispose();
    sessionRef.current = null;
    setActive(false);
    callbacks.current.onCursor?.(null);
    callbacks.current.onTone?.(null, 0);
  }

  async function submit() {
    const session = sessionRef.current;
    if (!session || sending) return;
    setSending(true);
    setError("");
    const out = session.submit();
    const result = await onSubmit({ answer: out.answer, grade: out.grade, hintsUsed: hints.length }).catch(() => null);
    setSending(false);
    if (!result) {
      const msg = "Your answer was not sent. Check the connection and submit again.";
      setError(msg);
      speech().say({ text: msg, priority: "assertive" });
      return;
    }
    setOutcome(result);
    stop();
    voice.audio().play(soundForScore(result.grade?.graded ? result.grade.score : 100));
    speech().say({ text: result.say, priority: "assertive" });
  }

  function askHint() {
    if (!hint || hints.length >= 3) return;
    const rung = (hints.length + 1) as HintRung;
    const text = hint(rung);
    setHints((h) => [...h, { rung, text }]);
    speech().say({ text: `${RUNG_LABEL[rung]}. ${text}`, priority: "assertive" });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const session = sessionRef.current;
    if (!session) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void submit();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      stop();
      speech().say({ text: "Stopped. Your answer was not sent.", priority: "assertive" });
      return;
    }
    const action = keyToAction(e, session.explorer.currentMode);
    if (!action) return;
    e.preventDefault();
    switch (action.kind) {
      case "command":
        session.command(action.command);
        break;
      case "mark":
      case "lock":
        if (task.kind === "mark_points") session.mark();
        else session.explorer.command({ type: "whereAmI" });
        break;
      case "connect":
        session.connect();
        break;
      case "undo":
        session.undo();
        break;
      case "repeat":
        speech().repeat();
        break;
      case "help":
        speech().say({ text: `${KIND_HELP[task.kind]} Control Enter submits. Escape stops. ${KEY_BINDINGS.map((b) => `${b.keys}: ${b.action}`).join(". ")}`, priority: "assertive" });
        break;
    }
  }

  return (
    <div className="runner">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <p className="runner-help">{KIND_HELP[task.kind]}</p>

      {!active ? (
        <p className="runner-actions">
          <button type="button" className="btn btn-primary" onClick={() => void begin()} data-magnetic>
            {outcome ? "Try again" : "Start"}
          </button>
        </p>
      ) : (
        <>
          <div
            ref={stageRef}
            tabIndex={0}
            role="application"
            aria-roledescription="sound diagram"
            aria-label={`${label}. Arrow keys explore. ${KIND_HELP[task.kind]} H for help. Control Enter submits. Escape stops.`}
            onKeyDown={onKeyDown}
            className="runner-keys"
          >
            <p aria-hidden="true">
              Focus here and use the keyboard. {progress} {cursor}
            </p>
          </div>
          {doc.params.length > 0 && (
            <fieldset className="runner-sliders">
              <legend>Sliders</legend>
              {doc.params.map((p) => (
                <p key={p.id}>
                  <label>
                    {p.label}: {params[p.id] ?? p.value}{" "}
                    <input
                      type="range"
                      min={p.min}
                      max={p.max}
                      step={p.step}
                      value={params[p.id] ?? p.value}
                      onChange={(e) => sessionRef.current?.command({ type: "setParam", id: p.id, value: Number(e.target.value) })}
                    />
                  </label>
                </p>
              ))}
            </fieldset>
          )}
          <p className="runner-actions">
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={sending}>
              {sending ? "Sending" : submitLabel}
            </button>
            {hint && hints.length < 3 && (
              <button type="button" className="btn btn-ghost" onClick={askHint}>
                {RUNG_LABEL[(hints.length + 1) as HintRung]}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={stop}>
              Stop
            </button>
          </p>
        </>
      )}

      {hints.length > 0 && (
        <ol className="runner-hints" aria-label="Hints you asked for">
          {hints.map((h) => (
            <li key={h.rung}>
              <strong>{RUNG_LABEL[h.rung]}:</strong> {h.text}
            </li>
          ))}
        </ol>
      )}

      {outcome && (
        <div className="runner-result">
          <p>{outcome.say}</p>
          {outcome.grade && outcome.grade.items.length > 0 && (
            <ul>
              {outcome.grade.items.map((item, i) => (
                <li key={i}>
                  {item.ok ? "Right: " : "Not yet: "}
                  {item.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
