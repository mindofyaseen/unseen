"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  describeTrail,
  keyToAction,
  pathTones,
  sonifyFor,
  soundForScore,
  sweepSeconds,
  type ChallengeResult,
  type Command,
} from "@unseen/engine";
import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { roundKeys } from "@/components/access/keys";
import {
  onMicStarting,
  onStopAllAudio,
  stopAllAudio,
} from "@/components/lab/audioBus";
import { LabEngine, type LabState } from "@/components/lab/engine";
import { num } from "@/components/lab/format";
import { KeyField } from "@/components/lab/KeyField";
import { LabPlot } from "@/components/lab/LabPlot";
import { SoundGuide } from "@/components/lab/SoundPanels";
import { MovePad } from "@/components/lab/MovePad";
import { Tool } from "@/components/lab/Tool";
import { TouchSurface } from "@/components/lab/TouchSurface";
import { useFinger } from "@/components/lab/useFinger";
import { useInputs } from "@/components/lab/useInputs";
import { saveSoundProfile, useSoundProfile } from "@/components/settings/sound";
import { useVoiceSettings } from "@/components/settings/voice";
import { useVoiceActions } from "@/components/speak/actions";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { useShortcut, useShortcutsOn } from "@/components/ui/shortcuts";
import {
  curvesOf,
  gapOf,
  revealHint,
  searchOn,
  turnOf,
} from "@/scenes/lab/plot";
import { CHALLENGES, type Challenge } from "./challenges";
import s from "./challenge.module.css";

type Phase = "prepare" | "countdown" | "round";
type P2 = [number, number];

interface Reveal {
  result: ChallengeResult;
  curve: P2[];
}

interface Stats {
  runs: number;
  averageScore: number | null;
  perfectRuns: number;
}

const noop = () => () => {};
/** The challenge a reveal belongs to: choosing another one changes nothing on the plot. */
const playedOf = ({ result }: Reveal) =>
  CHALLENGES.find((c) => c.id === result.diagramId)!;
/** The kind of point this round asked for, as the learner hears it: a vertex is a top or a bottom. */
const kindOf = ({ result, curve }: Reveal) => turnOf(result.target, curve);
/** One thing to try next. */
const hintFor = (reveal: Reveal) =>
  revealHint(
    kindOf(reveal),
    reveal.result.guess,
    reveal.result.target.at,
    reveal.result.rating === "perfect",
  );
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Find by sound (PLAN 5b; the Blindfold Challenge's mechanics with the skill in the title). Prepare
 * (headphones, one of three challenges, the sound guide), then a round with the graph hidden: no
 * plot, no point, no title that gives the answer, not even in light mode, and an optional blackout.
 * Lock my guess reveals in order: the guess and score, the search path, the real curve, the target.
 */
export function ChallengeClient() {
  const polite = useRef<HTMLDivElement>(null);
  const assertive = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const roundRef = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<LabEngine | null>(null);
  const [phase, setPhase] = useState<Phase>("prepare");
  const [pick, setPick] = useState(CHALLENGES[0]!.id);
  const [blackout, setBlackout] = useState(false);
  const [dark, setDark] = useState(false);
  const [left, setLeft] = useState(0);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsState, setStatsState] = useState<RequestState>({
    kind: "pending",
    label: "Loading challenge stats",
  });
  const [ear, setEar] = useState<string | null>(null);
  const [startNote, setStartNote] = useState<RequestState>(IDLE);
  const profile = useSoundProfile();
  const settings = useVoiceSettings();
  const touched = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const revealRun = useRef(0);
  const challenge = CHALLENGES.find((c) => c.id === pick)!;
  /** From Start until the guess is locked nothing on the page shows the graph. */
  const hidden = phase !== "prepare";
  const curves = curvesOf(challenge.doc);
  const inputs = useInputs();
  const letters = useShortcutsOn();

  useEffect(() => {
    const e = new LabEngine(
      { polite: polite.current, assertive: assertive.current },
      false,
    );
    setEngine(e);
    return () => {
      e.dispose();
      if (timer.current) clearInterval(timer.current);
    };
  }, []);
  const state: LabState | null = useSyncExternalStore(
    engine?.subscribe ?? noop,
    () => engine?.state ?? null,
    () => null,
  );
  useEffect(
    () => engine?.setVoice(settings.selfVoicing),
    [engine, settings.selfVoicing],
  );
  // The reveal is one thing that plays: Stop, Stop all sound and a microphone end all of it.
  useEffect(() => {
    const quiet = () => {
      revealRun.current++;
      setRevealing(false);
      engine?.sound().silence();
    };
    const offs = [onStopAllAudio(quiet), onMicStarting(quiet)];
    return () => offs.forEach((off) => off());
  }, [engine]);

  async function loadStats() {
    const res = await fetch("/api/challenge/runs").catch(() => null);
    const body = (await res?.json().catch(() => null)) as Stats | null;
    if (res?.ok && body) {
      setStats(body);
      setStatsState(IDLE);
    } else
      setStatsState(
        stats
          ? { kind: "stale", note: "The latest numbers could not be loaded." }
          : {
              kind: "empty",
              reason:
                "Challenge stats are not available right now. Your own score is still shown after each round.",
            },
      );
  }
  useEffect(() => {
    let live = true;
    void fetch("/api/challenge/runs")
      .then((r) =>
        r.ok ? (r.json() as Promise<Stats>) : Promise.reject(new Error()),
      )
      .then((b) => {
        if (!live) return;
        setStats(b);
        setStatsState(IDLE);
      })
      .catch(
        () =>
          live &&
          setStatsState({
            kind: "empty",
            reason:
              "Challenge stats are not available right now. Your own score is still shown after each round.",
          }),
      );
    return () => {
      live = false;
    };
  }, []);

  async function ears(pan: -1 | 0 | 1) {
    if (!engine) return;
    const audio = engine.sound("precise");
    await audio.start();
    audio.play("confirm", pan);
    setEar(
      pan < 0
        ? "Left: you should hear it in your left ear."
        : pan > 0
          ? "Right: you should hear it in your right ear."
          : "Centre: you should hear it in both ears.",
    );
  }

  function stopTimer() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }

  /** Begin a round with the chosen challenge, or again with the one just played. */
  async function start(next: Challenge = challenge) {
    if (!engine) return;
    revealRun.current++;
    touched.current = false;
    setPick(next.id);
    setReveal(null);
    setRevealing(false);
    await engine.start(next.doc, {
      challenge: next.spec,
      profile,
      style: "precise",
      voice: settings.selfVoicing,
      haptics: true,
    });
    // This round: one that was stopped during its countdown must not begin another.
    const round = engine.challenge;
    // Find by sound needs sound: without it the round does not begin, and the page says why.
    if (!(await engine.soundReady())) {
      engine.stop();
      setStartNote({
        kind: "error",
        message:
          "Sound could not start on this device. Check the volume or headphones, then press Start again.",
      });
      return;
    }
    setStartNote(IDLE);
    setPhase("countdown");
    setDark(blackout);
    // The prompt, three ticks, then "go": the clock starts only after it.
    await engine.speak(next.spec.prompt, "assertive");
    const audio = engine.sound("precise");
    for (let i = 0; i < 3 && engine.challenge === round; i++)
      await audio.playAndWait("countdown");
    if (!round || engine.challenge !== round) return;
    audio.play("go");
    round.start();
    setPhase("round");
    const deadline = Date.now() + next.spec.timeLimitSec * 1000;
    let warned = false;
    setLeft(next.spec.timeLimitSec);
    stopTimer();
    timer.current = setInterval(() => {
      const l = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(l);
      if (l === 10 && !warned) {
        warned = true;
        audio.play("warning");
        engine.say("10 seconds left");
      }
      if (l === 0) {
        audio.play("time-up");
        lock();
      }
    }, 250);
  }

  /** Stop the round without a score. */
  function abandon() {
    stopTimer();
    engine?.stop();
    setDark(false);
    setPhase("prepare");
    engine?.say("Round stopped. No score was kept.", "assertive");
    focusSoon(() => playRef.current);
  }

  function lock() {
    const run = engine?.challenge;
    if (!engine || !run || !run.started || run.finished) return;
    stopTimer();
    const r = run.lock();
    const found = { result: r, curve: run.targetCurve() };
    engine.sound().play(soundForScore(r.score));
    engine.stop();
    setDark(false);
    setPhase("prepare");
    setReveal(found);
    void playReveal(found);
    // Fire and forget: the score shows even when the server is asleep or offline.
    void fetch("/api/challenge/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        diagramId: r.diagramId,
        targetKind: r.target.kind,
        errorRatio: Math.min(2, r.errorRatio),
        score: r.score,
        durationMs: r.durationMs,
        usedHaptics: engine.hapticsAvailable,
        inputKind: touched.current ? "touch" : "keyboard",
      }),
      keepalive: true,
    })
      .then((res) => {
        if (res.ok) void loadStats();
      })
      .catch(() => {});
  }

  /**
   * The reveal as sound, in the order the plot draws it (the plot's own timing follows the Frame
   * Atlas): your path, the real curve, then the summary and one thing to try next.
   */
  async function playReveal(found: Reveal) {
    const { result: r, curve } = found;
    const me = ++revealRun.current;
    const live = () => revealRun.current === me;
    if (!engine) return;
    setRevealing(true);
    const audio = engine.sound("precise");
    const cfg = sonifyFor(profile);
    const { space } = playedOf(found).doc;
    await wait(500);
    if (live())
      await engine.speak(
        `Here is your path. ${describeTrail(r.trail)}`,
        "assertive",
      );
    if (live())
      await audio.playPath(
        pathTones(r.trail, space, cfg),
        sweepSeconds(Math.min(5, Math.max(1.5, r.trail.length / 40)), profile),
        "triangle",
      );
    if (live()) await engine.speak("Here is the real curve.", "assertive");
    if (live())
      await audio.playPath(
        pathTones(curve, space, cfg),
        sweepSeconds(2.5, profile),
      );
    if (live())
      await engine.speak(
        `Score ${r.score} out of 100. ${r.summary} ${hintFor(found)} Press R to hear the reveal again.`,
        "assertive",
      );
    if (live()) setRevealing(false);
  }

  // Keys during the round go through the challenge, which refuses the moves that give the answer away.
  useEffect(() => {
    if (!hidden || !engine) return;
    const onKey = (e: KeyboardEvent) => {
      const run = engine.challenge;
      if (!run) return;
      const at = e.target as HTMLElement | null;
      if (
        at?.closest("button, input, select, textarea, a") &&
        (e.key === " " || e.key === "Enter")
      )
        return;
      // Single letters can be turned off: then they work only in the field that has the focus.
      if (
        e.key.length === 1 &&
        e.key !== " " &&
        !letters &&
        at !== field.current
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        abandon();
        return;
      }
      const action = keyToAction(e, run.explorer.currentMode);
      if (!action) return;
      e.preventDefault();
      if (!run.started) return;
      if (action.kind === "command") engine.run(action.command);
      else if (action.kind === "lock") lock();
      else if (action.kind === "repeat") engine.repeat();
      else if (action.kind === "help")
        engine.say(challenge.spec.prompt, "assertive");
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  /** After the round: the reveal again, without changing the score. */
  function replay() {
    if (!reveal) return false;
    engine?.sound().silence();
    void playReveal(reveal);
    return true;
  }
  useShortcut("r", replay);
  // By voice: the challenge itself refuses the moves that give the answer away.
  useVoiceActions((a) => {
    if (a.kind === "repeat") return replay();
    if (a.kind === "stop" && hidden) abandon();
    else if (a.kind === "lock" && phase === "round") lock();
    else if (a.kind === "command" && phase === "round") engine?.run(a.command);
    else return false;
    return true;
  });

  // The score has the focus. On a phone the plot is above it: both are brought onto the screen together.
  useEffect(() => {
    if (!reveal) return;
    resultRef.current?.focus({ preventScroll: true });
    figureRef.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);
  // The plot leaves and the focus goes with the learner: into the field the keys work in, or onto the
  // round's heading where there is no keyboard. In a blackout the dark is that field.
  useEffect(() => {
    if (!hidden) return;
    const to = inputs.keys || dark ? field.current : roundRef.current;
    to?.focus({ preventScroll: true });
    to?.scrollIntoView({ block: "nearest" });
  }, [hidden, dark, inputs.keys]);

  const r = reveal?.result;
  const run = (cmd: Command) => engine?.run(cmd) ?? false;
  const touch = () => void (touched.current = true);
  const finger = useFinger({
    space: challenge.doc.space,
    run,
    mode: state?.mode ?? "trace",
    on: phase === "round",
    onTouch: touch,
  });
  const keysLine = `Arrow keys move.${curves > 1 ? " Up and down switch curves." : ""} W says where you are. Space locks your guess.`;
  const shown = reveal ? playedOf(reveal) : challenge;
  const search = reveal && searchOn(shown.doc, reveal.result.trail);
  const howInTheDark = !inputs.touch
    ? "Use the arrow keys."
    : `Move a finger across the dark${inputs.keys ? " or use the arrow keys" : ""}.`;

  return (
    <main id="main" className={s.main}>
      <div ref={polite} className="sr-only" aria-live="polite" />
      <div ref={assertive} className="sr-only" aria-live="assertive" />
      <p className={s.eyebrow}>{PAGES.learn.title}</p>
      <h1 className={s.title}>{PAGES.challenge.title}</h1>
      <p className={s.lede}>
        The graph is hidden. Can you find a point on it by ear?
      </p>

      <div className={s.layout}>
        <div ref={figureRef} className={s.figure}>
          <LabPlot
            doc={shown.doc}
            params={EMPTY}
            point={null}
            hidden={hidden}
            label={
              hidden
                ? "Graph hidden during the round."
                : reveal
                  ? "Your guess, your search path, the real curve and the target."
                  : `${shown.kind}.`
            }
            marks={
              r && reveal && search
                ? {
                    guess: r.guess,
                    search,
                    curve: reveal.curve,
                    target: {
                      at: r.target.at,
                      label: `Gap ${num(gapOf(r.guess, r.target.at))}`,
                      top: kindOf(reveal) === "max",
                    },
                  }
                : {}
            }
            hiddenNote={
              <p>
                <strong>Graph hidden.</strong> Listen: pitch is height, left and
                right is x.
              </p>
            }
          />
          {reveal && (
            <ul className={s.legend} aria-label="Key">
              <li>
                <span className={s.keyDiamond} aria-hidden="true" />
                Your guess
              </li>
              {!!search?.parts.length && (
                <li>
                  <span className={s.keyDash} aria-hidden="true" />
                  Your search path
                </li>
              )}
              <li>
                <span className={s.keyLine} aria-hidden="true" />
                The real curve
              </li>
              <li>
                <span className={s.keyRing} aria-hidden="true" />
                The target
              </li>
            </ul>
          )}
        </div>

        <div className={s.side}>
          {r && reveal && (
            <section className={s.result} aria-labelledby="result-h">
              <h2
                id="result-h"
                ref={resultRef}
                tabIndex={-1}
                className={s.score}
              >
                {r.score} out of 100
              </h2>
              <p>{r.summary}</p>
              <p className={s.hint}>{hintFor(reveal)}</p>
              <p className={s.meaning}>
                {describeTrail(r.trail)} Time:{" "}
                {(r.durationMs / 1000).toFixed(1)} seconds.
              </p>
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    revealing ? stopAllAudio() : void playReveal(reveal)
                  }
                >
                  <Icon name={revealing ? "stop" : "sound"} />
                  {revealing
                    ? "Stop the reveal"
                    : `Hear the reveal again${letters ? " (R)" : ""}`}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void start(shown)}
                >
                  <Icon name="play" />
                  Play again
                </button>
              </p>
            </section>
          )}

          {!hidden && (
            <>
              <section className={s.block} aria-labelledby="ears-h">
                <h2 id="ears-h" className={s.sub}>
                  Headphones
                </h2>
                <p className={s.meaning}>
                  Left and right tell you where you are along x. Hear each sound
                  in the matching ear.
                </p>
                <div className={s.row}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void ears(-1)}
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void ears(0)}
                  >
                    Centre
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void ears(1)}
                  >
                    Right
                  </button>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => {
                      saveSoundProfile({ stereo: "mono" });
                      setEar(
                        "Mono: every point plays in both ears. Where am I says your position.",
                      );
                    }}
                  >
                    {profile.stereo === "mono"
                      ? "Mono is on"
                      : "Continue in mono"}
                  </button>
                </div>
                {ear && <p className={s.meaning}>{ear}</p>}
              </section>

              <fieldset className={s.choose}>
                <legend className={s.sub}>Choose a challenge</legend>
                {CHALLENGES.map((c, i) => (
                  <label
                    key={c.id}
                    className={s.card}
                    data-picked={pick === c.id || undefined}
                  >
                    <input
                      type="radio"
                      name="challenge"
                      value={c.id}
                      checked={pick === c.id}
                      onChange={() => setPick(c.id)}
                    />
                    <span className={s.cardText}>
                      <strong>
                        {i + 1}. Find {c.find}
                      </strong>
                      <span>
                        {c.kind}. {c.spec.timeLimitSec} seconds.
                      </span>
                    </span>
                  </label>
                ))}
                <p className={s.meaning}>
                  Scored out of 100: the closer your guess is to the target, the
                  higher. Key points are not announced and cannot be jumped to.
                </p>
              </fieldset>

              <label className={s.option}>
                <input
                  type="checkbox"
                  checked={blackout}
                  onChange={(e) => setBlackout(e.target.checked)}
                />
                <span>Black out the whole screen during the round</span>
              </label>
              <p className={s.row}>
                <button
                  ref={playRef}
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void start()}
                  disabled={!engine}
                >
                  <Icon name="play" />
                  Start with the graph hidden
                </button>
              </p>
              <RequestStatus state={startNote} />
            </>
          )}

          {hidden && (
            <section className={s.block} aria-labelledby="round-h">
              <h2 id="round-h" ref={roundRef} tabIndex={-1} className={s.sub}>
                {phase === "countdown" ? "Get ready" : `Find ${challenge.find}`}
              </h2>
              <p className={s.meaning}>
                {inputs.keys
                  ? keysLine
                  : "Move with the buttons. Where am I says your position. Lock my guess when you are there."}
              </p>
              {!dark && (
                <KeyField
                  ref={field}
                  label={`Hidden graph. ${keysLine} Escape stops.`}
                >
                  Keys work here. Esc to stop.
                </KeyField>
              )}
              <p className={`${s.time} mono`} aria-hidden="true">
                {phase === "round" ? `${left} s left` : "Listen"}
              </p>
              {inputs.touch && (
                <TouchSurface
                  doc={challenge.doc}
                  run={run}
                  mode={state?.mode ?? "trace"}
                  active={phase === "round"}
                  onTouch={touch}
                />
              )}
              <MovePad
                run={run}
                active={phase === "round"}
                mode={state?.mode ?? "trace"}
                curves={curves}
                keyPoints={false}
                onPress={touch}
              />
              <p className={s.lockRow}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={phase !== "round"}
                  onClick={lock}
                >
                  Lock my guess
                </button>
              </p>
              <p className={s.row}>
                <button type="button" className="btn-link" onClick={abandon}>
                  Stop without a score
                </button>
                {blackout && (
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => setDark((d) => !d)}
                  >
                    {dark ? "Show screen" : "Black out again"}
                  </button>
                )}
              </p>
            </section>
          )}

          {!hidden && engine && (
            <Tool id="guide" title="Sound guide" hint="What each sound means">
              <SoundGuide engine={engine} />
            </Tool>
          )}

          {inputs.keys && (
            <details className={s.keys}>
              <summary>Keys</summary>
              <ul>
                {roundKeys(letters, curves).map((k) => (
                  <li key={k.keys}>
                    <kbd>{k.keys}</kbd>: {k.does}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <section className={s.block} aria-labelledby="stats-h">
            <h2 id="stats-h" className={s.sub}>
              Challenge stats
            </h2>
            {stats && (
              <dl className={s.stats}>
                <div>
                  <dt>Rounds played</dt>
                  <dd className="mono">{stats.runs}</dd>
                </div>
                <div>
                  <dt>Average score</dt>
                  <dd className="mono">
                    {stats.averageScore === null
                      ? "None yet"
                      : Math.round(stats.averageScore)}
                  </dd>
                </div>
                <div>
                  <dt>Perfect rounds</dt>
                  <dd className="mono">{stats.perfectRuns}</dd>
                </div>
              </dl>
            )}
            <RequestStatus state={statsState} />
          </section>
        </div>
      </div>

      {/* Blackout: the dark itself is the instrument, for the keys and for a finger. Under it only what
          the round needs; nothing on it reveals the answer. */}
      {dark && hidden && (
        <div
          className={s.blackout}
          role="dialog"
          aria-modal="true"
          aria-label="Blackout"
        >
          <KeyField
            {...finger}
            ref={field}
            className={s.blackField}
            label={`Hidden graph. ${inputs.keys ? `${keysLine} Escape stops.` : howInTheDark}`}
          >
            {phase === "countdown"
              ? "Get ready"
              : `Find ${challenge.find}. ${howInTheDark}`}
          </KeyField>
          <div className={s.blackRow}>
            <button
              type="button"
              className={s.blackBtn}
              disabled={phase !== "round"}
              onClick={lock}
            >
              Lock my guess
            </button>
            {curves > 1 && (
              <button
                type="button"
                className={s.blackBtn}
                disabled={phase !== "round"}
                onClick={() => run({ type: "nextElement" })}
              >
                Next curve
              </button>
            )}
            <button
              type="button"
              className={s.blackBtn}
              onClick={() => setDark(false)}
            >
              Show screen
            </button>
            <button type="button" className={s.blackBtn} onClick={abandon}>
              Stop
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

const EMPTY: Readonly<Record<string, number>> = {};
