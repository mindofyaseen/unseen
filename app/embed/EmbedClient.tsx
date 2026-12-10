"use client";

import { useEffect, useRef, useState } from "react";
import { decodeDocFromUrl, type TactileDoc } from "@unseen/tactile-schema";
import { topicById } from "@unseen/curriculum";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, SpeechBridge, curvePoints, keyToAction, pathTones, presets, sonifyFor, sweepSeconds } from "@unseen/engine";
import TouchPad from "../_preview/TouchPad";
import { loadSoundProfile } from "../_preview/soundProfile";

/**
 * "Hear this diagram" (product review idea G, ADR-035). A small player another website puts in a
 * frame. It reads the diagram from the link only (#doc=, ?preset= or ?topic=), calls no API, stores
 * nothing and needs no account. Audio carries everything: play the curve, then explore it by keys.
 */

type Loaded = { doc: TactileDoc } | { error: string };

function load(): Loaded {
  const q = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const text = hash.get("doc");
  if (text) {
    const r = decodeDocFromUrl(text);
    return r.ok ? { doc: r.doc } : { error: r.issues[0]?.message ?? "The diagram in this link is damaged." };
  }
  const preset = q.get("preset");
  const found = preset ? presets().find((p) => p.doc.id === preset) : undefined;
  if (found) return { doc: found.doc };
  const topic = topicById(q.get("topic") ?? "");
  if (topic) return { doc: topic.doc };
  return { error: "This link has no diagram in it." };
}

export default function EmbedClient() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);

  useEffect(() => {
    void Promise.resolve().then(() => setLoaded(load()));
    const onHash = () => setLoaded(load());
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      explorerRef.current?.dispose();
    };
  }, []);

  const doc = loaded && "doc" in loaded ? loaded.doc : null;
  const curve = doc ? curvePoints(doc) : [];

  async function ready() {
    const audio = (audioRef.current ??= new AudioRenderer());
    await audio.start();
    const speech = (speechRef.current ??= new SpeechBridge({ mode: "voice", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current }));
    return { audio, speech };
  }

  async function playCurve() {
    if (!doc || busy) return;
    setBusy(true);
    try {
      const { audio, speech } = await ready();
      const profile = loadSoundProfile();
      await speech.speak("Here is the whole curve, from left to right. High notes are high on the graph.");
      await audio.playPath(pathTones(curve, doc.space, sonifyFor(profile)), sweepSeconds(2.5, profile));
    } finally {
      setBusy(false);
    }
  }

  async function begin() {
    if (!doc) return;
    const { audio, speech } = await ready();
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
  }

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
    else if (action.kind === "help") speechRef.current?.say({ text: KEY_BINDINGS.slice(0, 7).map((b) => `${b.keys}: ${b.action}`).join(". "), priority: "assertive" });
    else if (action.kind === "lock") explorer.command({ type: "whereAmI" });
  }

  const openUrl = typeof window === "undefined" ? "/reference/explore" : `${window.location.origin}/reference/explore`;

  return (
    <main id="main" style={{ padding: "1rem", maxWidth: 720, margin: "0 auto" }}>
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      {!loaded ? (
        <p role="status">Loading the diagram.</p>
      ) : "error" in loaded ? (
        <p role="alert">{loaded.error}</p>
      ) : (
        <>
          <h1 style={{ fontSize: "1.3rem" }}>Hear this diagram: {loaded.doc.meta.title}</h1>
          {loaded.doc.narration?.summary && <p>{loaded.doc.narration.summary}</p>}
          <p style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            {curve.length > 1 && (
              <button type="button" onClick={() => void playCurve()} disabled={busy} aria-disabled={busy}>
                {busy ? "Playing the curve" : "Play the whole curve"}
              </button>
            )}
            {!active ? (
              <button type="button" onClick={() => void begin()}>
                Explore with the keyboard
              </button>
            ) : (
              <button type="button" onClick={stop}>
                Stop exploring
              </button>
            )}
          </p>
          {active && (
            <>
              <div
                ref={stageRef}
                tabIndex={0}
                role="application"
                aria-roledescription="sound diagram"
                aria-label={`${loaded.doc.meta.title}. Arrow keys to explore, L for the next key point, W for where am I, H for help, Escape to stop.`}
                onKeyDown={onKeyDown}
                style={{ border: "2px dashed #8ab4ff", borderRadius: 8, padding: "1.5rem 1rem", margin: "0.5rem 0" }}
              >
                <p aria-hidden="true">Focus here and use the arrow keys.</p>
              </div>
              <TouchPad doc={loaded.doc} explorer={() => explorerRef.current} />
            </>
          )}
          <p style={{ fontSize: "0.9rem" }}>
            Made with{" "}
            <a href={openUrl} target="_blank" rel="noopener noreferrer">
              Unseen, the STEM lab you can hear (opens in a new tab)
            </a>
            . Nothing about this diagram or you is stored.
          </p>
        </>
      )}
    </main>
  );
}
