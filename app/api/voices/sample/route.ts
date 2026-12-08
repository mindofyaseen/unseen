import { z } from "zod";
import { languageOf, resolveVoice, type StyleId } from "@unseen/engine";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { speakUrl } from "@/server/speech";

export const dynamic = "force-dynamic";

/** Preview a voice and style with the language's fixed sample sentence (never caller text). */
const Body = z.object({
  voice: z.string().max(32),
  style: z.string().max(32).optional(),
  speed: z.number().min(0.5).max(2).optional(),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.tourRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const r = resolveVoice({ voice: parsed.data.voice, style: parsed.data.style as StyleId | undefined, speed: parsed.data.speed });
    const text = languageOf(r.voice.id)!.sample;
    const audio = await speakUrl(text, { voice: r.voice.id, style: r.style.id, speed: parsed.data.speed });
    return json({ voice: r.voice.id, style: r.style.id, engine: r.engine, text, audioUrl: audio?.url ?? null });
  } catch (error) {
    console.error(JSON.stringify({ msg: "voice sample failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
