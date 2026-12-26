import { languageOf, resolveVoice } from "@unseen/engine";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { countImpact } from "@/server/impact";
import { Voice } from "@/server/shapes";
import { speakUrl } from "@/server/speech";

/** Preview a voice and style with the language's fixed sample sentence (never caller text). */
export const POST = route("voices.sample", async (request) => {
  const asked = await readJson(request, Voice);
  await enforce(visitor(request), LIMITS.fixedSpeech);
  const { voice, style, engine } = resolveVoice(asked);
  const text = languageOf(voice.id)!.sample;
  const [audio] = await Promise.all([
    speakUrl(text, asked),
    countImpact("narration_requested"),
  ]);
  return json({
    voice: voice.id,
    style: style.id,
    engine,
    text,
    audioUrl: audio?.url ?? null,
  });
});
