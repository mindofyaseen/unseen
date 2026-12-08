import { hasBackend } from "@/server/db";
import { json } from "@/server/http";
import { impactStats } from "@/server/impact";

export const dynamic = "force-dynamic";

/** Impact Dashboard numbers (F17). Public and aggregate only; cached for 60 seconds. */
export async function GET() {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const t0 = Date.now();
    const stats = await impactStats();
    return Response.json(stats, {
      headers: { "cache-control": "public, max-age=30, s-maxage=60", "server-timing": `stats;dur=${Date.now() - t0}` },
    });
  } catch (error) {
    console.error(JSON.stringify({ msg: "impact stats failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
