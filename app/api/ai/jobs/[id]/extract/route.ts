import { publicJob, runExtract } from "@/server/ai/jobs";
import { hasBackend } from "@/server/db";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Step 1: the vision model reads the image. Idempotent; safe to retry. */
export async function POST(_request: Request, ctx: RouteContext<"/api/ai/jobs/[id]/extract">) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const { id } = await ctx.params;
  const result = await runExtract(id);
  return result.ok ? json(publicJob(result.job)) : json({ error: result.error }, result.status);
}
