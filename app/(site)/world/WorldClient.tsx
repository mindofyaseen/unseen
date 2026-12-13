"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { layoutTactile, pageToSvg } from "@unseen/braille";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, SpeechBridge, keyToAction, presets, sonifyFor, speakPoint } from "@unseen/engine";
import StageView from "@/components/stage/StageView";
import { useStage } from "@/components/stage/Stage";
import TouchLightPlate from "@/scenes/world/TouchLightPlate";
import { loadSoundProfile } from "../../_preview/soundProfile";

const DOC = presets().find((p) => p.category === "functions")!.doc;

/**
 * Milestone 1 of the flagship site (ADR-042): the relief plate and the touch light. The lab is a
 * normal keyboard area with the engine's own live regions; the 3D plate only mirrors it.
 */
export default function WorldClient() {
  const { reducedMotion } = useStage();
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [status, setStatus] = useState("Not started.");
  const level = useRef(0);
  const explorerRef = useRef<Explorer | null>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // The still fallback is the tactile page itself, as a drawing.
  const fallback = useMemo(() => {
    const svg = pageToSvg(layoutTactile(DOC, { paper: "print-small", printText: false }).graphic);
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, []);

  async function start() {
    const audio = (audioRef.current ??= new AudioRenderer());
    await audio.start();
    const speech = (speechRef.current ??= new SpeechBridge({ mode: "screen-reader", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current }));
    const haptics = (hapticsRef.current ??= new Haptics());
    explorerRef.current?.dispose();
    audio.detach();
    speech.detach();
    haptics.detach();
    const explorer = new Explorer(DOC, { sonify: sonifyFor(loadSoundProfile()) });
    explorerRef.current = explorer;
    audio.attach(explorer);
    speech.attach(explorer);
    haptics.attach(explorer);
    explorer.on("cursor", ({ at, mode }) => {
      setCursor([at[0], at[1]]);
      setStatus(`${mode} mode at ${speakPoint(at)}`);
    });
    explorer.on("tone", (t) => {
      level.current = t.active ? t.gain : 0;
    });
    setCursor(explorer.position);
    explorer.command({ type: "describe" });
    requestAnimationFrame(() => stageRef.current?.focus());
  }

  function stop() {
    explorerRef.current?.dispose();
    explorerRef.current = null;
    audioRef.current?.detach();
    speechRef.current?.detach();
    hapticsRef.current?.detach();
    level.current = 0;
    setCursor(null);
    setStatus("Stopped.");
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
    else if (action.kind === "help") speechRef.current?.say({ text: KEY_BINDINGS.map((b) => `${b.keys}: ${b.action}`).join(". "), priority: "assertive" });
    else if (action.kind === "lock") explorer.command({ type: "whereAmI" });
  }

  const active = cursor !== null;

  return (
    <main id="main" className="world-main">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />

      <section className="world-hero" aria-labelledby="world-title">
        <p className="world-eyebrow">A STEM lab you can hear and touch</p>
        <h1 id="world-title">Every graph has a shape you can feel.</h1>
        <p className="world-lede">
          This is the relief plate a blind student prints and touches. Start the sound and move along the curve with the arrow keys: the pitch rises with the line, and a
          warm light follows you across the plate, where a fingertip would be.
        </p>
      </section>

      {/* A data URL drawing: next/image would add nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <StageView className="world-plate" fallback={<img src={fallback} alt="" />}>
        <TouchLightPlate doc={DOC} cursor={cursor} level={level} reducedMotion={reducedMotion} />
      </StageView>

      <section id="lab" className="world-lab" aria-labelledby="lab-title" tabIndex={-1}>
        <h2 id="lab-title">Try it: {DOC.meta.title}</h2>
        {!active ? (
          <button type="button" className="world-cta" onClick={start}>
            Start the sound
          </button>
        ) : (
          <>
            <div
              ref={stageRef}
              role="application"
              tabIndex={0}
              aria-label={`${DOC.meta.title}. Arrow keys move along the curve, L jumps to key points, W says where you are, Escape stops.`}
              aria-describedby="lab-keys"
              onKeyDown={onKeyDown}
              className="world-keys"
            >
              <p aria-hidden="true">Focus here and use the arrow keys. {status}</p>
            </div>
            <button type="button" onClick={stop}>
              Stop
            </button>
          </>
        )}
        <p id="lab-keys" className="world-hint">
          Left and right arrows trace the curve. L jumps between key points. W says where you are. D describes the graph. Escape stops.
        </p>
        <p>
          <Link href={`/reference/explore?preset=${DOC.id}`}>Open the full lab</Link> for every diagram, live parameters, a touch copy and the tutor.
        </p>
      </section>
    </main>
  );
}
