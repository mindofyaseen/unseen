import { z } from "zod";
import { buildPageLesson } from "@unseen/curriculum";
import { readPage } from "@/server/ai/page";
import { budgetAvailable, spend } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor, withEnvMax } from "@/server/guard";
import { json, streamJson } from "@/server/http";
import { isUploadKey, readImage } from "@/server/media";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ imageKey: z.string().refine(isUploadKey, "not an upload key") });

/**
 * Whole textbook page to an audio lesson (ADR-037). Reads an uploaded page photo into a lesson:
 * blocks in reading order, the diagrams to convert (each one then runs as a normal Photo to
 * Tactile job with the given hint) and a curriculum question. Counts as one AI job. Nothing is stored.
 * Streamed (see streamJson): HTTP 200 always, a failure carries `error` and `httpStatus`.
 */
export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  const subject = subjectFor(clientIp(request.headers));
  return streamJson(async () => {
    const { allowed } = await hit(subject, withEnvMax(LIMITS.aiJob, "UNSEEN_AI_JOBS_PER_DAY"));
    if (!allowed) return { status: 429, body: { error: "rate_limited" } };
    if (!(await budgetAvailable())) return { status: 503, body: { error: "daily_budget_reached" } };
    const image = await readImage(parsed.data.imageKey).catch(() => null);
    if (!image) return { status: 404, body: { error: "image_not_found" } };
    const result = await readPage({ image: image.bytes, format: image.format });
    if (result.usage) await spend(result.usage.costMicros);
    if (!result.ok) return { status: result.timedOut ? 504 : 502, body: { error: result.error } };
    const lesson = buildPageLesson(result.reading);
    console.log(JSON.stringify({ msg: "page_read", model: result.usage.model, blocks: result.reading.blocks.length, diagrams: lesson.diagrams.length, dropped: result.dropped }));
    return { status: 200, body: { lesson, dropped: result.dropped } };
  });
}
