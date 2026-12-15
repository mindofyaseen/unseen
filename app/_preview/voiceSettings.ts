"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_VOICE, SPEECH_LANGUAGE_KEY, isSpeechLanguage, resolveVoice, type SpeechLanguage, type StyleId, type VoiceChoice } from "@unseen/engine";

/**
 * The listener's narration settings, kept in this browser only (localStorage).
 * `narrator`: "natural" plays Amazon Polly audio for tours, tutor answers and the story;
 * "system" uses the student's own screen reader or the browser voice for everything.
 */
export interface VoiceSettings extends VoiceChoice {
  narrator: "natural" | "system";
  /** Self-voicing (ADR-022): read each page and every voice command reply aloud, for listeners without a screen reader. Off by default. */
  selfVoicing: boolean;
  /** The language the app speaks (ADR-039, ADR-055), through the device voice or screen reader. Polly has no Urdu voice. */
  speechLanguage: SpeechLanguage;
}

const KEY = "unseen.voice";
const DEFAULTS: VoiceSettings = { ...DEFAULT_VOICE, narrator: "natural", selfVoicing: false, speechLanguage: "en" };

let cached: VoiceSettings | null = null;
const listeners = new Set<() => void>();

function read(): VoiceSettings {
  if (cached) return cached;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<VoiceSettings> | null;
    const r = resolveVoice(raw ?? {});
    cached = { language: r.voice.accent.split("-")[0]!, voice: r.voice.id, style: r.style.id, speed: raw?.speed ?? 1, narrator: raw?.narrator === "system" ? "system" : "natural", selfVoicing: raw?.selfVoicing === true, speechLanguage: isSpeechLanguage(raw?.speechLanguage) ? raw.speechLanguage : "en" };
  } catch {
    cached = DEFAULTS;
  }
  return cached;
}

export function saveVoiceSettings(next: Partial<VoiceSettings>): VoiceSettings {
  const merged = { ...read(), ...next };
  const r = resolveVoice(merged);
  cached = { ...merged, voice: r.voice.id, style: r.style.id as StyleId };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
    // The engine's SpeechBridge reads this key, so every page speaks the chosen language.
    localStorage.setItem(SPEECH_LANGUAGE_KEY, cached.speechLanguage);
  } catch {
    // Private mode: settings last for this page only.
  }
  listeners.forEach((l) => l());
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cached = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useVoiceSettings(): [VoiceSettings, (next: Partial<VoiceSettings>) => void] {
  const settings = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  const set = useCallback((next: Partial<VoiceSettings>) => void saveVoiceSettings(next), []);
  return [settings, set];
}

/** Play an audio URL and resolve when it ends (false if it could not play). */
export function playUrl(url: string, audio: HTMLAudioElement = new Audio()): Promise<boolean> {
  return new Promise((resolve) => {
    audio.onended = () => resolve(true);
    audio.onerror = () => resolve(false);
    audio.src = url;
    audio.play().catch(() => resolve(false));
  });
}
