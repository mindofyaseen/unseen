import "server-only";
import { TOPICS } from "@unseen/curriculum";
import { DEFAULT_VOICE, buildTour, presets } from "@unseen/engine";
import { query } from "./db";
import { describe } from "./errors";
import { LIMITS, hit, windowStart } from "./guard";
import { libraryDoc } from "./sources";
import { hasAudio, inLanes, learnStored, speakUrl } from "./speech";
import { logLine } from "./log";

/**
 * Maintenance (ADR-023), run by the first two health pings (F23) of each day:
 * 1. `cleanup_expired()` deletes data past its retention period.
 * 2. Tours of trusted diagrams (built-in examples, curriculum topics and the newest published library
 *    diagrams) are narrated ahead of time in the default voice, so a student's first play is instant.
 *    Bounded by the time of the ping and by the global daily Polly cap.
 */

type Counts = Record<string, number>;

export interface MaintenanceReport {
  ran: boolean;
  cleanup?: Counts | null;
  prewarm?: { sources: number; steps: number; made: number; complete: boolean };
}

/** One cleanup stops by itself after 5 seconds. */
const CLEANUP_MS = 6_000;

/** Deletes in rounds while rows are left and there is time. The alarm "retention" watches the log line `cleanup failed`. */
async function cleanUp(until: number): Promise<Counts | null> {
  const sum: Counts = {};
  try {
    do {
      const { rows } = await query<{ result: Counts }>(`select public.cleanup_expired() as result`);
      const { more = 0, ...deleted } = rows[0]!.result;
      for (const [name, n] of Object.entries(deleted)) sum[name] = (sum[name] ?? 0) + n;
      sum.more = more;
    } while (sum.more && Date.now() + CLEANUP_MS < until);
    return sum;
  } catch (error) {
    console.error(logLine({ msg: "cleanup failed", ...describe(error) }));
    return null;
  }
}

/** Narrates the tours that have no audio yet, until the time or the day's Polly cap runs out. */
export async function prewarmTours(until: number): Promise<NonNullable<MaintenanceReport["prewarm"]>> {
  const [{ rows }] = await Promise.all([
    query<{ doc: unknown }>(`select doc from public.diagrams where status = 'published' order by updated_at desc limit 40`),
    learnStored(until),
  ]);
  const docs = [...presets().map((p) => p.doc), ...TOPICS.map((t) => t.doc), ...rows.flatMap((r) => libraryDoc(r.doc) ?? [])];
  const steps = docs.flatMap((doc) => buildTour(doc).map((step) => step.text));
  const missing = [...new Set(steps)].filter((text) => !hasAudio(text, DEFAULT_VOICE));
  let made = 0;
  const complete = await inLanes(missing, async (text) => {
    const r = await speakUrl(text, DEFAULT_VOICE, { within: Math.min(8_000, until - Date.now()), marks: true });
    if (r?.made) made++;
    return r !== null;
  });
  return { sources: docs.length, steps: steps.length, made, complete };
}

/** The last day this server instance has nothing left to do for. */
let doneFor = 0;

/** Run the daily jobs if they have not run today. Never throws. */
export async function dailyMaintenance(until: number): Promise<MaintenanceReport> {
  const today = windowStart(new Date(), 86_400).getTime();
  if (doneFor === today) return { ran: false };
  try {
    const { allowed } = await hit("global", LIMITS.maintenanceDaily);
    if (!allowed) {
      doneFor = today;
      return { ran: false };
    }
    const cleanup = await cleanUp(until);
    const prewarm = await prewarmTours(until);
    console.log(logLine({ msg: "daily maintenance", cleanup, prewarm }));
    return { ran: true, cleanup, prewarm };
  } catch (error) {
    console.error(logLine({ msg: "maintenance failed", ...describe(error) }));
    return { ran: false };
  }
}
