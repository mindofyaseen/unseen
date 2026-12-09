import "server-only";
import { circuitLandmarks, repairTactileDoc, solveCircuit, verifyTactileDoc, type VerificationReport } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { models } from "../aws";
import { query } from "../db";
import { readImage } from "../media";
import { windowStart } from "../guard";
import { combineConfidence, crosscheck, type CrosscheckResult } from "./crosscheck";
import { isTransient } from "./converse";
import { extractTactileDoc } from "./extract";
import { checkSpokenText } from "./spoken";

/**
 * The Photo to Tactile job pipeline (ADR-004): short idempotent steps the client drives,
 * each well under the 60 second server limit, with all state in public.ai_jobs.
 */

export type JobStatus = "created" | "extracting" | "extracted" | "checking" | "done" | "failed";

export interface JobRow {
  id: string;
  requester: string;
  image_key: string;
  image_sha256: string | null;
  hint: string | null;
  status: JobStatus;
  doc: TactileDoc | null;
  report: VerificationReport | null;
  crosscheck: CrosscheckResult | null;
  confidence: "high" | "medium" | "low" | null;
  models: string[];
  cost_micros: string;
  error: string | null;
  created_at: string;
}

/** What clients see. Never includes the requester hash. */
export function publicJob(row: JobRow) {
  return {
    id: row.id,
    status: row.status,
    confidence: row.confidence,
    doc: row.doc,
    report: row.report ? { checks: row.report.checks, summary: row.report.summary, confidence: row.report.confidence } : null,
    crosscheck: row.crosscheck,
    error: row.error,
    createdAt: row.created_at,
  };
}

export async function createJob(requester: string, imageKey: string, hint?: string): Promise<JobRow> {
  const { rows } = await query<JobRow>(
    `insert into public.ai_jobs (requester, image_key, hint) values ($1, $2, $3) returning *`,
    [requester, imageKey, hint ?? null],
  );
  return rows[0]!;
}

export async function getJob(id: string): Promise<JobRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { rows } = await query<JobRow>(`select * from public.ai_jobs where id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Atomically move a job from one status to another. Returns null when another request got there first.
 * A job left in the target "working" status for over 90 seconds (its function was stopped at the
 * 60 second limit) may be taken over again, so a retry always makes progress.
 */
async function transition(id: string, from: JobStatus[], to: JobStatus): Promise<JobRow | null> {
  const { rows } = await query<JobRow>(
    `update public.ai_jobs set status = $3, updated_at = now()
     where id = $1 and (status = any($2) or (status = $3 and updated_at < now() - interval '90 seconds'))
     returning *`,
    [id, from, to],
  );
  return rows[0] ?? null;
}

async function fail(id: string, error: string): Promise<void> {
  await query(`update public.ai_jobs set status = 'failed', error = $2, updated_at = now() where id = $1`, [id, error.slice(0, 1000)]);
}

// ---------------------------------------------------------------- budget circuit breaker

const dailyBudgetMicros = () => Math.round(Number(process.env.UNSEEN_AI_DAILY_BUDGET_USD ?? "5") * 1_000_000);

export async function budgetAvailable(now = new Date()): Promise<boolean> {
  const { rows } = await query<{ cost: string }>(
    `select coalesce(sum(cost_micros), 0) as cost from public.usage_counters
     where subject = 'global' and bucket = 'ai_cost' and window_start = $1`,
    [windowStart(now, 86_400)],
  );
  return Number(rows[0]?.cost ?? 0) < dailyBudgetMicros();
}

export async function spend(costMicros: number, now = new Date()): Promise<void> {
  if (costMicros <= 0) return;
  await query(
    `insert into public.usage_counters (subject, bucket, window_start, count, cost_micros)
     values ('global', 'ai_cost', $1, 1, $2)
     on conflict (subject, bucket, window_start)
     do update set count = public.usage_counters.count + 1, cost_micros = public.usage_counters.cost_micros + excluded.cost_micros`,
    [windowStart(now, 86_400), costMicros],
  );
}

async function recordUsage(id: string, model: string, inputTokens: number, outputTokens: number, cost: number) {
  await query(
    `update public.ai_jobs set models = array_append(models, $2), input_tokens = input_tokens + $3,
       output_tokens = output_tokens + $4, cost_micros = cost_micros + $5, updated_at = now() where id = $1`,
    [id, model, inputTokens, outputTokens, cost],
  );
  await spend(cost);
}

// ---------------------------------------------------------------- steps

export { isTransient };

export type StepResult = { ok: true; job: JobRow } | { ok: false; status: number; error: string };

/** Step 1: extract with the vision model (or reuse a finished job for the same image). */
export async function runExtract(id: string): Promise<StepResult> {
  const job = await transition(id, ["created"], "extracting");
  if (!job) {
    const current = await getJob(id);
    if (!current) return { ok: false, status: 404, error: "not_found" };
    return { ok: true, job: current }; // already past this step: idempotent
  }

  try {
    const image = await readImage(job.image_key);
    await query(`update public.ai_jobs set image_sha256 = $2 where id = $1`, [id, image.sha256]);

    // Same image and hint already converted with high confidence: reuse it at zero cost.
    // Lower-confidence results are never reused, so a retry gets a fresh extraction.
    const { rows: cached } = await query<JobRow>(
      `select * from public.ai_jobs
       where image_sha256 = $1 and status = 'done' and confidence = 'high' and id <> $2
         and coalesce(hint, '') = coalesce($3, '')
       order by created_at desc limit 1`,
      [image.sha256, id, job.hint],
    );
    if (cached[0]?.doc) {
      const c = cached[0];
      const doc = { ...c.doc!, id };
      const { rows } = await query<JobRow>(
        `update public.ai_jobs set status = 'done', doc = $2, report = $3, crosscheck = $4, confidence = $5, updated_at = now()
         where id = $1 returning *`,
        [id, doc, c.report, c.crosscheck, c.confidence],
      );
      return { ok: true, job: rows[0]! };
    }

    if (!(await budgetAvailable())) {
      await query(`update public.ai_jobs set status = 'created', updated_at = now() where id = $1`, [id]);
      return { ok: false, status: 503, error: "daily_ai_budget_reached" };
    }

    const result = await extractTactileDoc({ image: image.bytes, format: image.format, id, jobId: id, hint: job.hint ?? undefined });
    await recordUsage(id, result.usage.model, result.usage.inputTokens, result.usage.outputTokens, result.usage.costMicros);
    if (!result.ok && result.timedOut) {
      await query(`update public.ai_jobs set status = 'created', updated_at = now() where id = $1 and status = 'extracting'`, [id]);
      return { ok: false, status: 503, error: "model_busy_retry" };
    }
    if (!result.ok) {
      await fail(id, result.issues ? `${result.error}: ${result.issues.map((i) => `${i.path} ${i.message}`).join("; ")}` : result.error);
      return { ok: false, status: 422, error: "extraction_failed" };
    }
    const doc = { ...result.doc, meta: { ...result.doc.meta, source: { kind: "photo" as const, imageKey: job.image_key } } };
    const { rows } = await query<JobRow>(
      `update public.ai_jobs set status = 'extracted', doc = $2, updated_at = now() where id = $1 returning *`,
      [id, doc],
    );
    return { ok: true, job: rows[0]! };
  } catch (error) {
    console.error(JSON.stringify({ msg: "extract step failed", id, error: String(error) }));
    if (isTransient(error)) {
      // Slow or throttled model: put the job back so a retry of this step starts fresh.
      await query(`update public.ai_jobs set status = 'created', updated_at = now() where id = $1 and status = 'extracting'`, [id]);
      return { ok: false, status: 503, error: "model_busy_retry" };
    }
    await fail(id, "The diagram could not be read. Try a sharper, straight-on photo.");
    return { ok: false, status: 502, error: "extraction_error" };
  }
}

/** Step 2: deterministic verification plus the cross-model review, then the final confidence. */
export async function runCheck(id: string): Promise<StepResult> {
  const job = await transition(id, ["extracted"], "checking");
  if (!job) {
    const current = await getJob(id);
    if (!current) return { ok: false, status: 404, error: "not_found" };
    if (current.status === "created" || current.status === "extracting") return { ok: false, status: 409, error: "not_extracted_yet" };
    return { ok: true, job: current };
  }

  try {
    const parsed = parseTactileDoc(job.doc);
    if (!parsed.ok) {
      await fail(id, "Stored document is invalid");
      return { ok: false, status: 500, error: "invalid_document" };
    }
    // M4: fix what is safe to fix without the image (doubled junctions, wire stubs, near-right angles).
    const repaired = repairTactileDoc(parsed.doc);
    const repairedOk = parseTactileDoc(repaired.doc);
    let doc = repairedOk.ok ? repairedOk.doc : parsed.doc;
    const report = verifyTactileDoc(doc);
    if (repairedOk.ok) {
      for (const a of repaired.actions) {
        report.checks.push({ id: a.id, status: "pass", message: a.message });
        report.summary.pass++;
      }
    }
    // At this point job.models holds only the extraction calls; the last one read the photo.
    const extractor = job.models[job.models.length - 1];
    const usedFallback = !!extractor && !job.models.includes(models.extract()[0]!);

    // Replace function landmarks with the ones computed from the math.
    if (report.correctedLandmarks.length) {
      const fnIds = new Set(doc.elements.filter((e) => e.type === "function").map((e) => e.id));
      const keep = doc.landmarks.filter((lm) => !lm.on?.some((ref) => fnIds.has(ref)));
      doc = { ...doc, landmarks: [...keep, ...report.correctedLandmarks] };
    }

    // Circuits: replace guessed node labels with exact voltages and currents from the solver.
    if (doc.elements.some((e) => e.type === "edge" && e.component && e.component !== "wire")) {
      const solution = solveCircuit(doc);
      if (solution.ok) {
        const ids = new Set(doc.elements.filter((e) => e.type === "node" || e.type === "edge").map((e) => e.id));
        const keep = doc.landmarks.filter((lm) => !lm.on?.some((ref) => ids.has(ref)) && lm.kind !== "node");
        doc = { ...doc, landmarks: [...keep, ...circuitLandmarks(doc, solution)] };
        report.checks.push({ id: "circuit.solved", status: "pass", message: "Voltages and currents were computed exactly from the circuit" });
      } else {
        report.checks.push({ id: "circuit.solved", status: "warn", message: `Voltages could not be computed: ${solution.reason}` });
        report.summary.warn++;
      }
    }

    // WA-2: text read from the photo must not carry instructions, links or unsafe content to students.
    const spoken = await checkSpokenText(doc);
    doc = spoken.doc;
    const spokenCapped = spoken.dropped.length > 0 || spoken.guardrail === "error";
    if (spoken.dropped.length) {
      report.checks.push({
        id: "spoken.filtered",
        status: "warn",
        message: `${spoken.dropped.length} spoken text ${spoken.dropped.length === 1 ? "field was" : "fields were"} removed because ${spoken.dropped.length === 1 ? "it" : "they"} looked like instructions, links or unsafe text. A teacher should check the wording.`,
      });
      report.summary.warn++;
    } else if (spoken.guardrail === "error") {
      report.checks.push({ id: "spoken.unchecked", status: "warn", message: "The spoken text could not be safety checked. A teacher should read it first." });
      report.summary.warn++;
    } else if (spoken.masked) {
      report.checks.push({ id: "spoken.masked", status: "pass", message: "Personal details in the photo text were hidden." });
      report.summary.pass++;
    }

    let review: CrosscheckResult | null = null;
    if (await budgetAvailable()) {
      try {
        const image = await readImage(job.image_key);
        const cc = await crosscheck({ image: image.bytes, format: image.format, doc, deadline: Date.now() + 45_000, jobId: id, extractor });
        await recordUsage(id, cc.usage.model, cc.usage.inputTokens, cc.usage.outputTokens, cc.usage.costMicros);
        if (cc.ok) review = cc.result;
      } catch (error) {
        console.error(JSON.stringify({ msg: "crosscheck failed", id, error: String(error) }));
      }
    }

    const confidence = combineConfidence(report.confidence, doc.meta.confidence, review, usedFallback || spokenCapped);
    if (usedFallback) {
      report.checks.push({ id: "model.fallback", status: "warn", message: `The primary model was busy, so ${extractor} read this photo. A teacher should glance at it.` });
      report.summary.warn++;
    }
    doc = {
      ...doc,
      meta: { ...doc.meta, confidence, verification: { status: confidence === "high" ? "ai_verified" : "draft", report: { summary: report.summary } } },
    };
    const { rows } = await query<JobRow>(
      `update public.ai_jobs set status = 'done', doc = $2, report = $3, crosscheck = $4, confidence = $5, updated_at = now()
       where id = $1 returning *`,
      [id, doc, report, review, confidence],
    );
    return { ok: true, job: rows[0]! };
  } catch (error) {
    console.error(JSON.stringify({ msg: "check step failed", id, error: String(error) }));
    await fail(id, "Verification failed");
    return { ok: false, status: 500, error: "check_error" };
  }
}
