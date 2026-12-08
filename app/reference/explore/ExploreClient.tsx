"use client";

import { useEffect, useRef, useState } from "react";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import SoundLegend from "../SoundLegend";
import { LOCAL_DOC_KEY } from "../localDoc";
import DiagramCanvas from "../../_preview/DiagramCanvas";
import TouchExport from "../../_preview/TouchExport";
import { backend } from "@/lib/backend";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, PRESET_CATEGORIES, SpeechBridge, keyToAction, presets, speakPoint } from "@unseen/engine";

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

  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);

  const doc = DOCS[docId]!;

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

    const explorer = new Explorer(doc);
    explorerRef.current = explorer;
    audio.attach(explorer);
    speech.attach(explorer);
    haptics.attach(explorer);
    explorer.on("cursor", ({ at, mode }) => {
      setStatus(`${mode} mode at ${speakPoint(at)}`);
      setCursor([at[0], at[1]]);
    });
    explorer.on("params", ({ values }) => setParams({ ...values }));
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
  }

  // ?preset=<doc id> selects an example; ?local=1 loads a document handed over in sessionStorage (Equation to Tactile).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const preset = q.get("preset");
    let local: TactileDoc | null = null;
    if (q.get("local") === "1") {
      try {
        const parsed = parseTactileDoc(JSON.parse(sessionStorage.getItem(LOCAL_DOC_KEY) ?? "null"));
        if (parsed.ok) local = parsed.doc;
      } catch {
        local = null;
      }
    }
    // Applied after the first paint, like the fetch-based loaders below.
    void Promise.resolve().then(() => {
      if (local) {
        const doc = local;
        setDocs((d) => ({ [doc.id]: doc, ...d }));
        setDocId(doc.id);
      } else if (preset && FIXTURE_DOCS[preset]) setDocId(preset);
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
        setDocId(parsed.doc.id);
      });
  }, []);

  useEffect(() => () => {
    explorerRef.current?.dispose();
    void audioRef.current?.close();
  }, []);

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

      <p>
        <label>
          Diagram{" "}
          <select value={docId} onChange={(e) => { stop(); setDocId(e.target.value); }}>
            {Object.values(DOCS)
              .filter((d) => !CATEGORY_OF[d.id])
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.meta.source.kind === "photo" ? "Your photo" : d.meta.source.kind === "equation" ? "Your equation" : "Library"}: {d.meta.title}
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

      <DiagramCanvas doc={doc} params={active ? params : undefined} cursor={active ? cursor : null} />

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

      <TouchExport doc={doc} params={active ? params : undefined} />
    </main>
  );
}
