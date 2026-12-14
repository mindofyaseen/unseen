"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, SpeechBridge, keyToAction, presets, sonifyFor, speakPoint, type ToneFrame } from "@unseen/engine";
import StageView from "@/components/stage/StageView";
import { useStage } from "@/components/stage/Stage";
import PlateFallback from "@/components/stage/PlateFallback";
import StageHud from "@/components/hud/StageHud";
import type { Telemetry } from "@/scenes/world/World";
import { slopeOf } from "@/scenes/world/acoustics";
import { loadSoundProfile } from "../../_preview/soundProfile";

const TouchLightPlate = dynamic(() => import("@/scenes/world/TouchLightPlate"), { ssr: false });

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
  const tone = useRef<ToneFrame | null>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // The plate HUD's live telemetry (decorative; the live regions carry the facts).
  const readout = useRef<((t: Telemetry) => void) | null>(null);
  const register = useCallback((write: ((t: Telemetry) => void) | null) => {
    readout.current = write;
  }, []);
  const motion = useRef<{ last: [number, number] | null; slope: number }>({ last: null, slope: 0 });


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
      const m = motion.current;
      if (m.last) m.slope = slopeOf(m.last, at, DOC.space) ?? m.slope;
      m.last = [at[0], at[1]];
      setCursor([at[0], at[1]]);
      setStatus(`${mode} mode at ${speakPoint(at)}`);
    });
    explorer.on("tone", (t) => {
      level.current = t.active ? t.gain : 0;
      tone.current = t;
      const m = motion.current;
      if (m.last) readout.current?.({ hz: t.hz, x: m.last[0], y: m.last[1], slope: m.slope });
    });
    setCursor(explorer.position);
    explorer.command({ type: "describe" });
  }

  function stop() {
    explorerRef.current?.dispose();
    explorerRef.current = null;
    audioRef.current?.detach();
    speechRef.current?.detach();
    hapticsRef.current?.detach();
    level.current = 0;
    tone.current = null;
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

  // The keyboard area replaces the start button, so focus moves to it as soon as it exists.
  useEffect(() => {
    if (active) stageRef.current?.focus();
  }, [active]);

  return (
    <main id="main" className="world-main">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />

      <section className="world-hero" aria-labelledby="world-title">
        <p className="eyebrow">
          <span aria-hidden="true">[01]</span> A STEM lab you can hear and touch
        </p>
        <h1 id="world-title" className="display">
          <span className="line">
            <span>Every graph</span>
          </span>{" "}
          <span className="line">
            <span>has a shape</span>
          </span>{" "}
          <span className="line">
            <span>you can feel.</span>
          </span>
        </h1>
        <p className="lede">
          This is the relief plate a blind student prints and touches. Start the sound and move along the curve with the arrow keys: the pitch rises with the line, and a
          warm light follows you across the plate, where a fingertip would be.
        </p>
      </section>

      <div className="world-plate-wrap">
        <StageView className="world-plate" fallback={<PlateFallback doc={DOC} />}>
          <TouchLightPlate doc={DOC} cursor={cursor} level={level} tone={tone} reducedMotion={reducedMotion} />
        </StageView>
        <StageHud active={null} titles={[]} label="Relief plate / print at 1:1" title={DOC.meta.title} register={register} />
      </div>

      <section id="lab" className="world-lab" aria-labelledby="lab-title" tabIndex={-1}>
        <h2 id="lab-title">Try it: {DOC.meta.title}</h2>
        {!active ? (
          <button type="button" className="btn btn-primary" onClick={start} data-magnetic>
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
            <button type="button" className="btn btn-ghost" onClick={stop}>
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
