"use client";

import { useSyncExternalStore } from "react";
import { AudioRenderer } from "@unseen/engine";
import { loadMemory } from "@/components/settings/memory";
import { loadVoiceSettings } from "@/components/settings/voice";
import { actionLabel } from "@/core/v2/voiceBrain";
import { PAGE_ONLY, describeAction, runAction, runBrainAction } from "./actions";
import { applyBrainEvent, brainContext } from "./brain";
import { ENDING_TEXT, listen, type Listening } from "./recognition";
import {
  FROM,
  askAssistant,
  understand,
  type Reply,
  type Understood,
} from "./understand";

/**
 * One conversation with Unseen at a time (PLAN 5b, "Speak"), for the whole site: the header's button,
 * the V key, the strip and "Ask by typing" in Settings all use it. It goes from asking for the
 * microphone, to listening, to working on it, to an answer that says who gave it.
 */
export interface SpeakState {
  open: boolean;
  phase: "idle" | "asking" | "listening" | "thinking";
  /** What was heard, as it is heard, or what was typed. */
  words: string;
  answer: {
    from: string;
    text: string;
    link?: { href: string; label: string };
  } | null;
  /** Goes up each time the learner asks to type, so the field takes focus each time. */
  typing: number;
}

const CLOSED: SpeakState = {
  open: false,
  phase: "idle",
  words: "",
  answer: null,
  typing: 0,
};
let state = CLOSED;
const listeners = new Set<() => void>();
const set = (next: Partial<SpeakState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const speakState = () => state;
export const useSpeak = () =>
  useSyncExternalStore(subscribe, speakState, () => CLOSED);

/** How the site opens pages and says things, given by the strip while it is on the page. */
interface Site {
  go: (href: string) => void;
  say: (text: string) => void;
}
let site: Site | null = null;
export function connect(next: Site): () => void {
  site = next;
  return () => {
    site = null;
    close();
  };
}

let microphone: Listening | null = null;
let turn = 0;
let said = "";
let audio: AudioRenderer | null = null;

/** Speak: start listening, or stop and use what was heard. Call it from a click or a key press. */
export function toggleListening(): void {
  if (microphone) return microphone.stop();
  audio ??= new AudioRenderer();
  void audio.start().catch(() => undefined);
  turn++;
  microphone = listen({
    language: loadVoiceSettings().speechLanguage,
    // A sound, not words, says the microphone is on and off: words would be heard by it.
    onLive: () => {
      audio?.play("listening");
      set({ phase: "listening" });
    },
    onWords: (words) => set({ words }),
    onEnd: (ending) => {
      const wasLive = state.phase === "listening";
      microphone = null;
      if (wasLive) audio?.play("heard");
      if (ending.kind === "heard") return void answer(ending.guesses);
      if (ending.kind === "stopped") return set({ phase: "idle", words: "" });
      finish({ from: FROM.none, text: ENDING_TEXT[ending.kind] }, true);
    },
  });
  if (!microphone) return type();
  set({ open: true, phase: "asking", words: "", answer: null });
}

/** Releasing a held V: stop, unless the browser is still asking for permission. */
export function release(): void {
  if (state.phase === "listening") microphone?.stop();
}

/** Open the strip with the field ready, for typing the same things. */
export const type = () =>
  set({ open: true, phase: "idle", typing: state.typing + 1 });

export function close(): void {
  microphone?.cancel();
  turn++;
  set({ ...CLOSED, typing: state.typing });
}

function finish(answer: NonNullable<SpeakState["answer"]>, aloud: boolean) {
  set({ phase: "idle", answer });
  if (!aloud) return;
  said = answer.text;
  site?.say(answer.text);
}

/** The curriculum builds every exact diagram as it loads, so it comes with the first request (ADR-051). */
async function lessons() {
  try {
    const { matchTopic, topicById } = await import("@unseen/curriculum");
    return {
      resolveTopic: (phrase: string) => {
        const t = matchTopic(phrase);
        return t ? { id: t.id, title: t.title } : null;
      },
      isTopic: (id: string) => Boolean(topicById(id)),
    };
  } catch {
    // No connection and not saved yet: commands still work, lessons cannot be found by name.
    return { resolveTopic: () => null, isTopic: () => false };
  }
}

const ask = async (body: Record<string, unknown>): Promise<Reply | null> => {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  return (
    res && {
      status: res.status,
      body: await res.json().catch(() => null),
      retryAfter: res.headers.get("retry-after"),
    }
  );
};

/** Answer what was heard (best guess first) or typed. A newer request replaces an older one. */
export async function answer(guesses: readonly string[]): Promise<void> {
  const me = ++turn;
  set({
    open: true,
    phase: "thinking",
    words: guesses[0] ?? "",
    answer: null,
  });
  const use = {
    ...(await lessons()),
    memory: loadMemory(),
    language: loadVoiceSettings().speechLanguage,
    ask,
    context: brainContext(),
  };
  let got = await understand(guesses, use);
  if (turn !== me) return;
  set({ words: got.words });
  if (got.brain) {
    const brain = got.brain;
    const spoken = await runBrainAction(brain, (href) => site?.go(href), location.pathname);
    if (turn !== me) return;
    applyBrainEvent({ type: "acted", label: actionLabel(brain) });
    // The page answered in its own words, so the strip only shows what was understood.
    return finish({ from: FROM[got.from], text: spoken || describeBrain(brain) }, spoken !== "");
  }
  let text = act(got);
  if (text === null && got.action?.kind === "askTutor") {
    // No diagram here to answer it: the assistant may still know ("what homework do I have").
    got = await askAssistant(got.words, use);
    if (turn !== me) return;
    text = act(got);
  }
  if (text === null && got.action?.kind === "repeat") text = said;
  const from = FROM[got.from];
  // The page answered in its own words, so the strip only shows what was understood.
  if (text === "" && got.action)
    return finish(
      {
        from,
        text: describeAction(got.action),
        ...(got.action.kind === "askTutor"
          ? { link: { href: "#ask-h", label: "See the answer" } }
          : {}),
      },
      false,
    );
  finish({ from, text: text || PAGE_ONLY }, true);
}

/** A brain action in a few words, for the strip. */
const describeBrain = (a: NonNullable<Understood["brain"]>) =>
  `${a.kind[0]!.toUpperCase()}${a.kind.slice(1)}: ${a.op.replace(/_/g, " ")}`;

/** Run what was understood: what to say, "" when the page said it, or null when nothing could do it. */
const act = ({ action, say }: Understood): string | null =>
  action
    ? runAction(action, (href) => site?.go(href), say)
    : (say ?? PAGE_ONLY);
