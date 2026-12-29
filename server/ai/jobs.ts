import "server-only";
import { processTactileDoc, type VerificationReport } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { models } from "../aws";
import { query } from "../db";
import { ApiError, describe, found, isTemporary } from "../errors";
import { readImage } from "../media";
import { budgetAvailable } from "./budget";
import { categoryConfidence } from "./categories";
import { combineConfidence, crosscheck, type CrosscheckResult } from "./crosscheck";
import { extractTactileDoc, type ExtractUsage } from "./extract";
import { checkSpokenText } from "./spoken";
import { logLine } from "../log";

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
  /** The code of the failure that ended the job. */
  error: string | null;
  created_at: string;
}

/**
 * What clients see. Never the requester's hash or the photo's storage key: whoever has the key can have
 * the photo read again. Jobs made before 2026-12-23 may still hold it in their document.
 */
export function publicJob(row: JobRow) {
  const { doc } = row;
  return {
    id: row.id,
    status: row.status,
    confidence: row.confidence,
    doc: doc?.meta.source ? { ...doc, meta: { ...doc.meta, source: { kind: doc.meta.source.kind } } } : doc,
    report: row.report ? { checks: row.report.checks, summary: row.report.summary, confidence: row.report.confidence } : null,
    crosscheck: row.crosscheck,
    error: row.error,
    createdAt: row.created_at,
  };
}

/** `ownerId` is the signed-in teacher, if there is one: the job then goes with the account (ADR-023). */
export async function createJob(input: { requester: string; ownerId: string | null; imageKey: string; hint?: string }): Promise<JobRow> {
  const { rows } = await query<JobRow>(
    `insert into public.ai_jobs (requester, owner_id, image_key, hint) values ($1, $2, $3, $4) returning *`,
    [input.requester, input.ownerId, input.imageKey, input.hint ?? null],
  );
  return rows[0]!;
}

export async function getJob(id: string): Promise<JobRow | null> {
  const { rows } = await query<JobRow>(`select * from public.ai_jobs where id = $1`, [id]);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- steps

/** The time one step may take. The platform stops a function after 60 seconds. */
const STEP_MS = 50_000;

const STEPS = {
  extract: { from: "created", during: "extracting" },
  check: { from: "extracted", during: "checking" },
} as const satisfies Record<string, { from: JobStatus; during: JobStatus }>;

/**
 * Runs one step of a job, if no other request does. A job that is past the step comes back as it is, so
 * a repeated request is harmless. A step whose function was stopped may be taken over after 90 seconds.
 *
 * A fault that passes puts the job back where it was, for the next try. Any other failure ends the job
 * and stays in it as a code.
 */
async function runStep(id: string, name: keyof typeof STEPS, work: (job: JobRow, deadline: number) => Promise<JobRow>): Promise<JobRow> {
  const { from, during } = STEPS[name];
  const deadline = Date.now() + STEP_MS;
  const { rows } = await query<JobRow>(
    `update public.ai_jobs set status = $3, updated_at = now()
      where id = $1 and (status = $2 or (status = $3 and updated_at < now() - interval '90 seconds')) returning *`,
    [id, from, during],
  );
  if (!rows[0]) {
    const job = found(await getJob(id));
    if (job.status === "failed") throw new ApiError(422, job.error ?? "internal_error");
    if (name === "check" && (job.status === "created" || job.status === "extracting")) throw new ApiError(409, "not_extracted_yet");
    return job;
  }
  try {
    return await work(rows[0], deadline);
  } catch (error) {
    const reason = reasonFor(error);
    const again = isTemporary(reason);
    await query(`update public.ai_jobs set status = $2, error = $3, updated_at = now() where id = $1 and status = $4`, [id, again ? from : "failed", again ? null : reason.code, during]);
    throw reason;
  }
}

function reasonFor(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (isTemporary(error)) return new ApiError(503, "model_busy_retry", { retryAfter: 5, cause: error });
  // Bedrock refuses a picture it cannot open. The call's own log line has the reason.
  if ((error as Error).name === "ValidationException") return new ApiError(422, "extraction_failed");
  return new ApiError(500, "internal_error", { cause: error });
}

/** Ends a job with its result and, when a second model looked at it, what that cost. */
async function finish(id: string, result: { doc: TactileDoc; report: VerificationReport | null; crosscheck: CrosscheckResult | null; confidence: JobRow["confidence"] }, usage?: ExtractUsage): Promise<JobRow> {
  const paid = usage && usage.inputTokens > 0 ? usage : null;
  const { rows } = await query<JobRow>(
    `update public.ai_jobs set status = 'done', doc = $2, report = $3, crosscheck = $4, confidence = $5, error = null, updated_at = now(),
       models = models || $6::text[], input_tokens = input_tokens + $7, output_tokens = output_tokens + $8, cost_micros = cost_micros + $9
     where id = $1 returning *`,
    [id, result.doc, result.report, result.crosscheck, result.confidence, paid ? [paid.model] : [], paid?.inputTokens ?? 0, paid?.outputTokens ?? 0, paid?.costMicros ?? 0],
  );
  return rows[0]!;
}

/** Step 1: extract with the vision model (or reuse a finished job for the same image). */
export const runExtract = (id: string): Promise<JobRow> => runStep(id, "extract", extract);

async function extract(job: JobRow, deadline: number): Promise<JobRow> {
  const image = await readImage(job.image_key);
  // Same image and hint already converted with high confidence: reuse it at zero cost.
  // Lower-confidence results are never reused, so a retry gets a fresh extraction.
  const [{ rows: same }, budget] = await Promise.all([
    query<JobRow>(
      `select * from public.ai_jobs
        where image_sha256 = $1 and status = 'done' and confidence = 'high' and id <> $2 and coalesce(hint, '') = coalesce($3, '')
        order by created_at desc limit 1`,
      [image.sha256, job.id, job.hint],
    ),
    budgetAvailable(),
    query(`update public.ai_jobs set image_sha256 = $2 where id = $1`, [job.id, image.sha256]),
  ]);
  const known = same[0];
  if (known?.doc) return finish(job.id, { doc: { ...known.doc, id: job.id }, report: known.report, crosscheck: known.crosscheck, confidence: known.confidence });
  if (!budget) throw new ApiError(503, "daily_ai_budget_reached");

  const result = await extractTactileDoc({ image: image.bytes, format: image.format, id: job.id, jobId: job.id, hint: job.hint ?? undefined, deadline });
  const { usage } = result;
  if (usage.inputTokens > 0) {
    await query(
      `update public.ai_jobs set models = array_append(models, $2), input_tokens = input_tokens + $3, output_tokens = output_tokens + $4, cost_micros = cost_micros + $5 where id = $1`,
      [job.id, usage.model, usage.inputTokens, usage.outputTokens, usage.costMicros],
    );
  }
  if (!result.ok) {
    if (result.timedOut) throw new ApiError(503, "model_busy_retry", { retryAfter: 5 });
    console.warn(logLine({ msg: "photo not extracted", id: job.id, reason: result.error, issues: result.issues?.slice(0, 10).map((i) => `${i.path} ${i.message}`) }));
    throw new ApiError(422, "extraction_failed");
  }
  const { rows } = await query<JobRow>(`update public.ai_jobs set status = 'extracted', doc = $2, updated_at = now() where id = $1 returning *`, [job.id, result.doc]);
  return rows[0]!;
}

/** Step 2: deterministic verification plus the cross-model review, then the final confidence. */
export const runCheck = (id: string): Promise<JobRow> => runStep(id, "check", check);

async function check(job: JobRow, deadline: number): Promise<JobRow> {
  const parsed = parseTactileDoc(job.doc);
  if (!parsed.ok) throw new Error("The stored document is not valid");
  // Repair, verify and compute landmarks (packages/engine/src/process.ts, shared with tools/eval).
  const { doc: repaired, report } = processTactileDoc(parsed.doc);
  const note = (status: "pass" | "warn", id: string, message: string) => {
    report.checks.push({ id, status, message });
    report.summary[status]++;
  };

  // The reviewer gets the filtered document, so the photo and the budget are read while the words are checked.
  const [spoken, image, budget] = await Promise.all([
    checkSpokenText(repaired, undefined, deadline),
    readImage(job.image_key).catch((error: unknown) => {
      console.error(logLine({ msg: "photo not read for review", id: job.id, ...describe(error) }));
      return null;
    }),
    budgetAvailable(),
  ]);

  // WA-2: text read from the photo must not carry instructions, links or unsafe content to students.
  if (!spoken.doc.elements.length) throw new ApiError(422, "extraction_failed");
  const one = spoken.dropped.length === 1;
  if (spoken.dropped.length) {
    note("warn", "spoken.filtered", `${spoken.dropped.length} spoken text ${one ? "field was" : "fields were"} removed because ${one ? "it" : "they"} looked like instructions, links or unsafe text. A teacher should check the wording.`);
  } else if (spoken.guardrail === "unchecked") {
    note("warn", "spoken.unchecked", "The spoken text could not be safety checked. A teacher should read it first.");
  } else if (spoken.masked) {
    note("pass", "spoken.masked", "Personal details in the photo text were hidden.");
  }

  // Until this step ends, job.models holds only the extraction calls; the last one read the photo.
  const extractor = job.models.at(-1);
  const usedFallback = !!extractor && !job.models.includes(models.extract()[0]!);
  if (usedFallback) note("warn", "model.fallback", `The primary model was busy, so ${extractor} read this photo. A teacher should glance at it.`);

  let review: CrosscheckResult | null = null;
  let usage: ExtractUsage | undefined;
  let reviewed = false;
  if (image && budget) {
    try {
      const answer = await crosscheck({ image: image.bytes, format: image.format, doc: spoken.doc, deadline, jobId: job.id, extractor });
      usage = answer.usage;
      reviewed = answer.ok;
      if (answer.ok) review = answer.result;
    } catch (error) {
      console.error(logLine({ msg: "crosscheck failed", id: job.id, ...describe(error) }));
    }
  }
  if (!reviewed) note("warn", "review.missing", "The second model could not look at this photo. A teacher should compare the diagram with it.");

  const capped = usedFallback || spoken.dropped.length > 0 || spoken.guardrail === "unchecked";
  const combined = combineConfidence(report.confidence, spoken.doc.meta.confidence, review, capped);
  // Module 6.2: shapes read from a photo are often wrong, so geometry gets its own honest level.
  // Only for photos: an equation, a template or a person's own drawing is exact.
  const fromPhoto = spoken.doc.meta.source?.kind === "photo";
  const kinds = fromPhoto ? categoryConfidence(spoken.doc, combined) : null;
  const confidence = kinds?.overall ?? combined;
  if (kinds?.geometry) note("warn", "geometry.photo", kinds.categories.find((c) => c.category === "geometry")!.reason);
  const doc: TactileDoc = {
    ...spoken.doc,
    meta: {
      ...spoken.doc.meta,
      confidence,
      ...(kinds ? { categoryConfidence: kinds.categories } : {}),
      verification: { status: confidence === "high" ? "ai_verified" : "draft", report: { summary: report.summary } },
    },
  };
  return finish(job.id, { doc, report, crosscheck: review, confidence }, usage);
}
