import { z } from "zod";
import { createJob, publicJob } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor, withEnvMax } from "@/server/guard";
import { json } from "@/server/http";
import { isUploadKey } from "@/server/media";

export const dynamic = "force-dynamic";

const Body = z.object({
  imageKey: z.string().refine(isUploadKey, "not an upload key"),
  hint: z.string().max(500).optional(),
});

/** Start a Photo to Tactile job. Then call /extract and /check (ADR-004). */
export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const subject = subjectFor(clientIp(request.headers));
    const { allowed } = await hit(subject, withEnvMax(LIMITS.aiJob, "UNSEEN_AI_JOBS_PER_DAY"));
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const job = await createJob(subject, parsed.data.imageKey, parsed.data.hint);
    return json(publicJob(job), 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "create job failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
