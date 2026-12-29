import "server-only";
import { query } from "../db";
import { ApiError, describe } from "../errors";
import { windowStart } from "../guard";
import { countImpact } from "../impact";
import { logLine } from "../log";

/**
 * The day's AI budget for the whole app (UNSEEN_AI_DAILY_BUDGET_USD, 1 dollar without it, the free goal), counted in
 * public.usage_counters. When it is used up, paid AI stops until midnight UTC and everything else goes on.
 *
 * To stop paid AI at once, without a deployment, add one row. Deleting it starts AI again:
 *   insert into public.usage_counters (subject, bucket, window_start) values ('global', 'ai_stop', 'infinity');
 */

const DAY = 86_400;
const dailyMicros = () => Math.round(Number(process.env.UNSEEN_AI_DAILY_BUDGET_USD ?? "1") * 1_000_000);

export async function budgetAvailable(now = new Date()): Promise<boolean> {
  const { rows } = await query<{ cost: string; stopped: boolean }>(
    `select coalesce(sum(cost_micros) filter (where bucket = 'ai_cost'), 0) as cost, coalesce(bool_or(bucket = 'ai_stop'), false) as stopped
       from public.usage_counters
      where subject = 'global' and (bucket = 'ai_stop' or (bucket = 'ai_cost' and window_start = $1))`,
    [windowStart(now, DAY)],
  );
  return !rows[0]?.stopped && Number(rows[0]?.cost ?? 0) < dailyMicros();
}

/** Throws 503 `daily_ai_budget_reached` when the day's budget is used up. */
export async function requireBudget(): Promise<void> {
  if (!(await budgetAvailable())) throw new ApiError(503, "daily_ai_budget_reached");
}

/**
 * Adds the cost of one model call to today's budget. converse.ts calls this for every call, so no caller
 * can forget it. The Impact totals get it too, except for photo jobs: the database counts those when
 * the job ends (ADR-065). The answer is already paid for, so a count that fails is only logged.
 */
export async function spend(costMicros: number, photoJob: boolean, now = new Date()): Promise<void> {
  // An evaluation on a developer's PC has no backend and no budget.
  if (costMicros <= 0 || !process.env.AMPLIFY_BACKEND_URL) return;
  const budget = query(
    `insert into public.usage_counters (subject, bucket, window_start, count, cost_micros) values ('global', 'ai_cost', $1, 1, $2)
     on conflict (subject, bucket, window_start)
     do update set count = public.usage_counters.count + 1, cost_micros = public.usage_counters.cost_micros + excluded.cost_micros`,
    [windowStart(now, DAY), costMicros],
  ).catch((error: unknown) => console.error(logLine({ msg: "ai cost not recorded", costMicros, ...describe(error) })));
  await Promise.all([budget, photoJob ? null : countImpact("ai_answer", costMicros)]);
}
