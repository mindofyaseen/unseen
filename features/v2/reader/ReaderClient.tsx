"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { BRAIN_ACTION_EVENT, type BrainOffer } from "@/components/speak/actions";
import { reportBrain } from "@/components/speak/brain";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { speakStream, type DocumentStream, type ResumeState } from "@/core/v2/reader";
import { ConductorPanel, type ConductorControls } from "./ConductorPanel";
import { initialReader, readerReducer, type ReaderAction } from "./readerState";
import { SourcePanel } from "./SourcePanel";
import { loadPlace, savePlace } from "./sources";
import s from "../lab/v2.module.css";

/** Keys while reading. The same actions are buttons with these names. */
const READING_KEYS: Record<string, ReaderAction["type"]> = { " ": "toggle", n: "nextBlock", p: "previousBlock", s: "repeat", d: "nextDiagram", escape: "stop" };

/** Keys never taken from a field, the Lab's own diagram or a focused button. */
const OWNED = "input, select, textarea, [contenteditable=true], [role=application]";

/**
 * The Document Reader (Unseen 2.0): one stream from a PDF, a page photo or a WhatsApp chat, read
 * aloud sentence by sentence through the page's polite live region (and the device voice when
 * Speak aloud is on in the settings). At a diagram the AI Conductor takes over, then hands back
 * the exact place. The place is kept on this device per document, so a reload resumes there.
 */
/** `embedded`: inside another page (the demo), with no main landmark or page heading of its own. */
export function ReaderClient({ embedded = false }: { embedded?: boolean } = {}) {
  const { regions, tell } = useSpeaker();
  const [state, dispatch] = useReducer(readerReducer, initialReader);
  const conductor = useRef<ConductorControls | null>(null);
  // When the current words began, so a pause knows how much of the sentence was heard.
  const startedAt = useRef(0);
  const heardMs = () => performance.now() - startedAt.current;

  // Speak each new line once; tell the reducer when it has probably been heard.
  const seq = state.speech?.seq;
  useEffect(() => {
    if (!state.speech) return;
    const { text, seq } = state.speech;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    startedAt.current = performance.now();
    void tell(text).then(() => dispatch({ type: "heard", seq }));
    // Only a new seq means new words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, tell]);

  // Keep the place on this device whenever reading pauses or ends.
  useEffect(() => {
    if (state.saved) savePlace(state.saved);
  }, [state.saved]);

  const open = useCallback((stream: DocumentStream) => dispatch({ type: "load", stream, saved: loadPlace(stream.id) }), []);
  const say = useCallback((text: string) => dispatch({ type: "say", text }), []);
  const back = useCallback((resumeState: ResumeState) => dispatch({ type: "backToReading", state: resumeState }), []);

  const mode = state.mode;
  // Back from a diagram the Conductor's panel is gone, so focus returns to the reading.
  const title = useRef<HTMLHeadingElement>(null);
  const was = useRef(mode);
  useEffect(() => {
    if (was.current === "diagram" && mode !== "diagram") title.current?.focus();
    was.current = mode;
  }, [mode]);
  // A newly opened document takes focus, so Space reads it at once.
  useEffect(() => {
    if (state.stream) title.current?.focus();
  }, [state.stream]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest(OWNED)) return;
      const key = e.key.toLowerCase();
      if (key === " " && t?.closest("button, a, summary")) return;
      if (mode === "diagram") {
        const c = conductor.current;
        const act = { n: c?.next, s: c?.repeat, k: c?.skip, b: c?.back, escape: c?.back }[key];
        if (!act) return;
        e.preventDefault();
        act();
        return;
      }
      const type = READING_KEYS[key];
      if (!type || mode === "empty") return;
      e.preventDefault();
      dispatch((type === "toggle" ? { type, heardMs: heardMs() } : { type }) as ReaderAction);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [mode]);

  // Voice: the site's voice brain offers reader actions ("resume reading", "next diagram") here,
  // and learns where the student is, so "resume reading" works from any page.
  useEffect(() => {
    const onOffer = (e: Event) => {
      const offer = (e as CustomEvent<BrainOffer>).detail;
      if (offer.action.kind !== "reader" || mode === "empty") return;
      const op = offer.action.op;
      const playing = mode === "reading";
      const type: ReaderAction["type"] | null =
        op === "resume_reading" ? (playing ? null : "toggle")
        : op === "pause_reading" ? (playing ? "toggle" : null)
        : op === "next_block" ? "nextBlock"
        : op === "previous_block" ? "previousBlock"
        : op === "repeat_sentence" ? "repeat"
        : op === "next_diagram" ? "nextDiagram"
        : null;
      e.preventDefault();
      if (type) dispatch((type === "toggle" ? { type, heardMs: heardMs() } : { type }) as ReaderAction);
    };
    addEventListener(BRAIN_ACTION_EVENT, onOffer);
    return () => removeEventListener(BRAIN_ACTION_EVENT, onOffer);
  }, [mode]);
  useEffect(() => {
    if (state.stream) reportBrain({ type: "open_document", id: state.stream.id, kind: "pdf", title: state.stream.title });
  }, [state.stream]);

  const stream = state.stream;
  const lines = stream ? speakStream(stream).lines.filter((l) => l.blockIndex === state.cursor.blockIndex) : [];
  const reading = mode === "reading";

  return (
    <Shell embedded={embedded}>
      <p>Open a PDF, a photo of a page or a WhatsApp chat. It is read aloud one sentence at a time, and at a diagram the Conductor walks you through it.</p>
      <div id="reader-live">{regions}</div>
      {/* Hidden, not removed, while a diagram is open: a chosen PDF and its pages stay chosen. */}
      <div hidden={mode === "diagram"}>
        <SourcePanel onStream={open} say={say} />
      </div>
      {stream && (
        <section aria-labelledby="reader-now" className={s.panel}>
          <h2 id="reader-now" ref={title} tabIndex={-1}>
            {stream.title}
          </h2>
          <p id="reader-status" className={s.badge}>
            {state.status}
          </p>
          {mode !== "diagram" && (
            <>
              <p className={s.hint}>
                Part {Math.min(state.cursor.blockIndex + 1, stream.blocks.length)} of {stream.blocks.length}
              </p>
              <p id="reader-text">
                {lines.map((l) => (
                  <span key={l.sentenceIndex}>{l.sentenceIndex === state.cursor.sentenceIndex && mode !== "ended" ? <mark>{l.text}</mark> : l.text} </span>
                ))}
              </p>
              <ul className={s.buttons} aria-label="Reading">
                <li>
                  <button type="button" aria-keyshortcuts="Space" onClick={() => dispatch({ type: "toggle" })}>
                    {reading ? "Pause" : "Read"}
                  </button>
                </li>
                <li>
                  <button type="button" aria-keyshortcuts="P" onClick={() => dispatch({ type: "previousBlock" })}>
                    Previous part
                  </button>
                </li>
                <li>
                  <button type="button" aria-keyshortcuts="N" onClick={() => dispatch({ type: "nextBlock" })}>
                    Next part
                  </button>
                </li>
                <li>
                  <button type="button" aria-keyshortcuts="S" onClick={() => dispatch({ type: "repeat" })}>
                    Repeat sentence
                  </button>
                </li>
                <li>
                  <button type="button" aria-keyshortcuts="D" onClick={() => dispatch({ type: "nextDiagram" })}>
                    Next diagram
                  </button>
                </li>
                <li>
                  <button type="button" aria-keyshortcuts="Escape" onClick={() => dispatch({ type: "stop" })}>
                    Stop
                  </button>
                </li>
              </ul>
              <p className={s.hint}>Keys: Space read or pause, N next part, P previous part, S repeat sentence, D next diagram, Escape stop.</p>
            </>
          )}
          {mode === "diagram" && state.handoff && <ConductorPanel key={state.handoff.diagramId} handoff={state.handoff} say={say} onResume={back} controls={conductor} />}
        </section>
      )}
    </Shell>
  );
}

function Shell({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  if (embedded) return <div>{children}</div>;
  return (
    <main id="main" className={s.page}>
      <h1>Document reader</h1>
      {children}
    </main>
  );
}
