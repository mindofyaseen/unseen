import { getJob, publicJob } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Read a job. The UUID is the capability: anyone holding it may read the result. */
export async function GET(_request: Request, ctx: RouteContext<"/api/ai/jobs/[id]">) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const { id } = await ctx.params;
  const job = await getJob(id);
  return job ? json(publicJob(job)) : json({ error: "not_found" }, 404);
}
