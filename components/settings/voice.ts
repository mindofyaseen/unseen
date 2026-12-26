"use client";

import {
  SPEECH_LANGUAGE_KEY,
  isSpeechLanguage,
  resolveVoice,
  type SpeechLanguage,
  type VoiceChoice,
} from "@unseen/engine";
import { deviceSetting, useDeviceSetting } from "./store";

// Chrome gives an empty list the first time it is asked for the device's voices and fills it later.
// Asked as soon as the site opens, the first sentence in Urdu or Hindi already finds its voice.
if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();

type Narrator = "natural" | "system";

/**
 * The listener's narration settings, kept in this browser only.
 * `narrator`: "natural" plays Amazon Polly audio for tours and tutor answers;
 * "system" uses the student's own screen reader or the browser voice for everything.
 */
export interface VoiceSettings extends VoiceChoice {
  narrator: Narrator;
  /** Speak aloud (ADR-022): read each page and every reply, for listeners without a screen reader. Off by default. */
  selfVoicing: boolean;
  /** The language the app speaks (ADR-039, ADR-055), through the device voice or screen reader. */
  speechLanguage: SpeechLanguage;
  /** The narrator chosen before Urdu, which has no natural voice; given back when Urdu is left. */
  beforeUrdu?: Narrator;
}

const isNarrator = (v: unknown): v is Narrator =>
  v === "natural" || v === "system";

const setting = deviceSetting<VoiceSettings>(
  "unseen.voice",
  (raw) => {
    const v = (raw ?? {}) as Partial<VoiceSettings>;
    const r = resolveVoice(v);
    return {
      language: r.voice.accent.split("-")[0]!,
      voice: r.voice.id,
      style: r.style.id,
      speed: v.speed ?? 1,
      narrator: isNarrator(v.narrator) ? v.narrator : "natural",
      selfVoicing: v.selfVoicing === true,
      speechLanguage: isSpeechLanguage(v.speechLanguage)
        ? v.speechLanguage
        : "en",
      ...(isNarrator(v.beforeUrdu) ? { beforeUrdu: v.beforeUrdu } : {}),
    };
  },
  // The engine's SpeechBridge reads this key, so every page speaks the chosen language.
  (v) => localStorage.setItem(SPEECH_LANGUAGE_KEY, v.speechLanguage),
);

export const loadVoiceSettings = setting.load;

export function saveVoiceSettings(next: Partial<VoiceSettings>): VoiceSettings {
  const now = setting.load();
  // A narrator chosen on purpose is the choice from now on, in Urdu too.
  const kept = next.narrator ? { ...now, beforeUrdu: undefined } : now;
  return setting.save({ ...kept, ...next });
}

/**
 * Choose the language Unseen speaks (ADR-055). Amazon Polly has no Urdu voice, so Urdu is read by the
 * student's own screen reader or device voice; leaving Urdu gives the earlier narrator back.
 */
export function chooseLanguage(id: SpeechLanguage): VoiceSettings {
  const now = setting.load();
  if (id === now.speechLanguage) return now;
  return id === "ur"
    ? setting.save({
        ...now,
        speechLanguage: id,
        narrator: "system",
        beforeUrdu: now.narrator,
      })
    : setting.save({
        ...now,
        speechLanguage: id,
        narrator: now.beforeUrdu ?? now.narrator,
        beforeUrdu: undefined,
      });
}

export const useVoiceSettings = (): VoiceSettings => useDeviceSetting(setting);

/** Play an audio URL and resolve when it ends: false if it could not play or was stopped part way. */
export function playUrl(
  url: string,
  audio: HTMLAudioElement = new Audio(),
): Promise<boolean> {
  return new Promise((resolve) => {
    audio.onended = () => resolve(true);
    audio.onerror = () => resolve(false);
    // Paused by Stop, or replaced by the next sample: this play is over.
    audio.onpause = () => !audio.ended && resolve(false);
    audio.src = url;
    audio.play().catch(() => resolve(false));
  });
}
