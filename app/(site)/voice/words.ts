import { SPEECH_LANGUAGES, type SpeechLanguage } from "@unseen/engine";
import type { VoiceSettings } from "@/components/settings/voice";
import { listensFor } from "@/components/speak/recognition";

const nameOf = (id: SpeechLanguage) =>
  SPEECH_LANGUAGES.find((l) => l.id === id)!.name;

/**
 * What a natural voice does in the language that was chosen. They speak English only, and so do the
 * tours they read (ADR-055); everything said in another language comes from the device or the
 * reader's own screen reader (ADR-061).
 */
export function naturalNote({
  speechLanguage,
  beforeUrdu,
}: Pick<VoiceSettings, "speechLanguage" | "beforeUrdu">): string {
  if (speechLanguage === "en")
    return "Natural voices read guided tours and the tutor's answers and, with the built-in voice, the introduction of each page.";
  if (beforeUrdu === "natural")
    return "Natural voices speak English only, so choosing Urdu turned them off. Guided tours are in English for now: turn them on here to hear tours in a natural voice.";
  return `Natural voices speak English only. Guided tours are in English for now, so a natural voice can still read them. What Unseen says in ${nameOf(speechLanguage)} is read by this device's own voice or your screen reader.`;
}

/** The microphone can listen for another language than the one Unseen speaks. */
export function commandsNote(speechLanguage: SpeechLanguage): string {
  const heard = listensFor(speechLanguage);
  const other =
    heard.id === speechLanguage ? "" : `, not in ${nameOf(speechLanguage)} yet`;
  return `Voice commands are understood in ${heard.name}${other}.`;
}
