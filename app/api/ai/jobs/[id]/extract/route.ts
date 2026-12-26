import { publicJob, runExtract } from "@/server/ai/jobs";
import { route, streamJson } from "@/server/http";
import { uuid } from "@/server/shapes";

export const maxDuration = 60;

/**
 * Step 1: the vision model reads the image. Idempotent; safe to retry.
 * Streamed (see streamJson): the HTTP status is 200 and a failure carries `error` and `httpStatus`.
 */
export const POST = route(
  "jobs.extract",
  async (_request, { params }: RouteContext<"/api/ai/jobs/[id]/extract">) => {
    const id = uuid((await params).id);
    return streamJson("jobs.extract", async () => publicJob(await runExtract(id)));
  },
);
