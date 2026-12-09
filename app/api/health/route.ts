import { getHealth } from "@/server/health";

// Always run at request time: this route checks live dependencies.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Liveness and readiness check. Used by the keep-warm scheduler, uptime alarms and judges.
 * Answers 200 when every required dependency is ok, 503 otherwise. Never leaks error details.
 */
export async function GET() {
  const report = await getHealth();
  return Response.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}
