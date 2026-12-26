import { found } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { countImpact } from "@/server/impact";
import { Voice } from "@/server/shapes";
import { pageSummary } from "@/server/siteMap";
import { speakUrl } from "@/server/speech";
import { z } from "zod";

const Body = Voice.extend({ path: z.string().max(100) });

/**
 * Self-voicing page summary (ADR-022): the page's name and guidance, spoken in the chosen voice.
 * The text comes from the fixed site map, never from the caller, so every summary is made once.
 * Without a voice the text still goes back, and the browser speaks it.
 */
export const POST = route("voices.page", async (request) => {
  const { path, ...voice } = await readJson(request, Body);
  const text = found(pageSummary(path));
  await enforce(visitor(request), LIMITS.fixedSpeech);
  const [audio] = await Promise.all([
    speakUrl(text, voice),
    countImpact("narration_requested"),
  ]);
  return json({ text, audioUrl: audio?.url ?? null });
});
