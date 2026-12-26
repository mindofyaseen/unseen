import { buildPageLesson } from "@unseen/curriculum";
import { z } from "zod";
import { requireBudget } from "@/server/ai/budget";
import { guardrailConfig } from "@/server/ai/guardrail";
import { readPage } from "@/server/ai/page";
import { ApiError } from "@/server/errors";
import { LIMITS, enforce, visitor, withEnvMax } from "@/server/guard";
import { readJson, route, streamJson } from "@/server/http";
import { UploadKey, readImage } from "@/server/media";

export const maxDuration = 60;

/** The platform stops the function after 60 seconds. */
const READ_MS = 50_000;

const Body = z.object({ imageKey: UploadKey });

/**
 * Whole textbook page to an audio lesson (ADR-037). Reads an uploaded page photo into a lesson:
 * blocks in reading order, the diagrams to convert (each one then runs as a normal Photo to
 * Tactile job with the given hint) and a curriculum question. Counts as one AI job. Nothing is stored.
 * Streamed (see streamJson): once the reading starts the HTTP status is 200 and a failure carries
 * `error` and `httpStatus`.
 */
export const POST = route("page.read", async (request) => {
  const deadline = Date.now() + READ_MS;
  const { imageKey } = await readJson(request, Body);
  // A page is read out word for word, so without the guardrail there is no reading.
  if (!guardrailConfig()) throw new ApiError(503, "unavailable");
  const [image] = await Promise.all([readImage(imageKey), requireBudget()]);
  await enforce(
    visitor(request),
    withEnvMax(LIMITS.aiJob, "UNSEEN_AI_JOBS_PER_DAY"),
  );
  return streamJson("page.read", async () => {
    const { reading, dropped, model } = await readPage({
      image: image.bytes,
      format: image.format,
      deadline,
    });
    const lesson = buildPageLesson(reading);
    console.log(
      JSON.stringify({
        msg: "page_read",
        model,
        blocks: reading.blocks.length,
        diagrams: lesson.diagrams.length,
        dropped,
      }),
    );
    return { lesson, dropped };
  });
});
