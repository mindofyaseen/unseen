import "server-only";
import { z } from "zod";
import { query } from "./db";

/** Find by sound (F02): anonymous results, and their totals. */

export const ChallengeRunInput = z.object({
  diagramId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  targetKind: z.enum(["vertex", "root", "intersection", "max", "min", "node"]),
  errorRatio: z.number().min(0).max(2),
  score: z.number().int().min(0).max(100),
  durationMs: z.number().int().min(0).max(600_000),
  usedHaptics: z.boolean().default(false),
  inputKind: z.enum(["keyboard", "pointer", "touch", "voice", "gamepad"]).default("keyboard"),
});
export type ChallengeRunInput = z.infer<typeof ChallengeRunInput>;

/** A trigger adds the run to the totals (ADR-065). */
export async function recordChallengeRun(run: ChallengeRunInput): Promise<void> {
  await query(
    `insert into public.challenge_runs (diagram_id, target_kind, error_ratio, score, duration_ms, used_haptics, input_kind)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [run.diagramId, run.targetKind, run.errorRatio, run.score, run.durationMs, run.usedHaptics, run.inputKind],
  );
}

export interface ChallengeStats {
  runs: number;
  averageScore: number | null;
  perfectRuns: number;
}

export async function challengeStats(): Promise<ChallengeStats> {
  const { rows } = await query<{ metric: string; events: string; total: string }>(
    `select metric, sum(events) as events, sum(total) as total from public.impact_daily
      where metric in ('challenge_run', 'challenge_perfect') group by metric`,
  );
  const of = (metric: string) => rows.find((r) => r.metric === metric);
  const runs = Number(of("challenge_run")?.events ?? 0);
  return {
    runs,
    averageScore: runs ? average(Number(of("challenge_run")!.total), runs) : null,
    perfectRuns: Number(of("challenge_perfect")?.events ?? 0),
  };
}

/** One decimal, as the pages show it. */
export const average = (total: number, count: number) => Math.round((total / count) * 10) / 10;
