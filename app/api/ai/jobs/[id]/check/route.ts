import { publicJob, runCheck } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { json, streamJson } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Step 2: deterministic verification plus the blind review. Idempotent; safe to retry.
 * Streamed (see streamJson): the HTTP status is always 200 and a failure carries `error` and `httpStatus`.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/ai/jobs/[id]/check">) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const { id } = await ctx.params;
  return streamJson(async () => {
    const result = await runCheck(id);
    return result.ok ? { status: 200, body: publicJob(result.job) } : { status: result.status, body: { error: result.error } };
  });
}
