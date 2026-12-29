import "server-only";
import { hasBackend, query } from "./db";
import { describe } from "./errors";
import { dailyMaintenance, type MaintenanceReport } from "./maintenance";
import { logLine } from "./log";

export type CheckStatus = "ok" | "error" | "skipped";

export interface HealthReport {
  status: "ok" | "degraded";
  service: "unseen";
  version: string;
  time: string;
  checks: Record<string, { status: CheckStatus; latencyMs?: number }>;
  /** Daily retention cleanup and tour pre-warm: `ran` is true on the first two pings of the day. */
  maintenance?: MaintenanceReport;
}

/** The check and the daily work together, so the answer is there before the platform cuts it off. */
const TOTAL_MS = 20_000;
const DB_MS = 8_000;

async function timed(work: () => Promise<unknown>, timeoutMs: number): Promise<{ status: CheckStatus; latencyMs: number }> {
  const started = performance.now();
  const took = () => Math.round(performance.now() - started);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer in ${timeoutMs} ms`)), timeoutMs)));
    await Promise.race([work(), late]);
    return { status: "ok", latencyMs: took() };
  } catch (error) {
    console.error(logLine({ msg: "health check failed", ...describe(error) }));
    return { status: "error", latencyMs: took() };
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth(): Promise<HealthReport> {
  const until = Date.now() + TOTAL_MS;
  const database = hasBackend() ? await timed(() => query("select 1 from public.challenge_runs limit 1"), DB_MS) : { status: "skipped" as const };
  const maintenance = database.status === "ok" ? await dailyMaintenance(until) : undefined;
  return {
    status: database.status === "error" ? "degraded" : "ok",
    service: "unseen",
    version: process.env.AMPLIFY_DEPLOYMENT_ID ?? process.env.npm_package_version ?? "dev",
    time: new Date().toISOString(),
    checks: { database },
    ...(maintenance ? { maintenance } : {}),
  };
}
