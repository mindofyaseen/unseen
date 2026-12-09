import { z } from "zod";
import { buildTour, resolveVoice, type StyleId } from "@unseen/engine";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { hasExactMarks, narrate } from "@/server/speech";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * A guided audio tour with Amazon Polly narration (F13).
 *
 * The server narrates only text it trusts: a built-in example, a published library diagram,
 * a Photo to Tactile result, or a graph it rebuilds itself from equations. It never speaks
 * text sent by the caller, so the endpoint is not a free text to speech service.
 */
const Body = z.object({
  source: DocSource,
  voice: z.string().max(32).optional(),
  style: z.string().max(32).optional(),
  speed: z.number().min(0.5).max(2).optional(),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  const { source, voice, style, speed } = parsed.data;
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.tourRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const loaded = await loadTrustedDoc(source);
    if (!loaded) return json({ error: "not_found" }, 404);
    const steps = buildTour(loaded.doc, { title: loaded.title });
    const choice = resolveVoice({ voice, style: style as StyleId | undefined, speed });
    const narrated = await narrate(steps, { voice: choice.voice.id, style: choice.style.id, speed });
    return json({ voice: choice.voice.id, style: choice.style.id, engine: choice.engine, exactMarks: hasExactMarks(choice), steps: narrated.steps, synthesized: narrated.made });
  } catch (error) {
    console.error(JSON.stringify({ msg: "tour failed", source: source.kind, error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
