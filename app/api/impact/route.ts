import { cached, route } from "@/server/http";
import { impactStats } from "@/server/impact";

/** Impact Dashboard numbers (F17). Public totals only; at most a minute old. */
export const GET = route("impact.read", async () => cached(await impactStats(), "public, max-age=30, s-maxage=60, stale-while-revalidate=600"));
