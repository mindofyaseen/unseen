"use client";

import { useEffect, useRef, useState } from "react";
import { parseTactileDoc, type Task, type TactileDoc } from "@unseen/tactile-schema";
import { HomeworkSession, KEY_BINDINGS, keyToAction, soundForScore, speakPoint, type GradeResult } from "@unseen/engine";
import { useVoice } from "../useVoice";

/**
 * Solve and Draw Back homework, student side (F09). No account: the student types the code the
 * teacher gave and a name. Everything works by keyboard and sound; the server grades the answer.
 */

interface Assignment {
  title: string;
  doc: TactileDoc;
  task: Task;
  open: boolean;
}

const KIND_HELP: Record<Task["kind"], string> = {
  move_landmark: "Move to the answer, then press Submit.",
  mark_points: "Press M at each answer to mark it. U removes the last mark.",
  set_params: "Use the sliders below to set the values.",
  connect: "Press C on one junction, then C on another to connect them. U removes the last connection.",
  free: "Explore, then press Submit. Your teacher will review it.",
};

export default function HomeworkClient({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase().slice(0, 6));
  const [name, setName] = useState("");
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(false);
  const [params, setParams] = useState<Record<string, number>>({});
  const [progress, setProgress] = useState("");
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [sending, setSending] = useState(false);
  const sessionRef = useRef<HomeworkSession | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const voice = useVoice();
  const { politeRef, assertiveRef } = voice;
  const [cursor, setCursor] = useState("");

  useEffect(() => () => sessionRef.current?.dispose(), []);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch(`/api/assignments/${encodeURIComponent(code.trim().toUpperCase())}`).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (Assignment & { error?: string }) | null;
    if (!res?.ok || !body) {
      setError(res?.status === 404 ? "No homework has that code. Check it with your teacher." : "Cannot reach the server. Please try again.");
      return;
    }
    const parsed = parseTactileDoc(body.doc);
    if (!parsed.ok) {
      setError("This homework could not be opened.");
      return;
    }
    setAssignment({ ...body, doc: parsed.doc });
  }

  async function begin() {
    if (!assignment) return;
    const audio = voice.audio();
    audio.setStyle("precise");
    await audio.start();
    const speech = voice.speech();
    const haptics = voice.haptics();
    sessionRef.current?.dispose();
    audio.detach();
    speech.detach();
    haptics.detach();
    const session = new HomeworkSession(assignment.doc, assignment.task);
    sessionRef.current = session;
    audio.attach(session.explorer);
    speech.attach(session.explorer);
    haptics.attach(session.explorer);
    session.on("message", ({ text }) => speech.say({ text, priority: "assertive" }));
    session.on("marks", ({ marks }) => {
      audio.play(marks.length ? "point" : "error");
      setProgress(`${marks.length} mark${marks.length === 1 ? "" : "s"}`);
    });
    session.on("edges", ({ edges, selected }) => {
      audio.play(selected ? "node" : "lock");
      setProgress(`${edges.length} connection${edges.length === 1 ? "" : "s"}${selected ? ", one junction selected" : ""}`);
    });
    session.explorer.on("params", ({ values }) => setParams({ ...values }));
    session.explorer.on("cursor", ({ at }) => setCursor(`Cursor at ${speakPoint(at)}`));
    setParams(session.explorer.params);
    setGrade(null);
    setActive(true);
    await speech.speak(`${assignment.title}. ${assignment.task.prompt} ${KIND_HELP[assignment.task.kind]}`, "assertive");
    requestAnimationFrame(() => stageRef.current?.focus());
  }

  async function submit() {
    const session = sessionRef.current;
    if (!session || sending) return;
    setSending(true);
    const out = session.submit();
    const res = await fetch(`/api/assignments/${encodeURIComponent(code.trim().toUpperCase())}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentName: name.trim(), answer: out.answer, actions: out.actions, durationMs: out.durationMs }),
    }).catch(() => null);
    setSending(false);
    const body = (await res?.json().catch(() => null)) as { grade?: GradeResult; error?: string } | null;
    if (!res?.ok || !body?.grade) {
      const msg = body?.error === "closed" ? "This homework is closed." : "Your answer was not sent. Please press Submit again.";
      voice.speech().say({ text: msg, priority: "assertive" });
      setError(msg);
      return;
    }
    setGrade(body.grade);
    setActive(false);
    session.dispose();
    sessionRef.current = null;
    voice.audio().play(soundForScore(body.grade.graded ? body.grade.score : 100));
    await voice.speech().speak(`${body.grade.summary} ${body.grade.items.map((i) => i.message).join(" ")}`, "assertive");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const session = sessionRef.current;
    if (!session) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void submit();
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
        if (assignment?.task.kind === "mark_points") session.mark();
        else session.explorer.command({ type: "whereAmI" });
        break;
      case "connect":
        session.connect();
        break;
      case "undo":
        session.undo();
        break;
      case "repeat":
        voice.speech().repeat();
        break;
      case "help":
        voice.speech().say({ text: `${KIND_HELP[assignment!.task.kind]} Control Enter submits. ${KEY_BINDINGS.map((b) => `${b.keys}: ${b.action}`).join(". ")}`, priority: "assertive" });
        break;
    }
  }

  return (
    <main id="main">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <h1>Homework</h1>

      {!assignment ? (
        <form onSubmit={(e) => void open(e)}>
          <p>
            <label>
              Homework code{" "}
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} autoComplete="off" required pattern="[A-Za-z2-9]{6}" />
            </label>
          </p>
          <p>
            <label>
              Your name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoComplete="name" />
            </label>
          </p>
          <button type="submit">Open homework</button>
          {error && <p role="alert">{error}</p>}
        </form>
      ) : (
        <>
          <h2>{assignment.title}</h2>
          <p>{assignment.task.prompt}</p>
          <p>{KIND_HELP[assignment.task.kind]}</p>
          {!assignment.open && <p role="alert">This homework is closed. You can still practise, but you cannot submit.</p>}

          {grade && (
            <section aria-labelledby="result">
              <h3 id="result">Your result</h3>
              <p>{grade.summary}</p>
              <ul>
                {grade.items.map((item, i) => (
                  <li key={i}>
                    {item.ok ? "Right: " : "Not yet: "}
                    {item.message}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!active ? (
            <button type="button" onClick={() => void begin()}>
              {grade ? "Try again" : "Start"}
            </button>
          ) : (
            <>
              <div
                ref={stageRef}
                tabIndex={0}
                role="application"
                aria-roledescription="sound diagram"
                aria-label={`${assignment.title}. Arrow keys explore. ${KIND_HELP[assignment.task.kind]} H for help. Control Enter submits.`}
                onKeyDown={onKeyDown}
                style={{ border: "2px dashed #8ab4ff", borderRadius: 8, padding: "2rem 1rem", margin: "1rem 0" }}
              >
                <p aria-hidden="true">
                  Focus here and use the keyboard. {progress} {cursor}
                </p>
              </div>
              {assignment.doc.params.length > 0 && (
                <fieldset>
                  <legend>Sliders</legend>
                  {assignment.doc.params.map((p) => (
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
              <button type="button" onClick={() => void submit()} disabled={!assignment.open || sending}>
                {sending ? "Sending" : "Submit"}
              </button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </main>
  );
}
