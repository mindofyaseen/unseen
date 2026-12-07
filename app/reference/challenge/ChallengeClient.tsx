"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { assertTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import {
  AudioRenderer,
  BlindfoldChallenge,
  DEFAULT_CHALLENGES,
  Haptics,
  KEY_BINDINGS,
  SpeechBridge,
  keyToAction,
  soundForScore,
  type ChallengeResult,
} from "@unseen/engine";
import SoundLegend from "../SoundLegend";

/**
 * Headless reference client for the Blindfold Challenge (F01, F22).
 * Deliberately plain: it proves the engine end to end. The 3D frontend builds the real experience
 * on the same engine calls.
 */

type Phase = "intro" | "playing" | "done";

const CHALLENGE_IDS = ["fixture-parabola", "fixture-sine-cosine"] as const;
const DOCS: Record<(typeof CHALLENGE_IDS)[number], TactileDoc> = {
  "fixture-parabola": assertTactileDoc(fixtures.parabola),
  "fixture-sine-cosine": assertTactileDoc(fixtures.sineCosine),
};

export default function ChallengeClient() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [diagramId, setDiagramId] = useState<(typeof CHALLENGE_IDS)[number]>("fixture-parabola");
  const [voice, setVoice] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<ChallengeResult | null>(null);

  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const challengeRef = useRef<BlindfoldChallenge | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const spec = DEFAULT_CHALLENGES[diagramId]!;

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const finish = useCallback(() => {
    const challenge = challengeRef.current;
    if (!challenge || challenge.finished || !challenge.started) return;
    stopTimer();
    const r = challenge.lock();
    audioRef.current?.silence();
    audioRef.current?.play(soundForScore(r.score));
    hapticsRef.current?.pulse({ kind: r.score >= 60 ? "success" : "lock", pan: 0 });
    speechRef.current?.say({ text: r.summary, priority: "assertive" });
    setResult(r);
    setPhase("done");
    // Fire and forget: the score shows even when the backend is asleep or offline.
    void fetch("/api/challenge/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        diagramId: r.diagramId,
        targetKind: r.target.kind,
        errorRatio: Math.min(2, r.errorRatio),
        score: r.score,
        durationMs: r.durationMs,
        usedHaptics: hapticsRef.current?.driver !== "none",
        inputKind: "keyboard",
      }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const start = useCallback(async () => {
    const audio = (audioRef.current ??= new AudioRenderer({ style: "precise" }));
    await audio.start();
    const speech = (speechRef.current ??= new SpeechBridge({
      mode: voice ? "voice" : "screen-reader",
      politeRegion: politeRef.current,
      assertiveRegion: assertiveRef.current,
    }));
    speech.setMode(voice ? "voice" : "screen-reader");
    const haptics = (hapticsRef.current ??= new Haptics());

    audio.detach();
    haptics.detach();
    speech.detach();
    const challenge = new BlindfoldChallenge(DOCS[diagramId], spec);
    challengeRef.current = challenge;
    audio.attach(challenge.explorer);
    haptics.attach(challenge.explorer);
    speech.attach(challenge.explorer);

    setResult(null);
    setPhase("playing");
    setSecondsLeft(spec.timeLimitSec);
    requestAnimationFrame(() => stageRef.current?.focus());
    // Prompt, a three tick countdown, then the start chord: the timer only runs after "go".
    await speech.speak(spec.prompt, "assertive");
    for (let i = 0; i < 3; i++) await audio.playAndWait("countdown");
    audio.play("go");
    challenge.start();

    stopTimer();
    const deadline = Date.now() + spec.timeLimitSec * 1000;
    let warned = false;
    timerRef.current = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 10 && !warned) {
        warned = true;
        audio.play("warning");
        speech.say({ text: "10 seconds left", priority: "polite" });
      }
      if (left === 0) {
        audio.play("time-up");
        finish();
      }
    }, 250);
  }, [diagramId, spec, voice, finish]);

  const getAudio = () => (audioRef.current ??= new AudioRenderer({ style: "precise" }));
  const speakLegend = (text: string) => {
    const speech = (speechRef.current ??= new SpeechBridge({
      mode: voice ? "voice" : "screen-reader",
      politeRegion: politeRef.current,
      assertiveRegion: assertiveRef.current,
    }));
    speech.setMode(voice ? "voice" : "screen-reader");
    return speech.speak(text);
  };

  useEffect(() => {
    if (phase !== "playing") return;
    const onKey = (e: KeyboardEvent) => {
      const challenge = challengeRef.current;
      if (!challenge?.started) return; // ignore keys during the countdown
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
        return;
      }
      const action = keyToAction(e, challenge.explorer.currentMode);
      if (!action) return;
      e.preventDefault();
      if (action.kind === "command") challenge.explorer.command(action.command);
      else if (action.kind === "lock") finish();
      else if (action.kind === "repeat") speechRef.current?.repeat();
      else if (action.kind === "help") speechRef.current?.say({ text: spec.prompt, priority: "assertive" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, finish, spec.prompt]);

  useEffect(
    () => () => {
      stopTimer();
      void audioRef.current?.close();
      speechRef.current?.detach();
      hapticsRef.current?.detach();
    },
    [],
  );

  return (
    <main id="main">
      {/* Live regions are always mounted so screen readers pick them up before the first message. */}
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />

      {phase !== "playing" && (
        <>
          <h1>Blindfold Challenge</h1>
          <p>
            The screen goes black. Using sound alone, find a point on a graph. Headphones work best: left and right tell you
            where you are along x, and pitch tells you how high the curve is.
          </p>

          <fieldset>
            <legend>Choose a challenge</legend>
            {CHALLENGE_IDS.map((id) => (
              <label key={id} style={{ display: "block" }}>
                <input type="radio" name="diagram" value={id} checked={diagramId === id} onChange={() => setDiagramId(id)} />{" "}
                {DOCS[id].meta.title} ({DEFAULT_CHALLENGES[id]!.timeLimitSec} seconds)
              </label>
            ))}
          </fieldset>

          <p>
            <label>
              <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Speak with the built-in
              voice (turn off if you use a screen reader)
            </label>
          </p>

          <p>
            <button type="button" onClick={() => void (audioRef.current ??= new AudioRenderer({ style: "precise" })).headphoneCheck()}>
              Test headphones (left, then right)
            </button>{" "}
            <button type="button" onClick={() => void start()}>
              {phase === "done" ? "Play again" : "Start blindfolded"}
            </button>
          </p>

          <SoundLegend getAudio={getAudio} speak={speakLegend} />

          {result && (
            <section aria-labelledby="result-heading">
              <h2 id="result-heading">Your result: {result.score} out of 100</h2>
              <p>{result.summary}</p>
              <p>Time: {(result.durationMs / 1000).toFixed(1)} seconds</p>
            </section>
          )}

          <details>
            <summary>Keyboard controls</summary>
            <ul>
              {KEY_BINDINGS.map((b) => (
                <li key={b.keys}>
                  <kbd>{b.keys}</kbd>: {b.action}
                </li>
              ))}
              <li>
                <kbd>Escape</kbd>: lock your guess now
              </li>
            </ul>
          </details>
        </>
      )}

      {phase === "playing" && (
        <div
          ref={stageRef}
          tabIndex={-1}
          role="application"
          aria-label={`Blindfold challenge in progress. ${spec.prompt}`}
          style={{ position: "fixed", inset: 0, background: "#000", color: "#000", outline: "none" }}
        >
          {/* Truly black. The countdown is for screen readers only and is announced at 10 seconds. */}
          <span className="sr-only">{secondsLeft} seconds left</span>
        </div>
      )}
    </main>
  );
}
