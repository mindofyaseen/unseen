import { publicJob, runCheck } from "@/server/ai/jobs";
import { route, streamJson } from "@/server/http";
import { uuid } from "@/server/shapes";

export const maxDuration = 60;

/**
 * Step 2: deterministic verification plus the blind review. Idempotent; safe to retry.
 * Streamed (see streamJson): the HTTP status is 200 and a failure carries `error` and `httpStatus`.
 */
export const POST = route(
  "jobs.check",
  async (_request, { params }: RouteContext<"/api/ai/jobs/[id]/check">) => {
    const id = uuid((await params).id);
    return streamJson("jobs.check", async () => publicJob(await runCheck(id)));
  },
);
