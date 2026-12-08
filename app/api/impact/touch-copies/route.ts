import { z } from "zod";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { TOUCH_FORMATS, countTouchCopy } from "@/server/impact";

export const dynamic = "force-dynamic";

const Body = z.object({ format: z.enum(TOUCH_FORMATS) });

/** Counts one touch copy download for the Impact Dashboard. Stores only a daily total per format. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.impactEvent);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    await countTouchCopy(parsed.data.format);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error(JSON.stringify({ msg: "touch copy count failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
