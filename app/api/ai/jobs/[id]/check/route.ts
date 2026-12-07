import { publicJob, runCheck } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Step 2: deterministic verification plus the cross-model review. Idempotent. */
export async function POST(_request: Request, ctx: RouteContext<"/api/ai/jobs/[id]/check">) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const { id } = await ctx.params;
  const result = await runCheck(id);
  return result.ok ? json(publicJob(result.job)) : json({ error: result.error }, result.status);
}
