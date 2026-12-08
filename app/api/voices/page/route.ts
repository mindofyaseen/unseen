import { z } from "zod";
import { resolveVoice, type StyleId } from "@unseen/engine";
import { NAV } from "@/app/_preview/nav";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { speakUrl } from "@/server/speech";

export const dynamic = "force-dynamic";

/**
 * Self-voicing page summary (ADR-022): the page's name and guidance, spoken in the chosen voice.
 * The text comes from the fixed site map, never from the caller, so every summary is cached once.
 */
const Body = z.object({
  path: z.string().max(100),
  voice: z.string().max(32),
  style: z.string().max(32).optional(),
  speed: z.number().min(0.5).max(2).optional(),
});

function pageSummary(path: string): string | null {
  const page = NAV.find((n) => n.href === path);
  if (!page) return null;
  const intro = path === "/" ? "Unseen home. A STEM lab you explore by sound." : `${page.label}.`;
  return [intro, ...page.steps, "Press V to give a voice command, or say help."].join(" ");
}

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  const text = pageSummary(parsed.data.path);
  if (!text) return json({ error: "not_found" }, 404);
  if (!hasBackend()) return json({ text, audioUrl: null });
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.tourRequest);
    if (!allowed) return json({ text, audioUrl: null });
    const r = resolveVoice({ voice: parsed.data.voice, style: parsed.data.style as StyleId | undefined, speed: parsed.data.speed });
    const audio = await speakUrl(text, { voice: r.voice.id, style: r.style.id, speed: parsed.data.speed });
    return json({ text, audioUrl: audio?.url ?? null });
  } catch (error) {
    console.error(JSON.stringify({ msg: "page summary failed", error: String(error).slice(0, 200) }));
    return json({ text, audioUrl: null });
  }
}
