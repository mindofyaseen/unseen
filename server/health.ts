import "server-only";
import { hasBackend, query } from "./db";
import { dailyMaintenance, type MaintenanceReport } from "./maintenance";

export type CheckStatus = "ok" | "error" | "skipped";

export interface HealthReport {
  status: "ok" | "degraded";
  service: "unseen";
  version: string;
  time: string;
  checks: Record<string, { status: CheckStatus; latencyMs?: number }>;
  /** Daily retention cleanup and tour pre-warm: `ran` is true only on the first ping of the day. */
  maintenance?: MaintenanceReport;
}

const DB_TIMEOUT_MS = 8_000;

async function timed(fn: () => Promise<unknown>, timeoutMs: number): Promise<{ status: CheckStatus; latencyMs: number }> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    return { status: "ok", latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    console.error(JSON.stringify({ msg: "health check failed", error: String(error) }));
    return { status: "error", latencyMs: Math.round(performance.now() - started) };
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth(): Promise<HealthReport> {
  const checks: HealthReport["checks"] = {};

  checks.database = hasBackend()
    ? await timed(() => query("select 1 from public.challenge_runs limit 1"), DB_TIMEOUT_MS)
    : { status: "skipped" };

  const maintenance = checks.database.status === "ok" ? await dailyMaintenance() : undefined;
  const failed = Object.values(checks).some((c) => c.status === "error");
  return {
    status: failed ? "degraded" : "ok",
    service: "unseen",
    version: process.env.AMPLIFY_DEPLOYMENT_ID ?? process.env.npm_package_version ?? "dev",
    time: new Date().toISOString(),
    checks,
    ...(maintenance ? { maintenance } : {}),
  };
}
