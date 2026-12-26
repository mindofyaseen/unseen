import { ChallengeRunInput, challengeStats, recordChallengeRun } from "@/server/challenge";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";

/** Record one anonymous Find by sound result. Fire-and-forget from the client. */
export const POST = route("challenge.record", async (request) => {
  const run = await readJson(request, ChallengeRunInput);
  await enforce(visitor(request), LIMITS.challengeRun);
  await recordChallengeRun(run);
  return json({ ok: true }, 201);
});

/** Public totals of all rounds. */
export const GET = route("challenge.stats", async () => json(await challengeStats()));
