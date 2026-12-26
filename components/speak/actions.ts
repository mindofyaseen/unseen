"use client";

import { useEffect, useEffectEvent } from "react";
import {
  VOICE_HELP,
  VOICE_HELP_URDU,
  VOICE_ROUTES,
  applySoundChange,
  applyVoiceChange,
  buildDoc,
  confirmAction,
  describeSoundProfile,
  languageOfChange,
  speechVoice,
  SPEECH_LANGUAGES,
  type Command,
  type VoiceAction,
} from "@unseen/engine";
import { stopAllAudio } from "@/components/lab/audioBus";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "@/components/lab/localDoc";
import {
  loadSoundProfile,
  saveSoundProfile,
} from "@/components/settings/sound";
import {
  chooseLanguage,
  loadVoiceSettings,
  saveVoiceSettings,
} from "@/components/settings/voice";

/**
 * Running a whitelisted action (ADR-022), however it was asked for: Speak, the assistant's text field
 * or a tutor reply. The page is offered it first, because the page knows its own diagram, round or
 * test; what no page takes is done here: opening pages and lessons, drawing by ear, and the voice and
 * sound settings.
 */
const EVENT = "unseen:voice";
interface Offer {
  action: VoiceAction;
  /** The page's own words, when it has any. */
  say?: string;
}

/** Null when no page took it, else what the page wants said, which is often nothing. */
function offerToPage(action: VoiceAction): string | null {
  const detail: Offer = { action };
  const left = dispatchEvent(
    new CustomEvent(EVENT, { detail, cancelable: true }),
  );
  return left ? null : (detail.say ?? "");
}

/**
 * What a page can do when asked. The handler returns true when it did it and the page speaks for
 * itself, a sentence when that should be said, for example why it will not, or false to leave it to the
 * site.
 */
export function useVoiceActions(
  handler: (action: VoiceAction) => boolean | string,
) {
  const handle = useEffectEvent(handler);
  useEffect(() => {
    const on = (e: Event) => {
      const offer = (e as CustomEvent<Offer>).detail;
      const done = handle(offer.action);
      if (done === false) return;
      if (typeof done === "string") offer.say = done;
      e.preventDefault();
    };
    addEventListener(EVENT, on);
    return () => removeEventListener(EVENT, on);
  }, []);
}

/** Said when an action needs a diagram and this page has none. */
export const PAGE_ONLY =
  "There is no diagram to do that on here. Open Hear a graph or a lesson, and ask again.";
const ALREADY = "That is already the setting.";

/**
 * Do it. Returns what to say, "" when the page has already answered in its own words, or null when it
 * needs a diagram and nothing on this page took it. `said` is the assistant's own reply, used instead
 * of the usual one.
 */
export function runAction(
  action: VoiceAction,
  go: (href: string) => void,
  said?: string,
): string | null {
  const byPage = offerToPage(action);
  if (byPage !== null) return byPage;
  switch (action.kind) {
    case "navigate":
      go(VOICE_ROUTES.find((r) => r.id === action.route)!.href);
      return said ?? confirmAction(action);
    case "openTopic":
      go(`/learn/${encodeURIComponent(action.topic)}`);
      return said ?? confirmAction(action);
    case "build": {
      // Draw by ear (ADR-032): the engine builds the exact diagram here and Explore opens it.
      const built = buildDoc(action.spec);
      if (built.ok) {
        sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(built.doc));
        dispatchEvent(new Event(LOCAL_DOC_EVENT));
        go("/explore?local=1");
      }
      return built.say;
    }
    case "help":
      return loadVoiceSettings().speechLanguage === "ur"
        ? VOICE_HELP_URDU
        : VOICE_HELP;
    case "stop":
      stopAllAudio();
      return "Sound stopped.";
    case "setVoice": {
      const before = loadVoiceSettings();
      const language = languageOfChange(action.change);
      if (language) {
        if (before.speechLanguage === language) return ALREADY;
        chooseLanguage(language);
        const { name } = SPEECH_LANGUAGES.find((l) => l.id === language)!;
        return language === "en" || speechVoice(language)
          ? confirmAction(action)
          : `Speaking ${name}. This device has no ${name} voice, so it reads English; a screen reader gets the ${name} words.`;
      }
      const next = applyVoiceChange(before, action.change);
      if (next.speed === before.speed && next.voice === before.voice)
        return ALREADY;
      saveVoiceSettings(next);
      return confirmAction(action);
    }
    case "setSound": {
      const before = loadSoundProfile();
      const next = applySoundChange(before, action.change);
      if (JSON.stringify(next) === JSON.stringify(before))
        return `${ALREADY} ${describeSoundProfile(before)}`;
      saveSoundProfile(next);
      return confirmAction(action);
    }
    default:
      return null;
  }
}

const MODES = { trace: "Trace mode", free: "Free mode", walk: "Walk mode" };
function describeCommand(c: Command): string {
  switch (c.type) {
    case "move": {
      const way = c.dx
        ? c.dx < 0
          ? "left"
          : "right"
        : c.dy! < 0
          ? "down"
          : "up";
      const far = { fine: "a little ", normal: "", coarse: "a long way " };
      return `Move ${far[c.scale ?? "normal"]}${way}`;
    }
    case "setMode":
      return MODES[c.mode];
    default:
      return (
        (
          {
            home: "Start of the curve",
            end: "End of the curve",
            nextElement: "Next curve",
            prevElement: "Previous curve",
            nextLandmark: "Next key point",
            prevLandmark: "Previous key point",
            toggleMode: "Change mode",
            whereAmI: "Where am I",
            describe: "Describe",
          } as Partial<Record<Command["type"], string>>
        )[c.type] ?? "Done"
      );
  }
}

/** What was understood, in the words of the controls on the page, for the strip to show. */
export function describeAction(action: VoiceAction): string {
  switch (action.kind) {
    case "command":
      return describeCommand(action.command);
    case "start":
      return "Start";
    case "stop":
      return "Stop";
    case "lock":
      return "Lock my guess";
    case "repeat":
      return "Say it again";
    case "playTour":
      return "Play the guided tour";
    case "askTutor":
      return "Asked about this diagram";
    case "help":
      return "What you can say";
    default:
      return confirmAction(action);
  }
}
