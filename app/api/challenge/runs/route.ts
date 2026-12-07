import { ChallengeRunInput, challengeStats, recordChallengeRun } from "@/server/challenge";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";

export const dynamic = "force-dynamic";

const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Record one anonymous Blindfold Challenge result. Fire-and-forget from the client. */
export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const body = await request.json().catch(() => null);
  const parsed = ChallengeRunInput.safeParse(body);
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.challengeRun);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    await recordChallengeRun(parsed.data);
    return json({ ok: true }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "challenge run insert failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}

/** Public aggregate numbers for the impact dashboard. */
export async function GET() {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    return json(await challengeStats(), 200);
  } catch (error) {
    console.error(JSON.stringify({ msg: "challenge stats failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
