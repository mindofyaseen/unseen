import "server-only";
import { z } from "zod";
import { query } from "./db";

export const ChallengeRunInput = z.object({
  diagramId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  targetKind: z.enum(["vertex", "root", "intersection", "max", "min", "node"]),
  errorRatio: z.number().finite().min(0).max(2),
  score: z.number().int().min(0).max(100),
  durationMs: z.number().int().min(0).max(600_000),
  usedHaptics: z.boolean().default(false),
  inputKind: z.enum(["keyboard", "pointer", "touch", "voice", "gamepad"]).default("keyboard"),
});
export type ChallengeRunInput = z.infer<typeof ChallengeRunInput>;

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
  const { rows } = await query<{ runs: string; avg: string | null; perfect: string }>(
    `select count(*) as runs, round(avg(score)::numeric, 1) as avg, count(*) filter (where score >= 95) as perfect
     from public.challenge_runs`,
  );
  const r = rows[0];
  return {
    runs: Number(r?.runs ?? 0),
    averageScore: r?.avg == null ? null : Number(r.avg),
    perfectRuns: Number(r?.perfect ?? 0),
  };
}
