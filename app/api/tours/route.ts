import { buildTour, resolveVoice } from "@unseen/engine";
import { found } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { countImpact } from "@/server/impact";
import { Voice } from "@/server/shapes";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { hasExactMarks, narrate } from "@/server/speech";

export const maxDuration = 30;

const Body = Voice.partial().extend({ source: DocSource });

/**
 * A guided audio tour with Amazon Polly narration (F13).
 *
 * The server narrates only text it trusts: a built-in example, a published library diagram,
 * a Photo to Tactile result, or a graph it rebuilds itself from equations. It never speaks
 * text sent by the caller, so the endpoint is not a free text to speech service.
 */
export const POST = route("tours.create", async (request) => {
  const { source, ...asked } = await readJson(request, Body);
  await enforce(visitor(request), LIMITS.tourRequest);
  const { doc, title } = found(await loadTrustedDoc(source));
  const choice = resolveVoice(asked);
  const [narrated] = await Promise.all([
    narrate(buildTour(doc, { title }), asked),
    countImpact("narration_requested"),
  ]);
  return json({
    voice: choice.voice.id,
    style: choice.style.id,
    engine: choice.engine,
    exactMarks: hasExactMarks(choice),
    steps: narrated.steps,
    synthesized: narrated.made,
  });
});
