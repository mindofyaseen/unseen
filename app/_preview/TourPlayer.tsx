"use client";

import { useEffect, useRef, useState } from "react";
import { useVoiceActions } from "./VoiceControl";
import type { TactileDoc } from "@unseen/tactile-schema";
import { STYLES, buildTour, findVoice, type TourStep } from "@unseen/engine";
import { useVoiceSettings } from "./voiceSettings";
import { AUDIO_CACHE, loadTour, removeTour, saveTour, spokenSize, stepAudio, tourKey } from "@/components/offline/tourCache";

/**
 * Guided audio tour player (F13). Plays Amazon Polly narration step by step; a step without
 * Polly audio (budget spent, offline, or a diagram the server cannot vouch for) is spoken with
 * the browser voice, so the tour always plays. Steps tied to a place call `onStep` with it, so the
 * page can move the sound cursor there and the student hears the voice and the place together.
 */

export type TourSource =
  | { kind: "preset"; id: string }
  | { kind: "topic"; id: string }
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

export default function TourPlayer({ doc, source, speak, onStep }: Props) {
  const [settings] = useVoiceSettings();
  const voice = settings.voice;
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [index, setIndex] = useState(-1);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [note, setNote] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);
  const stepsRef = useRef<Step[]>([]);
  // Saved for offline (F26): whether this tour in this voice is in the browser, and the object URLs to free.
  const [saved, setSaved] = useState<"unknown" | "no" | "saving" | "yes">("unknown");
  const objectUrls = useRef<string[]>([]);
  const key = source && settings.narrator !== "system" ? tourKey(source, voice, settings.style, settings.speed) : null;
  const canCache = typeof caches !== "undefined";

  useEffect(() => {
    let live = true;
    if (!key || !canCache) return;
    void caches
      .open(AUDIO_CACHE)
      .then((c) => loadTour(c, key))
      .then((t) => live && setSaved(t ? "yes" : "no"))
      .catch(() => live && setSaved("no"));
    return () => {
      live = false;
    };
  }, [key, canCache]);
  useEffect(() => () => objectUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** The saved copy of this tour with playable audio, or null. */
  async function savedSteps(): Promise<Step[] | null> {
    if (!key || !canCache) return null;
    const cache = await caches.open(AUDIO_CACHE);
    const tour = await loadTour(cache, key).catch(() => null);
    if (!tour) return null;
    objectUrls.current.forEach((u) => URL.revokeObjectURL(u));
    objectUrls.current = [];
    const out: Step[] = [];
    for (const st of tour.steps) {
      const blob = st.audioKey ? await stepAudio(cache, st.audioKey) : null;
      const url = blob ? URL.createObjectURL(blob) : null;
      if (url) objectUrls.current.push(url);
      out.push({ text: st.text, ...(st.at ? { at: st.at } : {}), audioUrl: url });
    }
    return out;
  }

  async function saveOffline() {
    const list = stepsRef.current.length ? stepsRef.current : await fetchSteps();
    if (!key || !canCache || !list.some((st) => st.audioUrl)) {
      setNote("This tour has no narrator audio to save. It is read by your browser's voice, which works offline anyway.");
      return;
    }
    setSaved("saving");
    setNote("Saving the tour for offline listening.");
    try {
      const cache = await caches.open(AUDIO_CACHE);
      const tour = await saveTour(cache, key, doc.meta.title, list, (u) => fetch(u));
      setSaved("yes");
      setNote(`Saved for offline listening: ${tour.steps.length} steps, ${spokenSize(tour.bytes)}. It plays with no connection.`);
    } catch (error) {
      if (key && canCache) await caches.open(AUDIO_CACHE).then((c) => removeTour(c, key)).catch(() => {});
      setSaved("no");
      setNote(`The tour could not be saved. ${error instanceof Error ? error.message : ""}`.trim());
    }
  }

  async function removeOffline() {
    if (!key || !canCache) return;
    await caches.open(AUDIO_CACHE).then((c) => removeTour(c, key));
    setSaved("no");
    setNote("The saved copy of this tour is removed.");
  }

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
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const offline = await savedSteps();
      if (offline) {
        setNote(`Playing your saved copy of this tour, narrated by ${voice}.`);
        return offline;
      }
    }
    if (!source || settings.narrator === "system") {
      setNote("This diagram is narrated with your browser's voice.");
      return local();
    }
    const res = await fetch("/api/tours", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source, voice, style: settings.style, speed: settings.speed }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { steps?: Step[] } | null;
    if (!res?.ok || !body?.steps) {
      const offline = await savedSteps();
      if (offline) {
        setNote(`The narrator is not reachable, so your saved copy of this tour plays.`);
        return offline;
      }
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

  // Voice commands (ADR-022): "play the tour" and "stop".
  useVoiceActions((action) => {
    if (action.kind === "playTour") {
      if (state !== "loading") void start();
      return true;
    }
    if (action.kind === "stop" && busy) {
      stop();
      return true;
    }
    return false;
  });
  const current = steps && index >= 0 ? steps[index] : null;

  return (
    <section className="pv-export" aria-labelledby="tour-h">
      <h2 id="tour-h">Guided audio tour</h2>
      <p>A narrator walks through the diagram step by step. At each key point the sound cursor jumps there, so you hear where it is.</p>
      <p className="pv-caption">
        Narrator: {settings.narrator === "system" ? "your own screen reader or browser voice" : `${voice}, ${findVoice(voice)?.accentLabel ?? ""}, ${(STYLES.find((x) => x.id === settings.style)?.label ?? "Natural").toLowerCase()} style`}.{" "}
        <a href="/reference/voice">Change the voice</a>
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
      {key && canCache && saved !== "unknown" && !busy && (
        <div className="pv-actions">
          {saved === "yes" ? (
            <button type="button" className="pv-btn" onClick={() => void removeOffline()}>
              Remove the offline copy
            </button>
          ) : (
            <button type="button" className="pv-btn" onClick={() => void saveOffline()} disabled={saved === "saving" || state === "loading"}>
              {saved === "saving" ? "Saving for offline" : "Save this tour for offline"}
            </button>
          )}
        </div>
      )}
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
