"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { VOICE_HELP, VOICE_HELP_URDU, VOICE_ROUTES, SPEECH_LANGUAGES, languageOfChange, speechFor, speechVoice, applySoundChange, applyVoiceChange, buildDoc, describeSoundProfile, confirmAction, isVoiceAction, memoryIntent, parseVoiceCommand, type VoiceAction } from "@unseen/engine";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "../reference/localDoc";
import { loadMemory } from "./assistantMemory";
import { loadSoundProfile, saveSoundProfile } from "./soundProfile";
import { playUrl, saveVoiceSettings, useVoiceSettings } from "./voiceSettings";

/**
 * Voice control and self-voicing (ADR-022). Temporary preview UI; the 3D frontend keeps the contract:
 * - Push to talk: the "Speak a command" button, or the V key outside text fields. The browser's
 *   speech recognition gives text; `parseVoiceCommand` maps it, and unknown phrases go to the
 *   personal assistant, `POST /api/assistant` (ADR-028), with the recent lessons from this browser
 *   (ADR-030). Either way the result is a spoken reply and at most one whitelisted `VoiceAction`.
 * - "Speak slower" and "use a male voice" (`setVoice`) change the voice settings here, and "lower the
 *   pitch", "mono" or "play curves slower" (`setSound`) change the personal sound profile.
 * - "Study grade 11 hyperbola" opens a curriculum lesson (F39): `openTopic` goes to
 *   the topic page `/learn/<id>` (study, the relief plate and graded practice), and only ids the
 *   curriculum knows are accepted.
 * - The action is sent as a cancelable `unseen:voice` window event. A page that can run it calls
 *   `preventDefault()` (use `useVoiceActions`). Opening a page, help and stop are handled here.
 * - Self-voicing (opt-in, on the Voice page): each page is read aloud on arrival and every reply is
 *   spoken. Off, replies go to a polite live region for the student's own screen reader.
 */

export const VOICE_EVENT = "unseen:voice";

/**
 * The curriculum builds all 50 exact diagrams when it loads, so it is fetched on the first command,
 * not with every page (ADR-051).
 */
async function topicHelpers() {
  const { matchTopic, topicById } = await import("@unseen/curriculum");
  return {
    resolveTopic: (phrase: string) => {
      const t = matchTopic(phrase);
      return t ? { id: t.id, title: t.title } : null;
    },
    isTopic: (id: string) => Boolean(topicById(id)),
  };
}

/** Run voice actions on a page. Return true from the handler when the page ran the action. */
export function useVoiceActions(handler: (action: VoiceAction) => boolean) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const action = (e as CustomEvent<VoiceAction>).detail;
      if (ref.current(action)) e.preventDefault();
    };
    window.addEventListener(VOICE_EVENT, on);
    return () => window.removeEventListener(VOICE_EVENT, on);
  }, []);
}

type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: (e: { error?: string }) => void;
  start: () => void;
  stop: () => void;
};

const PAGE_LEVEL = new Set<VoiceAction["kind"]>(["command", "lock", "start", "repeat", "playTour", "askTutor"]);

export default function VoiceControl() {
  const router = useRouter();
  const path = usePathname();
  const [settings] = useVoiceSettings();
  // Null until checked: the button's place is kept so the header does not shift.
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [reply, setReply] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  });

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
  }, []);

  /** Reply: always in the live region; also aloud with self-voicing. */
  function say(text: string) {
    const out = speechFor(text);
    setReply("");
    requestAnimationFrame(() => setReply(out.text));
    if (settingsRef.current.selfVoicing && typeof speechSynthesis !== "undefined") {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(out.spokenText);
      u.lang = out.lang;
      if (out.voice) u.voice = out.voice;
      speechSynthesis.speak(u);
    }
  }

  /** Offer an action to the page; true when the page ran it. */
  function dispatch(action: VoiceAction): boolean {
    return !window.dispatchEvent(new CustomEvent(VOICE_EVENT, { detail: action, cancelable: true }));
  }

  /** Run one whitelisted action. `said` is the assistant's own reply, when it gave one. */
  async function run(action: VoiceAction, said?: string) {
    if (action.kind === "build") {
      // Draw by ear: the engine builds the exact diagram here, then Explore opens it.
      const built = buildDoc(action.spec);
      say(said ?? built.say);
      if (!built.ok) return;
      sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(built.doc));
      if (path === "/reference/explore") window.dispatchEvent(new Event(LOCAL_DOC_EVENT));
      router.push("/reference/explore?local=1");
      return;
    }
    if (action.kind === "openTopic") {
      say(said ?? confirmAction(action));
      router.push(`/learn/${encodeURIComponent(action.topic)}`);
      return;
    }
    if (action.kind === "navigate") {
      const r = VOICE_ROUTES.find((x) => x.id === action.route)!;
      say(said ?? confirmAction(action));
      router.push(r.href);
      return;
    }
    if (action.kind === "help") return say(settingsRef.current.speechLanguage === "ur" ? VOICE_HELP_URDU : VOICE_HELP);
    const language = action.kind === "setVoice" ? languageOfChange(action.change) : null;
    if (action.kind === "setVoice" && language) {
      if (settingsRef.current.speechLanguage === language) return say("That is already the setting.");
      // Polly has no Urdu voice, so Urdu always speaks through the device voice or screen reader.
      saveVoiceSettings(language === "ur" ? { speechLanguage: "ur", narrator: "system" } : { speechLanguage: language });
      const name = SPEECH_LANGUAGES.find((l) => l.id === language)!.name;
      if (language !== "en" && !speechVoice(language))
        return say(`Speaking ${name}. This device has no ${name} voice, so screen readers get ${name} and the browser voice stays English. Edge and Android phones have most of these voices.`);
      return say(confirmAction(action));
    }
    if (action.kind === "setVoice") {
      const before = settingsRef.current;
      const next = applyVoiceChange(before, action.change);
      if (next.speed === before.speed && next.voice === before.voice) return say("That is already the setting.");
      saveVoiceSettings(next);
      return say(confirmAction(action));
    }
    if (action.kind === "setSound") {
      const before = loadSoundProfile();
      const next = applySoundChange(before, action.change);
      if (JSON.stringify(next) === JSON.stringify(before)) return say(`That is already the setting. ${describeSoundProfile(before)}`);
      saveSoundProfile(next);
      return say(confirmAction(action));
    }
    if (action.kind === "stop") {
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      audioRef.current?.pause();
    }
    if (dispatch(action)) {
      const c = confirmAction(action);
      if (c) say(c);
    } else if (PAGE_LEVEL.has(action.kind)) {
      say("That works on Explore STEM and the Blindfold Challenge. Say open explore or open the challenge.");
    }
  }

  async function understand(phrase: string) {
    const { resolveTopic, isTopic } = await topicHelpers();
    // "Continue where I left off" needs the memory, so it always goes to the assistant.
    const local = memoryIntent(phrase) ? null : parseVoiceCommand(phrase, { resolveTopic });
    // A question goes to the page's tutor when there is one (it answers exact questions offline);
    // otherwise to the assistant, because "what homework do I have" is not about a diagram.
    if (local?.kind === "askTutor" && dispatch(local)) return;
    if (local && local.kind !== "askTutor") return run(local);
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: phrase.slice(0, 300), memory: loadMemory(), language: settingsRef.current.speechLanguage }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { say?: unknown; action?: unknown } | null;
    const said = typeof body?.say === "string" && body.say ? body.say : undefined;
    if (res?.ok && isVoiceAction(body?.action, isTopic)) return run(body.action, said);
    say(res?.ok && said ? said : "Sorry, I did not catch that. Say help to hear what you can say.");
  }

  function listen() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); // do not hear ourselves
    const rec = new Ctor();
    // With Urdu chosen the microphone listens for Urdu (ADR-059); Roman Urdu works in English too.
    rec.lang = settingsRef.current.speechLanguage === "ur" ? "ur-PK" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onresult = (e) => {
      const alts = Array.from(e.results[0] ?? [], (a) => a.transcript).filter(Boolean);
      // The first alternative the grammar understands wins; otherwise the best guess goes on.
      const said = alts.find((a) => parseVoiceCommand(a) !== null) ?? alts[0] ?? "";
      if (said) void understand(said);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed") say("The microphone is blocked. Allow it in the browser to use voice commands.");
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  const listenRef = useRef(listen);
  useEffect(() => {
    listenRef.current = listen;
  });

  // V outside text fields starts or stops listening.
  useEffect(() => {
    if (!supported) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "v" && e.key !== "V") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable)) return;
      e.preventDefault();
      listenRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [supported]);

  // Self-voicing: read the page's name and guidance on arrival, in the chosen voice.
  useEffect(() => {
    if (!settings.selfVoicing) return;
    let cancelled = false;
    void (async () => {
      const s = settingsRef.current;
      const res =
        s.narrator === "natural"
          ? await fetch("/api/voices/page", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ path, voice: s.voice, style: s.style, speed: s.speed }),
            }).catch(() => null)
          : null;
      const body = (await res?.json().catch(() => null)) as { text?: string; audioUrl?: string | null } | null;
      if (cancelled) return;
      audioRef.current ??= new Audio();
      const played = body?.audioUrl ? await playUrl(body.audioUrl, audioRef.current) : false;
      if (!played && !cancelled && typeof speechSynthesis !== "undefined") {
        const text = body?.text ?? `${document.title}.`;
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      }
    })();
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
  }, [path, settings.selfVoicing]);

  return (
    <>
      {supported === null && <span className="pv-voice-btn pv-voice-slot" aria-hidden="true">Speak a command</span>}
      {supported && (
        <button type="button" className="pv-voice-btn" aria-pressed={listening} onClick={listen} aria-keyshortcuts="V">
          {listening ? "Listening" : "Speak a command"}
        </button>
      )}
      <div className="sr-only" role="status" aria-live="polite" lang={/[؀-ۿ]/.test(reply) ? "ur" : undefined}>
        {reply}
      </div>
    </>
  );
}
