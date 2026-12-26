import { z } from "zod";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { readJson, route } from "@/server/http";
import { TOUCH_FORMATS, countImpact } from "@/server/impact";

const Body = z.object({ format: z.enum(TOUCH_FORMATS) });

/** Counts one touch copy download for the Impact Dashboard. Stores only a daily total per format. */
export const POST = route("impact.touchCopy", async (request) => {
  const { format } = await readJson(request, Body);
  await enforce(visitor(request), LIMITS.impactEvent);
  await countImpact(`touch_copy_${format}`);
  return new Response(null, { status: 204 });
});
