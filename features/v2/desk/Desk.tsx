"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BRAIN_ACTION_EVENT, type BrainOffer } from "@/components/speak/actions";
import { BRAIN_EVENT } from "@/components/speak/brain";
import { checkStep } from "@/core/v2/scratchpad";
import { ReaderClient } from "../reader/ReaderClient";
import { ScratchpadPanel } from "../scratchpad/ScratchpadPanel";
import { useScratchpad } from "../scratchpad/useScratchpad";
import s from "../lab/v2.module.css";
import { fileName, workingText } from "./working";

interface Homework {
  id: string;
  title: string;
}

/** The last homework opened, so the working is still beside it after a reload. */
const LAST_KEY = "unseen.desk.last";
const NONE: Homework = { id: "none", title: "No homework open yet" };

// The raw saved value: kept in memory too, so a store that refuses writes still works for this visit.
let memo: string | null = null;
const rawLast = () => {
  try {
    return localStorage.getItem(LAST_KEY) ?? memo;
  } catch {
    return memo;
  }
};

/** Follow the reader: each document it opens becomes the homework, saved on this device. */
function subscribe(changed: () => void) {
  const on = (e: Event) => {
    const d = (e as CustomEvent<{ type?: string; id?: string; title?: string }>).detail;
    if (d?.type !== "open_document" || !d.id) return;
    memo = JSON.stringify({ id: d.id, title: d.title || d.id });
    try {
      localStorage.setItem(LAST_KEY, memo);
    } catch {
      // Private mode or a full store: memo keeps it.
    }
    changed();
  };
  addEventListener(BRAIN_EVENT, on);
  return () => removeEventListener(BRAIN_EVENT, on);
}

function parseLast(raw: string | null): Homework {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Homework>) : null;
    return v && typeof v.id === "string" && typeof v.title === "string" ? { id: v.id, title: v.title } : NONE;
  } catch {
    return NONE;
  }
}

/** The homework desk (Unseen 2.0): the homework read aloud beside a scratchpad, and the working sent back as text. */
export function Desk() {
  const raw = useSyncExternalStore(subscribe, rawLast, () => null);
  const homework = useMemo(() => parseLast(raw), [raw]);
  const [said, setSaid] = useState("");
  const reading = useRef<HTMLHeadingElement>(null);
  const working = useRef<HTMLHeadingElement>(null);
  const workingSection = useRef<HTMLElement>(null);

  const say = useCallback((text: string) => {
    setSaid("");
    window.setTimeout(() => setSaid(text), 30);
  }, []);

  // F6 and Shift F6 move between the homework and the working.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F6" || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const inWorking = workingSection.current?.contains(document.activeElement) ?? false;
      (inWorking ? reading : working).current?.focus();
      say(inWorking ? "Reading" : "Working");
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [say]);

  // A screen reader user who goes straight into the homework never hears the intro, so the way to the
  // working is said once when a homework opens, after the reader's own first words.
  useEffect(() => {
    if (homework.id === NONE.id) return;
    const t = window.setTimeout(() => say("Tip: F6 takes you to your working, and back."), 2500);
    return () => window.clearTimeout(t);
  }, [homework.id, say]);

  // Two voices at once cannot be followed: moving into the working pauses the reading. The reader
  // takes the same pause the voice brain offers; Space in the homework goes on from the same place.
  const pauseReading = (e: React.FocusEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    const offer: BrainOffer = { action: { kind: "reader", op: "pause_reading" }, take: () => undefined };
    dispatchEvent(new CustomEvent(BRAIN_ACTION_EVENT, { detail: offer, cancelable: true }));
  };

  const storageKey = `unseen.desk.${homework.id}`;
  const pad = useScratchpad(storageKey);

  const text = (): string | null => {
    const steps = pad.state.steps.map((st) => st.text);
    if (!steps.length) {
      say("Add a step first.");
      return null;
    }
    const checks = steps.map((t, i) => (i === 0 ? null : checkStep(steps[i - 1]!, t).verdict));
    return workingText({ title: homework.title, steps, checks, at: new Date() });
  };

  const copy = async () => {
    const t = text();
    if (t === null) return;
    try {
      await navigator.clipboard.writeText(t);
      say("Copied. Paste it in WhatsApp for your teacher.");
    } catch {
      say("Copy did not work here. Use Download as text instead.");
    }
  };

  const download = () => {
    const t = text();
    if (t === null) return;
    const url = URL.createObjectURL(new Blob([t], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(homework.title);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(`Saved as ${a.download}.`);
  };

  return (
    <main id="main" className={s.page}>
      <h1>Homework desk</h1>
      <p>
        Open your homework: a WhatsApp chat export, a PDF or the sample. Hear it first, then write your working below it,
        one step at a time. Then send the working back to your teacher as text. Press F6 to move between the two.
      </p>
      <section aria-labelledby="desk-reading">
        <h2 id="desk-reading" ref={reading} tabIndex={-1}>
          The homework
        </h2>
        <ReaderClient embedded />
      </section>
      <section aria-labelledby="desk-working" ref={workingSection} onFocus={pauseReading}>
        <h2 id="desk-working" ref={working} tabIndex={-1}>
          My working
        </h2>
        <p className={s.hint}>For: {homework.title}</p>
        <ScratchpadPanel key={storageKey} storageKey={storageKey} compact />
        <ul className={s.buttons} aria-label="Send my working">
          <li>
            <button type="button" onClick={() => void copy()}>
              Copy for WhatsApp
            </button>
          </li>
          <li>
            <button type="button" onClick={download}>
              Download as text
            </button>
          </li>
        </ul>
      </section>
      <p aria-live="polite" role="status" className={s.sr}>
        {said}
      </p>
    </main>
  );
}
