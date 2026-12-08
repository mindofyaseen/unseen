import { z } from "zod";
import { budgetAvailable, spend } from "@/server/ai/jobs";
import { guardrailConfig } from "@/server/ai/guardrail";
import { chooseIntent } from "@/server/ai/voiceintent";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * Free form voice commands (ADR-022). Returns one whitelisted action, or null when the phrase is not
 * a request the app can run. The phrase is never stored or logged.
 */
const Body = z.object({ phrase: z.string().min(1).max(200) });

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend() || !guardrailConfig()) return json({ error: "voice_unavailable" }, 503);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.voiceIntent);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    if (!(await budgetAvailable())) return json({ error: "daily_ai_budget_reached" }, 503);
    const result = await chooseIntent(parsed.data.phrase, Date.now() + 10_000);
    await spend(result.costMicros);
    return json({ action: result.action, outcome: result.outcome });
  } catch (error) {
    console.error(JSON.stringify({ msg: "voice intent failed", error: `${(error as Error).name}: ${(error as Error).message}`.slice(0, 200) }));
    return json({ error: "voice_unavailable" }, 503);
  }
}
