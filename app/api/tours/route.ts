import { z } from "zod";
import { buildTour, docFromEquations, presetById } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { getJob } from "@/server/ai/jobs";
import { hasBackend, query } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { SPEEDS, VOICES, narrate } from "@/server/tours";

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
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("preset"), id: z.string().min(1).max(64) }),
    z.object({ kind: z.literal("library"), id: z.string().uuid() }),
    z.object({ kind: z.literal("job"), id: z.string().uuid() }),
    z.object({
      kind: z.literal("equation"),
      equations: z.array(z.string().min(1).max(200)).min(1).max(4),
      xRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
      yRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
    }),
  ]),
  voice: z.enum(VOICES).default("Joanna"),
  speed: z.enum(Object.keys(SPEEDS) as ["normal", "slow"]).default("normal"),
});

async function load(source: z.infer<typeof Body>["source"]): Promise<{ doc: TactileDoc; title?: string } | null> {
  switch (source.kind) {
    case "preset": {
      const preset = presetById(source.id);
      return preset ? { doc: preset.doc } : null;
    }
    case "library": {
      const { rows } = await query<{ doc: unknown }>(`select doc from public.diagrams where id = $1 and status = 'published'`, [source.id]);
      const parsed = parseTactileDoc(rows[0]?.doc);
      return parsed.ok ? { doc: parsed.doc } : null;
    }
    case "job": {
      const job = await getJob(source.id);
      const parsed = parseTactileDoc(job?.status === "done" ? job.doc : null);
      return parsed.ok ? { doc: parsed.doc } : null;
    }
    case "equation": {
      // Rebuilt here from the math alone; a caller supplied title is never spoken.
      const result = docFromEquations({ equations: source.equations, xRange: source.xRange, yRange: source.yRange });
      return result.ok ? { doc: result.doc, title: "Your graph" } : null;
    }
  }
}

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  const { source, voice, speed } = parsed.data;
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.tourRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const loaded = await load(source);
    if (!loaded) return json({ error: "not_found" }, 404);
    const steps = buildTour(loaded.doc, { title: loaded.title });
    const narrated = await narrate(steps, voice, speed);
    return json({ voice, speed, steps: narrated.steps, synthesized: narrated.made });
  } catch (error) {
    console.error(JSON.stringify({ msg: "tour failed", source: source.kind, error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
