import type { SpeechLanguage } from "@unseen/engine";

/**
 * The language of a text by its letters, where that is certain: Urdu and Arabic share a script, so the
 * language the learner chose decides between them. Undefined for Latin letters.
 */
export function languageOf(
  text: string,
  speech: SpeechLanguage,
): "ur" | "ar" | "hi" | undefined {
  if (/[\u0600-\u06ff]/.test(text)) return speech === "ar" ? "ar" : "ur";
  return /[\u0900-\u097f]/.test(text) ? "hi" : undefined;
}

/**
 * Something heard or answered, which may be in Urdu, Arabic or Hindi: marked with its language, so a
 * screen reader changes voice, and laid out in its own direction.
 */
export function Said({
  text,
  speech,
}: {
  text: string;
  speech: SpeechLanguage;
}) {
  return (
    <span lang={languageOf(text, speech)} dir="auto">
      {text}
    </span>
  );
}
