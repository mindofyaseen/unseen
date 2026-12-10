"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { SpeechBridge } from "@unseen/engine";
import type { PageLesson } from "@unseen/curriculum";
import { convert, postJson, uploadImage, type Job } from "../photo/pipeline";

/**
 * Whole textbook page to an audio lesson (F50, ADR-037). Minimal reference UI: one photo, then
 * the lesson in reading order. Previous, Repeat and Next speak one part at a time; each diagram
 * is converted on request by the normal Photo to Tactile job and opened in Explore.
 */

type Converted = { status: "working" | "done" | "failed"; text: string; job?: Job };

export default function PageLessonClient() {
  const fileRef = useRef<HTMLInputElement>(null);
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [lesson, setLesson] = useState<PageLesson | null>(null);
  const [at, setAt] = useState(0);
  const [diagrams, setDiagrams] = useState<Record<number, Converted>>({});

  const speech = () => (speechRef.current ??= new SpeechBridge({ mode: "voice", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current }));
  // The steps plus a closing practice step, so the question is reached by Next like any part.
  const lines = lesson ? [...lesson.steps.map((s) => s.say), lesson.practice ? `Practice from ${lesson.practice.title}: ${lesson.practice.question}` : "End of the page."] : [];

  function say(i: number) {
    if (!lesson) return;
    const n = Math.max(0, Math.min(lines.length - 1, i));
    setAt(n);
    const extra = lesson.steps[n]?.kind === "diagram" ? " Press Convert this diagram to explore it by sound." : "";
    speech().say({ text: `Part ${n + 1} of ${lines.length}. ${lines[n]}${extra}`, priority: "assertive" });
  }

  async function read() {
    const file = fileRef.current?.files?.[0];
    if (!file) return setProgress("Choose a photo of a page first.");
    setBusy(true);
    setLesson(null);
    setDiagrams({});
    try {
      setProgress("Uploading.");
      const key = await uploadImage(file);
      setImageKey(key);
      setProgress("Reading the whole page. This takes about 20 seconds.");
      const r = await postJson<{ lesson?: PageLesson; dropped?: number; error?: string; httpStatus?: number }>("/api/ai/page", { imageKey: key });
      if (!r.ok || !r.data.lesson) throw new Error(r.data.error ?? `failed (${r.data.httpStatus ?? r.status})`);
      const l = r.data.lesson;
      setLesson(l);
      setAt(0);
      const parts = `${l.steps.length} parts and ${l.diagrams.length} diagram${l.diagrams.length === 1 ? "" : "s"}`;
      const dropped = r.data.dropped ? ` ${r.data.dropped} part${r.data.dropped === 1 ? " was" : "s were"} left out for safety.` : "";
      setProgress(`Ready: ${l.title}, ${parts}.${dropped} Press Next to start.`);
    } catch (error) {
      setProgress(`Something went wrong: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function convertDiagram(index: number) {
    if (!lesson || !imageKey) return;
    const set = (c: Converted) => setDiagrams((d) => ({ ...d, [index]: c }));
    set({ status: "working", text: "Starting." });
    try {
      const job = await convert(imageKey, lesson.diagrams[index]!.hint, (text) => set({ status: "working", text }));
      const ok = job.status === "done";
      set({ status: ok ? "done" : "failed", text: ok ? `Ready. Confidence ${job.confidence}.` : `Failed: ${job.error}`, job });
      speech().say({ text: ok ? `Diagram ${index + 1} is ready. Confidence ${job.confidence}.` : `Diagram ${index + 1} could not be converted.`, priority: "polite" });
    } catch (error) {
      set({ status: "failed", text: `Something went wrong: ${error instanceof Error ? error.message : String(error)}` });
    }
  }

  const current = lesson?.steps[at];
  return (
    <main id="main">
      <h1>Page to lesson</h1>
      <p>Take a photo of a whole textbook page. Unseen reads it in order, speaks the equations in words, turns each diagram into sound and ends with a practice question.</p>
      <p>
        <label>
          Photo of a page <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" />
        </label>
      </p>
      <button type="button" onClick={() => void read()} disabled={busy} aria-disabled={busy}>
        {busy ? "Working" : "Read the page"}
      </button>
      <p role="status" aria-live="polite">
        {progress}
      </p>

      {lesson && (
        <section aria-labelledby="lesson-heading">
          <h2 id="lesson-heading">{lesson.title}</h2>
          <p>
            <button type="button" onClick={() => say(at - 1)}>Previous</button> <button type="button" onClick={() => say(at)}>Repeat</button>{" "}
            <button type="button" onClick={() => say(at + 1)}>Next</button>
          </p>
          {current?.kind === "diagram" && (
            <p>
              {diagrams[current.diagram]?.status === "done" && diagrams[current.diagram]!.job ? (
                <Link href={`/reference/explore?job=${diagrams[current.diagram]!.job!.id}`}>Explore diagram {current.diagram + 1} by sound</Link>
              ) : (
                <button type="button" onClick={() => void convertDiagram(current.diagram)} disabled={diagrams[current.diagram]?.status === "working"}>
                  Convert this diagram
                </button>
              )}{" "}
              <span>{diagrams[current.diagram]?.text}</span>
            </p>
          )}
          <ol>
            {lines.map((line, i) => (
              <li key={i} aria-current={i === at ? "step" : undefined}>
                {i === at ? <strong>{line}</strong> : line}
              </li>
            ))}
          </ol>
          {lesson.practice && (
            <p>
              <Link href={`/reference/explore?topic=${lesson.practice.topicId}`}>Practise {lesson.practice.title}</Link>
            </p>
          )}
        </section>
      )}
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
    </main>
  );
}
