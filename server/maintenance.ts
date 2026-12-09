import "server-only";
import { DEFAULT_VOICE, buildTour, presets } from "@unseen/engine";
import { query } from "./db";
import { LIMITS, hit } from "./guard";
import { loadTrustedDoc, type DocSource } from "./sources";
import { speakUrl } from "./speech";

/**
 * Maintenance (ADR-023), run by the first two health pings (F23) of each day:
 * 1. `cleanup_expired()` deletes data past its retention period.
 * 2. Tours of trusted diagrams (built-in examples, published library diagrams and, later,
 *    curriculum topics) are narrated ahead of time in the default voice, so a student's first
 *    play is instant. Bounded by a time budget and by the global daily Polly cap.
 */

export interface MaintenanceReport {
  ran: boolean;
  cleanup?: Record<string, number> | null;
  prewarm?: { sources: number; steps: number; made: number; complete: boolean };
}

const extraSources: Array<() => Promise<DocSource[]>> = [];

/** Let another module (the curriculum) add its own trusted sources to the pre-warm list. */
export function addPrewarmSources(fn: () => Promise<DocSource[]>) {
  extraSources.push(fn);
}

async function prewarmSources(): Promise<DocSource[]> {
  const out: DocSource[] = presets().map((p) => ({ kind: "preset", id: p.doc.id }));
  const { rows } = await query<{ id: string }>(
    `select id from public.diagrams where status = 'published' order by updated_at desc limit 40`,
  );
  out.push(...rows.map((r) => ({ kind: "library" as const, id: r.id })));
  for (const fn of extraSources) out.push(...(await fn().catch(() => [])));
  return out;
}

/** Narrate tours of trusted diagrams in the default voice until the budget runs out. */
export async function prewarmTours(budgetMs: number): Promise<NonNullable<MaintenanceReport["prewarm"]>> {
  const until = Date.now() + budgetMs;
  const sources = await prewarmSources();
  let steps = 0;
  let made = 0;
  for (const source of sources) {
    const loaded = await loadTrustedDoc(source).catch(() => null);
    if (!loaded) continue;
    for (const step of buildTour(loaded.doc, { title: loaded.title })) {
      const left = until - Date.now();
      if (left < 1500) return { sources: sources.length, steps, made, complete: false };
      const r = await speakUrl(step.text, DEFAULT_VOICE, Math.min(left, 8000), { marks: true });
      if (!r) return { sources: sources.length, steps, made, complete: false }; // cap reached or Polly down
      steps++;
      if (r.made) made++;
    }
  }
  return { sources: sources.length, steps, made, complete: true };
}

/** Run the daily jobs if they have not run today. Never throws. */
export async function dailyMaintenance(budgetMs = 12_000): Promise<MaintenanceReport> {
  try {
    const { allowed } = await hit("global", LIMITS.maintenanceDaily);
    if (!allowed) return { ran: false };
    const { rows } = await query<{ result: Record<string, number> }>(`select public.cleanup_expired() as result`).catch((error: unknown) => {
      console.error(JSON.stringify({ msg: "cleanup failed", error: String(error).slice(0, 200) }));
      return { rows: [] as { result: Record<string, number> }[] };
    });
    const cleanup = rows[0]?.result ?? null;
    const prewarm = await prewarmTours(budgetMs);
    console.log(JSON.stringify({ msg: "daily maintenance", cleanup, prewarm }));
    return { ran: true, cleanup, prewarm };
  } catch (error) {
    console.error(JSON.stringify({ msg: "maintenance failed", error: String(error).slice(0, 200) }));
    return { ran: false };
  }
}
