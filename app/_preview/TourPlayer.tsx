"use client";

import { useEffect, useRef, useState } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { buildTour, type TourStep } from "@unseen/engine";

/**
 * Guided audio tour player (F13). Plays Amazon Polly narration step by step; a step without
 * Polly audio (budget spent, offline, or a diagram the server cannot vouch for) is spoken with
 * the browser voice, so the tour always plays. Steps tied to a place call `onStep` with it, so the
 * page can move the sound cursor there and the student hears the voice and the place together.
 */

export type TourSource =
  | { kind: "preset"; id: string }
  | { kind: "library"; id: string }
  | { kind: "job"; id: string }
  | { kind: "equation"; equations: string[]; xRange?: [number, number]; yRange?: [number, number] };

type Step = TourStep & { audioUrl: string | null };

type Props = {
  doc: TactileDoc;
  /** Where the server can load this diagram from; null means browser voice only. */
  source: TourSource | null;
  /** Speak with the browser voice and resolve when done. */
  speak: (text: string) => Promise<void>;
  /** Called at each step with its place on the diagram, or null. */
  onStep?: (at: [number, number] | null) => void;
};

const VOICES = [
  ["Joanna", "Joanna (US, female)"],
  ["Matthew", "Matthew (US, male)"],
  ["Ruth", "Ruth (US, female)"],
  ["Stephen", "Stephen (US, male)"],
] as const;

export default function TourPlayer({ doc, source, speak, onStep }: Props) {
  const [voice, setVoice] = useState<string>("Joanna");
  const [speed, setSpeed] = useState<"normal" | "slow">("normal");
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [index, setIndex] = useState(-1);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [note, setNote] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);
  const stepsRef = useRef<Step[]>([]);

  // A new diagram ends the current tour.
  useEffect(() => {
    runRef.current++;
    audioRef.current?.pause();
    return () => {
      // runRef is a run counter, not a DOM node: bumping the live value is the point.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      runRef.current++;
      audioRef.current?.pause();
    };
  }, [doc]);

  async function fetchSteps(): Promise<Step[]> {
    const local = () => buildTour(doc).map((s) => ({ ...s, audioUrl: null }));
    if (!source) {
      setNote("This diagram is narrated with your browser's voice.");
      return local();
    }
    const res = await fetch("/api/tours", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source, voice, speed }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { steps?: Step[] } | null;
    if (!res?.ok || !body?.steps) {
      setNote("The narrator is not available right now, so your browser's voice reads the tour.");
      return local();
    }
    const missing = body.steps.filter((s) => !s.audioUrl).length;
    setNote(missing ? `Narrated by ${voice}. ${missing} step${missing > 1 ? "s use" : " uses"} your browser's voice.` : `Narrated by ${voice} (Amazon Polly).`);
    return body.steps;
  }

  /** Play from step i to the end, unless a newer run (stop, skip, new diagram) takes over. */
  async function playFrom(i: number, run: number) {
    const list = stepsRef.current;
    for (let k = i; k < list.length; k++) {
      if (runRef.current !== run) return;
      const step = list[k]!;
      setIndex(k);
      onStep?.(step.at ?? null);
      if (step.audioUrl) {
        const ok = await playAudio(step.audioUrl, run);
        if (!ok && runRef.current === run) await speak(step.text);
      } else await speak(step.text);
      if (runRef.current !== run) return;
      await new Promise((r) => setTimeout(r, 350));
    }
    if (runRef.current === run) {
      setState("idle");
      onStep?.(null);
    }
  }

  function playAudio(url: string, run: number): Promise<boolean> {
    return new Promise((resolve) => {
      const audio = (audioRef.current ??= new Audio());
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.src = url;
      audio.play().catch(() => resolve(false));
      // A newer run stops this one.
      const check = setInterval(() => {
        if (runRef.current !== run) {
          clearInterval(check);
          audio.pause();
          resolve(true);
        }
      }, 150);
      audio.addEventListener("ended", () => clearInterval(check), { once: true });
      audio.addEventListener("error", () => clearInterval(check), { once: true });
    });
  }

  async function start() {
    const run = ++runRef.current;
    setState("loading");
    const list = await fetchSteps();
    if (runRef.current !== run) return;
    stepsRef.current = list;
    setSteps(list);
    setState("playing");
    void playFrom(0, run);
  }

  function jump(to: number) {
    const list = stepsRef.current;
    if (!list.length) return;
    const k = Math.max(0, Math.min(list.length - 1, to));
    const run = ++runRef.current;
    audioRef.current?.pause();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setState("playing");
    void playFrom(k, run);
  }

  function pause() {
    if (state === "playing") {
      runRef.current++;
      audioRef.current?.pause();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      setState("paused");
    } else if (state === "paused") jump(index);
  }

  function stop() {
    runRef.current++;
    audioRef.current?.pause();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setState("idle");
    setIndex(-1);
    onStep?.(null);
  }

  const busy = state === "playing" || state === "paused";
  const current = steps && index >= 0 ? steps[index] : null;

  return (
    <section className="pv-export" aria-labelledby="tour-h">
      <h2 id="tour-h">Guided audio tour</h2>
      <p>A narrator walks through the diagram step by step. At each key point the sound cursor jumps there, so you hear where it is.</p>
      <p>
        <label>
          Voice{" "}
          <select value={voice} onChange={(e) => setVoice(e.target.value)} disabled={busy || state === "loading"}>
            {VOICES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>{" "}
        <label>
          Speed{" "}
          <select value={speed} onChange={(e) => setSpeed(e.target.value as "normal" | "slow")} disabled={busy || state === "loading"}>
            <option value="normal">Normal</option>
            <option value="slow">Slower</option>
          </select>
        </label>
      </p>
      <div className="pv-actions">
        {!busy ? (
          <button type="button" className="pv-btn pv-btn-primary" onClick={() => void start()} disabled={state === "loading"}>
            {state === "loading" ? "Preparing the tour" : "Play guided tour"}
          </button>
        ) : (
          <>
            <button type="button" className="pv-btn" onClick={() => jump(index - 1)} disabled={index <= 0}>
              Previous step
            </button>
            <button type="button" className="pv-btn pv-btn-primary" onClick={pause}>
              {state === "paused" ? "Resume" : "Pause"}
            </button>
            <button type="button" className="pv-btn" onClick={() => jump(index + 1)} disabled={!steps || index >= steps.length - 1}>
              Next step
            </button>
            <button type="button" className="pv-btn" onClick={stop}>
              Stop tour
            </button>
          </>
        )}
      </div>
      {current && steps && (
        <p>
          <strong>
            Step {index + 1} of {steps.length}:
          </strong>{" "}
          {current.text}
        </p>
      )}
      <p className="pv-caption" role="status">
        {note}
      </p>
    </section>
  );
}
