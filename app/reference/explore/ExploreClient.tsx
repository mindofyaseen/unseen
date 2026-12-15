"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import SoundLegend from "../SoundLegend";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "../localDoc";
import DiagramStage from "@/components/stage/DiagramStage";
import TouchPad from "../../_preview/TouchPad";
import BrailleLine from "../../_preview/BrailleLine";
import TouchExport from "../../_preview/TouchExport";
import EmbedButton from "../../_preview/EmbedButton";
import TourPlayer, { type TourSource } from "../../_preview/TourPlayer";
import TutorPanel from "../../_preview/TutorPanel";
import { useVoiceActions } from "../../_preview/VoiceControl";
import { rememberLesson } from "../../_preview/assistantMemory";
import { loadSoundProfile, useSoundProfile } from "../../_preview/soundProfile";
import { backend } from "@/lib/backend";
import { topicById } from "@unseen/curriculum";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, PRESET_CATEGORIES, SpeechBridge, keyToAction, presets, sonifyFor, speakPoint, type ToneFrame } from "@unseen/engine";

/**
 * Reference explorer (F02 to F04, F22): any Tactile document with full landmark announcements,
 * both navigation modes and live parameter sliders (the same path the Live Classroom will use).
 */

const FIXTURE_DOCS: Record<string, TactileDoc> = Object.fromEntries(presets().map((p) => [p.doc.id, p.doc]));
const CATEGORY_OF: Record<string, string> = Object.fromEntries(presets().map((p) => [p.doc.id, p.category]));

export default function ExploreClient() {
  const [DOCS, setDocs] = useState<Record<string, TactileDoc>>(FIXTURE_DOCS);
  const [docId, setDocId] = useState(Object.keys(FIXTURE_DOCS)[0]!);
  const [voice, setVoice] = useState(true);
  const [musical, setMusical] = useState(true);
  const [active, setActive] = useState(false);
  const [params, setParams] = useState<Record<string, number>>({});
  const [status, setStatus] = useState("");
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  /** Where the server can load each non-preset document from, for Polly narration. */
  const [sources, setSources] = useState<Record<string, TourSource>>({});
  const [tourCursor, setTourCursor] = useState<[number, number] | null>(null);
  /** The curriculum lesson opened with ?topic=, if any. */
  const [lesson, setLesson] = useState<ReturnType<typeof topicById>>(undefined);

  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  // The current tone, read by the 3D plate every frame (never through React state).
  const toneRef = useRef<ToneFrame | null>(null);
  const getExplorer = useCallback(() => explorerRef.current, []);
  const [soundProfile] = useSoundProfile();
  // A changed sound profile (for example "lower the pitch" by voice) applies at once.
  useEffect(() => explorerRef.current?.setSonify(sonifyFor(soundProfile)), [soundProfile]);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);

  const doc = DOCS[docId]!;

  // Arrow keys do nothing until the lab starts (audio needs a press first). Say so, instead of
  // silence: the Blind Persona Simulator found students pressing arrows on a page that never answered.
  useEffect(() => {
    if (active) return;
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      if (!/^Arrow/.test(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, select, textarea, [contenteditable=true]") || t.isContentEditable)) return;
      if (Date.now() - last < 4000 || !assertiveRef.current) return;
      last = Date.now();
      const region = assertiveRef.current;
      region.textContent = "";
      window.setTimeout(() => {
        region.textContent = "The lab is not started yet. Press the Start exploring button, then the arrow keys move along the diagram.";
      }, 30);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  async function begin() {
    const audio = (audioRef.current ??= new AudioRenderer());
    audio.setStyle(musical ? "musical" : "precise");
    await audio.start();
    const speech = (speechRef.current ??= new SpeechBridge({
      mode: voice ? "voice" : "screen-reader",
      politeRegion: politeRef.current,
      assertiveRegion: assertiveRef.current,
    }));
    speech.setMode(voice ? "voice" : "screen-reader");
    const haptics = (hapticsRef.current ??= new Haptics());

    explorerRef.current?.dispose();
    audio.detach();
    speech.detach();
    haptics.detach();

    const explorer = new Explorer(doc, { sonify: sonifyFor(loadSoundProfile()) });
    explorerRef.current = explorer;
    audio.attach(explorer);
    speech.attach(explorer);
    haptics.attach(explorer);
    explorer.on("cursor", ({ at, mode }) => {
      setStatus(`${mode} mode at ${speakPoint(at)}`);
      setCursor([at[0], at[1]]);
    });
    explorer.on("params", ({ values }) => setParams({ ...values }));
    explorer.on("tone", (t) => {
      toneRef.current = t;
    });
    setParams(explorer.params);
    setActive(true);
    explorer.command({ type: "describe" });
    requestAnimationFrame(() => stageRef.current?.focus());
  }

  function stop() {
    explorerRef.current?.dispose();
    explorerRef.current = null;
    audioRef.current?.detach();
    speechRef.current?.detach();
    hapticsRef.current?.detach();
    setActive(false);
    setCursor(null);
    toneRef.current = null;
  }

  // ?preset=<doc id> selects an example; ?local=1 loads a document handed over in sessionStorage
  // (Equation to Tactile, and draw by ear, which also sends LOCAL_DOC_EVENT when Explore is already open).
  useEffect(() => {
    const readLocal = (): TactileDoc | null => {
      try {
        const parsed = parseTactileDoc(JSON.parse(sessionStorage.getItem(LOCAL_DOC_KEY) ?? "null"));
        return parsed.ok ? parsed.doc : null;
      } catch {
        return null;
      }
    };
    const show = (doc: TactileDoc) => {
      setDocs((d) => ({ [doc.id]: doc, ...Object.fromEntries(Object.entries(d).filter(([k]) => k !== doc.id)) }));
      setDocId(doc.id);
    };
    const q = new URLSearchParams(window.location.search);
    const preset = q.get("preset");
    const local = q.get("local") === "1" ? readLocal() : null;
    // Applied after the first paint, like the fetch-based loaders below.
    void Promise.resolve().then(() => {
      if (local) show(local);
      else if (preset && FIXTURE_DOCS[preset]) setDocId(preset);
    });
    const onLocal = () => {
      const doc = readLocal();
      if (doc) show(doc);
    };
    window.addEventListener(LOCAL_DOC_EVENT, onLocal);
    return () => window.removeEventListener(LOCAL_DOC_EVENT, onLocal);
  }, []);

  // ?topic=<id> opens a curriculum lesson (F39), for example from the voice command "study hyperbola".
  // Its objectives and study script are shown as plain text; the tour and tutor use the topic source.
  useEffect(() => {
    const topic = topicById(new URLSearchParams(window.location.search).get("topic") ?? "");
    if (!topic) return;
    rememberLesson(topic.id); // so "continue where I left off" can reopen it (ADR-030)
    void Promise.resolve().then(() => {
      setDocs((d) => ({ [topic.doc.id]: topic.doc, ...d }));
      setSources((s) => ({ ...s, [topic.doc.id]: { kind: "topic", id: topic.id } }));
      setDocId(topic.doc.id);
      setLesson(topic);
    });
  }, []);

  // ?diagram=<id> loads a library diagram (RLS: published ones, or your own).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("diagram");
    if (!id) return;
    void backend()
      .from("diagrams")
      .select("doc")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        const parsed = parseTactileDoc((data as { doc?: unknown } | null)?.doc);
        if (!parsed.ok) return;
        setDocs((d) => ({ [parsed.doc.id]: parsed.doc, ...d }));
        setSources((s) => ({ ...s, [parsed.doc.id]: { kind: "library", id } }));
        setDocId(parsed.doc.id);
      });
  }, []);

  // ?job=<id> loads a Photo to Tactile result next to the fixtures.
  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get("job");
    if (!jobId) return;
    void fetch(`/api/ai/jobs/${encodeURIComponent(jobId)}`)
      .then((r) => r.json())
      .then((job: { doc?: unknown }) => {
        const parsed = parseTactileDoc(job.doc);
        if (!parsed.ok) return;
        setDocs((d) => ({ [parsed.doc.id]: parsed.doc, ...d }));
        setSources((s) => ({ ...s, [parsed.doc.id]: { kind: "job", id: jobId } }));
        setDocId(parsed.doc.id);
      });
  }, []);

  /** Polly narrates only diagrams the server can load or rebuild itself. */
  const tourSource: TourSource | null = CATEGORY_OF[doc.id]
    ? { kind: "preset", id: doc.id }
    : (sources[doc.id] ??
      (doc.meta.source.kind === "equation"
        ? {
            kind: "equation",
            equations: doc.elements.flatMap((e) => (e.type === "function" ? [e.expr] : [])).slice(0, 4),
            xRange: [doc.space.x.min, doc.space.x.max],
            yRange: [doc.space.y.min, doc.space.y.max],
          }
        : null));

  function voiceSpeak(text: string): Promise<void> {
    const speech = (speechRef.current ??= new SpeechBridge({
      mode: voice ? "voice" : "screen-reader",
      politeRegion: politeRef.current,
      assertiveRegion: assertiveRef.current,
    }));
    speech.setMode(voice ? "voice" : "screen-reader");
    return speech.speak(text);
  }

  /** A tour step about a place: move the sound cursor there when exploring, and show it on the drawing. */
  function tourStep(at: [number, number] | null) {
    setTourCursor(at);
    if (at && explorerRef.current) explorerRef.current.command({ type: "moveTo", x: at[0], y: at[1] });
  }

  useEffect(() => () => {
    explorerRef.current?.dispose();
    void audioRef.current?.close();
  }, []);

  // Voice commands (ADR-022): the same actions as the keys. Tour and tutor actions go to their panels.
  useVoiceActions((action) => {
    const explorer = explorerRef.current;
    if (action.kind === "start") {
      if (!active) void begin();
      return true;
    }
    if (action.kind === "stop") {
      if (active) stop();
      return active;
    }
    if (action.kind !== "command" && action.kind !== "repeat" && action.kind !== "help" && action.kind !== "lock") return false;
    if (!explorer) {
      void begin();
      return true;
    }
    if (action.kind === "command") explorer.command(action.command);
    else if (action.kind === "repeat") speechRef.current?.repeat();
    else if (action.kind === "lock") explorer.command({ type: "whereAmI" });
    else return false; // help: the voice command list is read by the voice control
    return true;
  });

  function onKeyDown(e: React.KeyboardEvent) {
    const explorer = explorerRef.current;
    if (!explorer) return;
    if (e.key === "Escape") {
      e.preventDefault();
      stop();
      return;
    }
    const action = keyToAction(e, explorer.currentMode);
    if (!action) return;
    e.preventDefault();
    if (action.kind === "command") explorer.command(action.command);
    else if (action.kind === "repeat") speechRef.current?.repeat();
    else if (action.kind === "help") speechRef.current?.say({ text: KEY_BINDINGS.map((b) => `${b.keys}: ${b.action}`).join(". "), priority: "assertive" });
    else if (action.kind === "lock") explorer.command({ type: "whereAmI" });
  }

  return (
    <main id="main">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <h1>Explore a diagram by sound</h1>

      {lesson && lesson.doc.id === docId ? (
        <section aria-labelledby="lesson-title">
          <h2 id="lesson-title">Lesson: {lesson.title}</h2>
          <h3>You will</h3>
          <ul>
            {lesson.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <h3>Study</h3>
          {lesson.study.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <p>Press Start below to explore the diagram by sound, or play the guided tour.</p>
        </section>
      ) : null}

      <p>
        <label>
          Diagram{" "}
          <select value={docId} onChange={(e) => { stop(); setDocId(e.target.value); }}>
            {Object.values(DOCS)
              .filter((d) => !CATEGORY_OF[d.id])
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {sources[d.id]?.kind === "topic" ? "Lesson" : d.meta.source.kind === "photo" ? "Your photo" : d.meta.source.kind === "equation" ? "Your equation" : "Library"}: {d.meta.title}
                </option>
              ))}
            {PRESET_CATEGORIES.map((c) => (
              <optgroup key={c.id} label={c.title}>
                {Object.values(DOCS)
                  .filter((d) => CATEGORY_OF[d.id] === c.id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.meta.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>{" "}
        <label>
          <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Built-in voice
        </label>{" "}
        <label>
          <input
            type="checkbox"
            checked={musical}
            onChange={(e) => {
              setMusical(e.target.checked);
              audioRef.current?.setStyle(e.target.checked ? "musical" : "precise");
            }}
          />{" "}
          Musical notes (off: smooth, exact pitch)
        </label>
      </p>
      <SoundLegend
        getAudio={() => (audioRef.current ??= new AudioRenderer())}
        speak={(text) => {
          const speech = (speechRef.current ??= new SpeechBridge({
            mode: voice ? "voice" : "screen-reader",
            politeRegion: politeRef.current,
            assertiveRegion: assertiveRef.current,
          }));
          speech.setMode(voice ? "voice" : "screen-reader");
          return speech.speak(text);
        }}
      />

      <DiagramStage doc={doc} params={active ? params : undefined} cursor={active ? cursor : tourCursor} tone={toneRef} />
      <EmbedButton
        title={doc.meta.title}
        source={CATEGORY_OF[doc.id] ? { preset: doc.id } : lesson && lesson.doc.id === doc.id ? { topic: lesson.id } : { doc }}
      />

      {!active ? (
        <button type="button" onClick={() => void begin()} style={{ marginTop: "1rem" }}>
          Start exploring
        </button>
      ) : (
        <>
          {doc.narration?.summary && <p>{doc.narration.summary}</p>}
          <div
            ref={stageRef}
            tabIndex={0}
            role="application"
            aria-roledescription="sound diagram"
            aria-label={`${doc.meta.title}. Use arrow keys to explore, L for landmarks, W for where am I, Escape to stop.`}
            onKeyDown={onKeyDown}
            style={{ border: "2px dashed #8ab4ff", borderRadius: 8, padding: "2rem 1rem", margin: "1rem 0" }}
          >
            <p aria-hidden="true">Focus here and use the keyboard. {status}</p>
          </div>
          <TouchPad doc={doc} explorer={() => explorerRef.current} />
          <BrailleLine explorer={getExplorer} cursor={cursor} params={params} />

          {doc.params.length > 0 && (
            <fieldset>
              <legend>Live parameters (a teacher moves these in the Live Classroom)</legend>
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
                      onChange={(e) => explorerRef.current?.command({ type: "setParam", id: p.id, value: Number(e.target.value) })}
                    />
                  </label>
                </p>
              ))}
            </fieldset>
          )}
          <button type="button" onClick={stop}>
            Stop
          </button>
        </>
      )}

      <TourPlayer doc={doc} source={tourSource} speak={voiceSpeak} onStep={tourStep} />

      <TutorPanel doc={doc} source={tourSource} params={active ? params : undefined} cursor={active ? cursor : null} speak={voiceSpeak} onFocus={tourStep} />

      <TouchExport doc={doc} params={active ? params : undefined} />
    </main>
  );
}
