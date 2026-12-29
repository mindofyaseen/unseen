"use client";

import { useEffect, useId, useRef, useState } from "react";
import { readStep } from "@/core/v2/scratchpad";
import { BRAIN_ACTION_EVENT, type BrainOffer } from "@/components/speak/actions";
import { reportBrain } from "@/components/speak/brain";
import { listen, useCanListen, ENDING_TEXT, type Listening } from "@/components/speak/recognition";
import s from "../lab/v2.module.css";
import { isTextField, keyAction, spokenToMath, useScratchpad, DEFAULT_STORAGE_KEY } from "./useScratchpad";

/**
 * The math scratchpad as a panel any page can hold. Steps are typed or dictated, each new step is
 * checked against the one before it and every change is said in a polite live region, so sound and a
 * screen reader carry the whole task. Alt+1 to Alt+9 read a step, Alt+0 reads them all.
 */
export function ScratchpadPanel({ storageKey = DEFAULT_STORAGE_KEY, compact = false }: { storageKey?: string; compact?: boolean }) {
  const pad = useScratchpad(storageKey);
  const id = useId();
  const canListen = useCanListen();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ n: number; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [listening, setListening] = useState(false);
  const mic = useRef<Listening | null>(null);
  const padRef = useRef(pad);
  useEffect(() => {
    padRef.current = pad;
  });

  // Voice: the site's voice brain offers scratchpad actions ("repeat step 2", "undo") here and
  // learns how many steps there are, so it only offers a step that exists.
  useEffect(() => {
    const onOffer = (e: Event) => {
      const offer = (e as CustomEvent<BrainOffer>).detail;
      const a = offer.action;
      if (a.kind !== "scratchpad") return;
      e.preventDefault();
      const p = padRef.current;
      if (a.op === "recall") p.readOne(a.index);
      else if (a.op === "add_step") p.add(a.text, "voice");
      else if (a.op === "undo") p.undo();
      else p.readEvery();
    };
    addEventListener(BRAIN_ACTION_EVENT, onOffer);
    return () => removeEventListener(BRAIN_ACTION_EVENT, onOffer);
  }, []);
  const stepCount = pad.state.steps.length;
  useEffect(() => {
    reportBrain({ type: "scratchpad", steps: stepCount, lastIndex: stepCount || undefined });
  }, [stepCount]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = keyAction(e, isTextField(document.activeElement));
      if (!a) return;
      e.preventDefault();
      const p = padRef.current;
      if (a.kind === "recall") p.readOne(a.index);
      else if (a.kind === "readAll") p.readEvery();
      else if (a.kind === "undo") p.undo();
      else p.redo();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => () => mic.current?.cancel(), []);

  const submit = () => {
    if (pad.add(draft, "text")) setDraft("");
  };

  const dictate = () => {
    if (listening) return mic.current?.stop();
    mic.current = listen({
      language: "en",
      onLive: () => {
        setListening(true);
        pad.say("Listening. Say one step.");
      },
      onWords: (words) => setDraft(spokenToMath(words)),
      onEnd: (end) => {
        setListening(false);
        mic.current = null;
        if (end.kind === "heard") {
          const text = spokenToMath(end.guesses[0] ?? "");
          if (padRef.current.add(text, "voice")) setDraft("");
        } else if (end.kind !== "stopped") pad.say(ENDING_TEXT[end.kind]);
      },
    });
    if (!mic.current) pad.say("This browser cannot listen. Type the step instead.");
  };

  const steps = pad.state.steps;
  const H = compact ? "h3" : "h2";

  return (
    <section aria-labelledby={`${id}-h`} className={s.panel}>
      <H id={`${id}-h`}>Scratchpad steps</H>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className={s.row}>
          <label htmlFor={`${id}-new`}>New step</label>
          <input id={`${id}-new`} type="text" autoComplete="off" spellCheck={false} aria-describedby={`${id}-new-help`} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button type="submit">Add step</button>
          {canListen && (
            <button type="button" aria-pressed={listening} onClick={dictate}>
              {listening ? "Stop dictating" : "Dictate a step"}
            </button>
          )}
        </div>
        <p id={`${id}-new-help`} className={s.hint}>
          Type one line of working, for example 2x + 3 = 7, then press Enter.
          {canListen === false && " This browser cannot listen, so dictation is off. Typing works the same."}
        </p>
      </form>

      {steps.length ? (
        <ol aria-label="Steps">
          {steps.map((step, i) => {
            const n = i + 1;
            const spoken = readStep(n, step).plain;
            if (editing?.n === n) {
              return (
                <li key={step.id} aria-label={spoken}>
                  <form
                    className={s.row}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (pad.edit(n, editing.text)) setEditing(null);
                    }}
                  >
                    <label htmlFor={`${id}-edit`}>Edit step {n}</label>
                    <input id={`${id}-edit`} type="text" autoComplete="off" spellCheck={false} value={editing.text} onChange={(e) => setEditing({ n, text: e.target.value })} autoFocus />
                    <button type="submit">Save step {n}</button>
                    <button type="button" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                </li>
              );
            }
            return (
              <li key={step.id} aria-label={spoken}>
                <div className={s.row}>
                  <span>{step.text}</span>
                  <button type="button" aria-label={`Edit step ${n}`} onClick={() => setEditing({ n, text: step.text })}>Edit</button>
                  <button type="button" aria-label={`Remove step ${n}`} onClick={() => pad.remove(n)}>Remove</button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p>No steps yet.</p>
      )}

      <ul className={s.buttons} aria-label="Scratchpad actions">
        <li><button type="button" onClick={pad.undo} disabled={!pad.state.past.length}>Undo</button></li>
        <li><button type="button" onClick={pad.redo} disabled={!pad.state.future.length}>Redo</button></li>
        <li><button type="button" onClick={pad.checkAll}>Check my steps</button></li>
        <li><button type="button" onClick={pad.readEvery}>Read all steps</button></li>
        {!confirming && (
          <li><button type="button" onClick={() => setConfirming(true)} disabled={!steps.length}>Clear all steps</button></li>
        )}
      </ul>
      {confirming && (
        <div role="group" aria-label="Clear all steps?" className={s.row}>
          <span>Clear all {steps.length} steps? Undo can bring them back.</span>
          <button type="button" autoFocus onClick={() => { pad.clear(); setConfirming(false); }}>Yes, clear all steps</button>
          <button type="button" onClick={() => setConfirming(false)}>Keep my steps</button>
        </div>
      )}
      <p aria-live="polite" role="status" className={s.sr}>{pad.said}</p>
    </section>
  );
}
