"use client";

import { useSyncExternalStore } from "react";
import { SPEECH_LANGUAGES, type SpeechLanguage } from "@unseen/engine";
import { micStarting } from "@/components/lab/audioBus";

/**
 * The browser's own speech recognition, in one place: the Speak button, a question to the tutor and
 * Learn's search all listen through it. It listens only when asked, one at a time, shows the words as
 * they are heard and always says how it ended. Leaving the window stops it. Unseen never records or
 * sends the sound; the browser may use its maker's service to turn it into words.
 */

/** How listening ended. `heard` carries the best guess first. */
export type Ending =
  | { kind: "heard"; guesses: string[] }
  | { kind: "silent" }
  | { kind: "stopped" }
  | { kind: "blocked" }
  | { kind: "no-microphone" }
  | { kind: "no-connection" };

/** What to tell the learner when nothing was heard. Typing always stays possible. */
export const ENDING_TEXT: Record<
  Exclude<Ending["kind"], "heard" | "stopped">,
  string
> = {
  silent: "I did not hear anything. Try again, or type it.",
  blocked:
    "The microphone is blocked for this site. Allow it in the browser's site settings, or type it.",
  "no-microphone": "No microphone was found. Connect one, or type it.",
  "no-connection":
    "This browser needs a connection to turn speech into words. Type it instead.",
};

interface Alternatives extends ArrayLike<{ transcript: string }> {
  isFinal?: boolean;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onaudiostart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<Alternatives> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Maker = new () => Recognition;

const maker = (): Maker | null => {
  const w = globalThis as {
    SpeechRecognition?: Maker;
    webkitSpeechRecognition?: Maker;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const never = () => () => {};

/** Whether this browser can listen: null while the server renders, so nothing is promised too early. */
export const useCanListen = (): boolean | null =>
  useSyncExternalStore<boolean | null>(
    never,
    () => maker() !== null,
    () => null,
  );

/**
 * The language the microphone listens for. Commands, the lesson search and the tutor understand
 * English and Urdu (ADR-059), so that can differ from the language Unseen speaks.
 */
export const listensFor = (speech: SpeechLanguage) =>
  SPEECH_LANGUAGES.find((l) => l.id === (speech === "ur" ? "ur" : "en"))!;

export interface Listening {
  /** Stop capturing and use what was heard. */
  stop(): void;
  /** Stop capturing and forget it. */
  cancel(): void;
}

let current: Listening | null = null;

/** Start listening from a click or key press. Null when this browser cannot listen. */
export function listen({
  language,
  onLive,
  onWords,
  onEnd,
}: {
  language: SpeechLanguage;
  /** The microphone is really on: before this the browser may still be asking for permission. */
  onLive: () => void;
  /** The words so far, as they are heard. */
  onWords: (words: string) => void;
  onEnd: (ending: Ending) => void;
}): Listening | null {
  const Recognizer = maker();
  if (!Recognizer) return null;
  current?.cancel();
  // Whatever is speaking stops first, so the app never hears itself.
  micStarting();

  const rec = new Recognizer();
  rec.lang = listensFor(language).bcp47;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  let live = false;
  let cancelled = false;
  let error = "";
  let guesses: string[] = [];

  const leaving = () => {
    if (document.visibilityState === "hidden" || (live && !document.hasFocus()))
      session.cancel();
  };
  const session: Listening = {
    stop: () => rec.stop(),
    cancel: () => {
      cancelled = true;
      rec.abort();
    },
  };
  rec.onaudiostart = () => {
    live = true;
    onLive();
  };
  rec.onresult = ({ results }) => {
    const parts = Array.from(results);
    // One phrase keeps its other guesses; several phrases are read as one sentence.
    guesses = (
      parts.length === 1
        ? Array.from(parts[0]!, (a) => a.transcript)
        : [parts.map((p) => p[0]?.transcript ?? "").join(" ")]
    )
      .map((g) => g.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (guesses[0]) onWords(guesses[0]);
  };
  rec.onerror = (e) => (error = e.error ?? "");
  rec.onend = () => {
    window.removeEventListener("blur", leaving);
    document.removeEventListener("visibilitychange", leaving);
    if (current === session) current = null;
    onEnd(
      cancelled
        ? { kind: "stopped" }
        : /not-allowed/.test(error)
          ? { kind: "blocked" }
          : error === "audio-capture"
            ? { kind: "no-microphone" }
            : error === "network"
              ? { kind: "no-connection" }
              : guesses.length
                ? { kind: "heard", guesses }
                : { kind: "silent" },
    );
  };
  window.addEventListener("blur", leaving);
  document.addEventListener("visibilitychange", leaving);
  current = session;
  rec.start();
  return session;
}
