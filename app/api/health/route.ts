import { forwardedEntries } from "@/server/guard";
import { getHealth } from "@/server/health";
import { json, route } from "@/server/http";

export const maxDuration = 30;

/**
 * Liveness and readiness check. Used by the keep-warm scheduler, uptime alarms and judges.
 * Answers 200 when every required dependency is ok, 503 otherwise. Never leaks error details.
 * `forwardedEntries` is what the platform wrote into x-forwarded-for of this request (server/guard.ts).
 */
export const GET = route("health", async (request) => {
  const report = await getHealth();
  return json(
    { ...report, forwardedEntries: forwardedEntries(request.headers) },
    report.status === "ok" ? 200 : 503,
  );
});
