/**
 * The one client for uploads and AI jobs (ADR-004, ADR-037), used by Photo, Page lesson and Audio
 * book. Each step reports only real stages; every failure comes back as a code for `errors.ts`.
 */

import { PipelineError } from "./errors";

export interface Job {
  id: string;
  status:
    "created" | "extracting" | "extracted" | "checking" | "done" | "failed";
  confidence: "high" | "medium" | "low" | null;
  doc: unknown;
  report: {
    checks: { id: string; status: "pass" | "warn" | "fail"; message: string }[];
  } | null;
  crosscheck: {
    agreement: number | null;
    mismatches: { question: string; expected: string; got: string }[];
  } | null;
  error: string | null;
}

/** The real stages, named as the page says them. */
export type Stage = "uploading" | "reading" | "checking";
export const STAGE_WORDS: Record<Stage, string> = {
  uploading: "Uploading the photo",
  reading: "Reading the diagram",
  checking: "Checking the result",
};

const MAX_SIDE = 2048;

/** Downscale to at most 2048 px on the long side and re-encode, keeping uploads small and fast. */
export async function prepareImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PipelineError("picture_unreadable");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (
    scale === 1 &&
    file.size < 3_000_000 &&
    (file.type === "image/png" || file.type === "image/jpeg")
  )
    return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new PipelineError("upload_refused"))),
      "image/jpeg",
      0.9,
    ),
  );
}

async function postJson<T>(
  url: string,
  body?: unknown,
): Promise<{
  ok: boolean;
  status: number;
  data: T;
  retryAfter: string | null;
}> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res) throw new PipelineError("unavailable");
  return {
    ok: res.ok,
    status: res.status,
    data: (await res.json().catch(() => ({}))) as T,
    retryAfter: res.headers.get("retry-after"),
  };
}

/** Resize and upload a picture; returns its upload key. */
export async function uploadImage(file: Blob): Promise<string> {
  const blob = await prepareImage(file);
  const up = await postJson<{
    key: string;
    url: string;
    fields: Record<string, string>;
    error?: string;
  }>("/api/uploads", { contentType: blob.type || "image/jpeg" });
  if (!up.ok)
    throw new PipelineError(
      up.data.error ?? (up.status === 503 ? "unavailable" : "upload_refused"),
      up.retryAfter,
    );
  const form = new FormData();
  for (const [k, v] of Object.entries(up.data.fields)) form.append(k, v);
  form.append("file", blob);
  const s3 = await fetch(up.data.url, { method: "POST", body: form }).catch(
    () => null,
  );
  if (!s3?.ok) throw new PipelineError("upload_failed");
  return up.data.key;
}

/** Run one job step to its end, or throw the reason it had none. */
async function runStep(
  id: string,
  name: "extract" | "check",
  until: Job["status"][],
): Promise<Job> {
  // The step streams: HTTP 200 always, a failure carries `error` and `httpStatus` in the body.
  const r = await postJson<Job & { error?: string; httpStatus?: number }>(
    `/api/ai/jobs/${id}/${name}`,
  );
  if (r.ok && !r.data.httpStatus) return r.data;
  if (r.data.error) throw new PipelineError(r.data.error, r.retryAfter);
  // A gateway that gave up says nothing about the job: the server may still be at work, so ask for it.
  if (r.status !== 502 && r.status !== 504)
    throw new PipelineError("unavailable");
  for (let i = 0; i < 30; i++) {
    await new Promise((res) => setTimeout(res, 2000));
    const job = (await fetch(`/api/ai/jobs/${id}`)
      .then((x) => x.json())
      .catch(() => null)) as Job | null;
    if (job?.status === "failed")
      throw new PipelineError(
        name === "extract" ? "extraction_failed" : "check_error",
      );
    if (job && until.includes(job.status)) return job;
  }
  throw new PipelineError("timed_out");
}

/**
 * Upload a picture and convert it: create the job, read the diagram, check it. `onStage` hears each
 * real stage as it starts. A busy model gets one more try.
 */
export async function convert(
  source: Blob | string,
  hint: string | undefined,
  onStage: (stage: Stage) => void,
): Promise<Job> {
  let imageKey = typeof source === "string" ? source : null;
  if (!imageKey) {
    onStage("uploading");
    imageKey = await uploadImage(source as Blob);
  }
  const created = await postJson<Job & { error?: string }>("/api/ai/jobs", {
    imageKey,
    hint: hint?.trim() || undefined,
  });
  if (!created.ok)
    throw new PipelineError(
      created.data.error ?? "unavailable",
      created.retryAfter,
    );
  onStage("reading");
  let job: Job;
  try {
    job = await runStep(created.data.id, "extract", [
      "extracted",
      "checking",
      "done",
    ]);
  } catch (error) {
    if (!(error instanceof PipelineError && error.code === "model_busy_retry"))
      throw error;
    job = await runStep(created.data.id, "extract", [
      "extracted",
      "checking",
      "done",
    ]);
  }
  onStage("checking");
  return runStep(job.id, "check", ["done"]);
}

/** Read a whole page photo into a lesson (one AI job). */
export async function readPage<T>(imageKey: string): Promise<T> {
  const r = await postJson<{ lesson?: T; error?: string; httpStatus?: number }>(
    "/api/ai/page",
    { imageKey },
  );
  if (!r.ok || !r.data.lesson)
    throw new PipelineError(
      r.data.error ?? (r.status === 504 ? "timed_out" : "unavailable"),
      r.retryAfter,
    );
  return r.data.lesson;
}
