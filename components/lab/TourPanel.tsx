"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  buildTour,
  estimateWordMarks,
  wordAt,
  type SpeechMark,
  type TourStep,
} from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { keepPage, opening, useDevice } from "@/components/offline/device";
import { KeepButton } from "@/components/offline/KeepButton";
import {
  addressOf,
  askedTour,
  keptDoc,
  lacking,
  pageOf,
} from "@/components/offline/openable";
import { RemoveCopy, type Removal } from "@/components/offline/RemoveCopy";
import {
  AUDIO_CACHE,
  saveTour,
  stepAudio,
  tourKey,
  toursOf,
  type SavedTour,
} from "@/components/offline/tourCache";
import { tourRemoval } from "@/components/offline/tourOffline";
import { counted, spokenSize } from "@/components/offline/words";
import { useWorker } from "@/components/offline/worker";
import { useVoiceSettings } from "@/components/settings/voice";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { onMicStarting, onStopAllAudio } from "./audioBus";
import { printMath } from "./format";
import type { DocSource } from "./source";
import s from "./lab.module.css";

type Step = TourStep & { audioUrl: string | null; marksUrl?: string | null };
type Phase = "idle" | "loading" | "playing" | "paused";

interface Props {
  doc: TactileDoc;
  source: DocSource | null;
  /** Speak with the browser voice or screen reader and resolve when done. */
  speak: (text: string) => Promise<void>;
  /** A step about a place: the point cuts there. */
  onPlace: (at: [number, number] | null) => void;
  /** For "play the tour" by voice. */
  handle?: Ref<{ play: () => void }>;
}

/**
 * The guided tour (PLAN 5b). Amazon Polly narration step by step through `POST /api/tours`; a step
 * without audio, an unreachable narrator or a diagram the server cannot vouch for is read by the
 * browser voice, so the tour always plays. The spoken word sits on a pale ground with a short
 * underline (sentence highlight when there are no word timings); focus never moves with it.
 */
export function TourPanel({ doc, source, speak, onPlace, handle }: Props) {
  const settings = useVoiceSettings();
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [index, setIndex] = useState(-1);
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const [word, setWord] = useState<SpeechMark | null>(null);
  const [status, setStatus] = useState<RequestState>(IDLE);
  const [offline, setOffline] = useState<RequestState>(IDLE);
  const [removing, setRemoving] = useState<Removal | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<(() => void) | null>(null);
  const runRef = useRef(0);
  const stepsRef = useRef<Step[]>([]);
  const urls = useRef<string[]>([]);
  /** The narrator's last answer, so that saving what was just heard does not ask for it again. */
  const narration = useRef<{ key: string; steps: Step[] } | null>(null);
  const key =
    source && settings.narrator !== "system"
      ? tourKey(source, settings.voice, settings.style, settings.speed)
      : null;
  const device = useDevice();
  const worker = useWorker();
  const copy = device?.tours.find((t) => t.key === key);
  // Saved means that it opens with no connection. A browser that cannot keep pages can still keep the sound.
  const saved =
    !!device &&
    !!worker &&
    !!copy &&
    (worker === "cannot" || !lacking(copy, opening(device, worker).pages));

  // A new diagram ends the tour.
  useEffect(() => {
    const stopNow = () => {
      runRef.current++;
      audioRef.current?.pause();
    };
    stopNow();
    return stopNow;
  }, [doc]);
  useEffect(
    () => () => urls.current.forEach((u) => URL.revokeObjectURL(u)),
    [],
  );

  /** A saved copy's steps, with its sound as addresses the player can open. */
  async function stepsOf(tour: SavedTour): Promise<Step[]> {
    const cache = await caches.open(AUDIO_CACHE);
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    const out: Step[] = [];
    for (const st of tour.steps) {
      const blob = st.audioKey ? await stepAudio(cache, st.audioKey) : null;
      const url = blob ? URL.createObjectURL(blob) : null;
      if (url) urls.current.push(url);
      out.push({
        text: st.text,
        ...(st.at ? { at: st.at } : {}),
        audioUrl: url,
      });
    }
    return out;
  }

  /** The steps in the chosen voice, or null when the narrator cannot be reached. */
  async function narrated(): Promise<Step[] | null> {
    if (!key) return null;
    const res = await fetch("/api/tours", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source,
        voice: settings.voice,
        style: settings.style,
        speed: settings.speed,
      }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      steps?: Step[];
    } | null;
    if (!res?.ok || !body?.steps) return null;
    narration.current = { key, steps: body.steps };
    return body.steps;
  }

  /**
   * What plays: the saved tour that Offline opened this page for, else the narrator in the chosen voice,
   * else a saved copy in any voice, else the browser's own voice.
   */
  async function stepsToPlay(): Promise<{ steps: Step[]; note: string }> {
    const byBrowser = (note: string) => ({
      steps: buildTour(doc).map((st) => ({ ...st, audioUrl: null })),
      note,
    });
    const copies = source
      ? await Promise.resolve()
          .then(() => caches.open(AUDIO_CACHE))
          .then((cache) => toursOf(cache, source, key))
          .catch(() => [])
      : [];
    const asked = copies.find((t) => t.key === askedTour(location.search));
    const kept =
      asked ?? (key && (copies.find((t) => t.key === key) ?? copies[0]));
    if (!navigator.onLine)
      return kept
        ? {
            steps: await stepsOf(kept),
            note: "Your saved copy, with no connection.",
          }
        : byBrowser("No connection: read by your browser's voice.");
    if (asked)
      return {
        steps: await stepsOf(asked),
        note: `Your saved copy${asked.voice ? `, narrated by ${asked.voice}` : ""}.`,
      };
    if (!key)
      return byBrowser("Read by your browser's voice or screen reader.");
    const steps = await narrated();
    if (!steps)
      return kept
        ? {
            steps: await stepsOf(kept),
            note: "The narrator is not reachable, so your saved copy plays.",
          }
        : byBrowser(
            "The narrator is not available, so your browser's voice reads the tour.",
          );
    const missing = steps.filter((st) => !st.audioUrl).length;
    return {
      steps,
      note: missing
        ? `Narrated by ${settings.voice}. ${missing} step${missing > 1 ? "s use" : " uses"} your browser's voice.`
        : `Narrated by ${settings.voice}.`,
    };
  }

  async function play(url: string, step: Step, run: number): Promise<boolean> {
    const audio = (audioRef.current ??= new Audio());
    let marks: SpeechMark[] | null = null;
    if (step.marksUrl)
      marks =
        (await fetch(step.marksUrl)
          .then((r) => r.json() as Promise<SpeechMark[]>)
          .catch(() => null)) ?? null;
    return new Promise((resolve) => {
      let frame = 0;
      const tickWord = () => {
        if (runRef.current !== run) return;
        if (!marks && Number.isFinite(audio.duration))
          marks = estimateWordMarks(step.text, audio.duration * 1000);
        if (marks) setWord(wordAt(marks, audio.currentTime * 1000));
        frame = requestAnimationFrame(tickWord);
      };
      const done = (ok: boolean) => {
        cancelAnimationFrame(frame);
        endRef.current = null;
        setWord(null);
        resolve(ok);
      };
      endRef.current = () => done(true);
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      audio.src = url;
      audio.play().then(tickWord, () => done(false));
    });
  }

  async function playFrom(i: number, run: number) {
    const list = stepsRef.current;
    for (let k = i; k < list.length; k++) {
      if (runRef.current !== run) return;
      const step = list[k]!;
      setIndex(k);
      setWord(null);
      onPlace(step.at ?? null);
      const played = step.audioUrl
        ? await play(step.audioUrl, step, run)
        : false;
      if (!played && runRef.current === run) await speak(step.text);
      if (runRef.current !== run) return;
      await new Promise((r) => setTimeout(r, 350));
    }
    if (runRef.current === run) {
      setPhase("idle");
      setIndex(-1);
      onPlace(null);
    }
  }

  async function start() {
    const run = ++runRef.current;
    setPhase("loading");
    setStatus({ kind: "pending", label: "Preparing the tour" });
    const { steps: list, note } = await stepsToPlay();
    if (runRef.current !== run) return;
    stepsRef.current = list;
    setSteps(list);
    setStatus({ kind: "done", label: "Ready", detail: note });
    setPhase("playing");
    void playFrom(0, run);
  }

  function silence() {
    audioRef.current?.pause();
    // A step stopped part way ends its wait at once, so its loop can finish.
    endRef.current?.();
    if (typeof speechSynthesis !== "undefined") {
      speechSynthesis.resume();
      speechSynthesis.cancel();
    }
  }

  function jump(to: number) {
    const list = stepsRef.current;
    if (!list.length) return;
    const run = ++runRef.current;
    silence();
    setPhase("playing");
    void playFrom(Math.max(0, Math.min(list.length - 1, to)), run);
  }

  /**
   * Pause freezes the step where it is, word timing included, and Resume carries on from there
   * (Motion Guide, "Guided tour"): the narrator's audio or the browser voice is paused, not stopped.
   */
  function pause() {
    if (phase === "playing") {
      audioRef.current?.pause();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.pause();
      setPhase("paused");
    } else if (phase === "paused") {
      const audio = audioRef.current;
      if (audio && audio.src && !audio.ended && audio.currentTime > 0)
        void audio.play();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.resume();
      setPhase("playing");
    }
  }

  // A microphone starting pauses the tour; Stop all sound ends it (design plan, "Audio priority").
  const pauseRef = useRef(pause);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => {
    pauseRef.current = pause;
    stopRef.current = stop;
  });
  useEffect(() => {
    const offMic = onMicStarting(() => {
      if (phaseRef.current === "playing") pauseRef.current();
    });
    const offStop = onStopAllAudio(() => {
      if (phaseRef.current === "playing" || phaseRef.current === "paused")
        stopRef.current();
    });
    return () => {
      offMic();
      offStop();
    };
  }, []);

  function stop() {
    runRef.current++;
    silence();
    setPhase("idle");
    setIndex(-1);
    setWord(null);
    onPlace(null);
  }

  /** The tour on this device, with its sound and its diagram. Null when none of its steps has sound of its own. */
  async function keepTour(): Promise<SavedTour | null> {
    if (copy && keptDoc(copy)) return copy;
    if (!key || !source) return null;
    const list =
      narration.current?.key === key
        ? narration.current.steps
        : await narrated();
    if (!list) throw new Error("The narrator could not be reached.");
    if (!list.some((st) => st.audioUrl)) return null;
    return saveTour(
      await caches.open(AUDIO_CACHE),
      key,
      {
        title: doc.meta.title,
        href: addressOf(source),
        doc,
        source,
        voice: settings.voice,
      },
      list,
      (u) => fetch(u),
    );
  }

  async function saveOffline() {
    setOffline({
      kind: "pending",
      label: `Saving ${printMath(doc.meta.title)} for offline`,
    });
    try {
      const tour = await keepTour();
      if (!tour)
        return setOffline({
          kind: "empty",
          reason:
            "This tour is read by your browser's voice, which works offline already. There is nothing to save.",
        });
      // It is ready only once the page it opens on is here too.
      const opens = await keepPage(pageOf(tour));
      setOffline({
        kind: "done",
        label: "Saved",
        detail: `${counted(tour.steps.length, "step")}, ${spokenSize(tour.bytes)}. ${
          opens
            ? "It plays with no connection."
            : "Its page could not be kept, so with no connection it plays only while this page stays open."
        }`,
      });
    } catch (error) {
      // An address of the sound may have run out: the next try asks the narrator for new ones.
      narration.current = null;
      setOffline({
        kind: "error",
        message:
          `The tour could not be saved. ${error instanceof Error ? error.message : ""}`.trim(),
        fix: { href: "#tour-save", label: "Try again" },
      });
    }
  }

  const busy = phase === "playing" || phase === "paused";
  useImperativeHandle(handle, () => ({
    play: () => {
      if (!busy && phase !== "loading") void start();
    },
  }));
  const current = steps && index >= 0 ? steps[index] : null;

  return (
    <div className={s.toolContent}>
      <div className={s.row}>
        {!busy ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void start()}
            disabled={phase === "loading"}
          >
            <Icon name="play" />
            {phase === "loading" ? "Preparing the tour" : "Play guided tour"}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={pause}>
              <Icon name={phase === "paused" ? "play" : "pause"} />
              {phase === "paused" ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => jump(index - 1)}
              disabled={index <= 0}
            >
              Previous step
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => jump(index + 1)}
              disabled={!steps || index >= steps.length - 1}
            >
              Next step
            </button>
            <button type="button" className="btn btn-secondary" onClick={stop}>
              <Icon name="stop" />
              Stop tour
            </button>
          </>
        )}
      </div>
      <RequestStatus state={status} />
      {current && steps && (
        <div className={s.transcript}>
          <p className={s.stepCount}>
            Step {index + 1} of {steps.length}
          </p>
          <p className={s.stepText} data-sentence={!word || undefined}>
            {word ? (
              <>
                {current.text.slice(0, word.start)}
                <mark className={s.word}>
                  {current.text.slice(word.start, word.end)}
                </mark>
                {current.text.slice(word.end)}
              </>
            ) : (
              <mark className={s.sentence}>{current.text}</mark>
            )}
          </p>
        </div>
      )}
      {key && device && typeof caches !== "undefined" && !busy && (
        <p className={s.row}>
          <KeepButton
            id="tour-save"
            className="btn-link"
            busy={offline.kind === "pending" || phase === "loading"}
            needsInternet={!saved}
            onPress={() =>
              saved ? setRemoving(tourRemoval(copy)) : void saveOffline()
            }
          >
            {saved ? (
              "Remove the offline copy"
            ) : (
              <>
                <Icon name="download" />
                {offline.kind === "pending"
                  ? "Saving for offline"
                  : "Save this tour for offline"}
              </>
            )}
          </KeepButton>
        </p>
      )}
      <RequestStatus state={offline} />
      <RemoveCopy
        asked={removing}
        onKeep={() => setRemoving(null)}
        onRemoved={(result) => {
          setRemoving(null);
          setOffline(result);
        }}
      />
    </div>
  );
}
