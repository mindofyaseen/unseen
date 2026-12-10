/** Photo to Tactile client helpers shared by the Photo and Page lesson pages (ADR-004, ADR-037). */

export type Job = {
  id: string;
  status: "created" | "extracting" | "extracted" | "checking" | "done" | "failed";
  confidence: "high" | "medium" | "low" | null;
  doc: { meta: { title: string }; narration?: { summary?: string } } | null;
  report: { checks: { id: string; status: "pass" | "warn" | "fail"; message: string }[] } | null;
  crosscheck: { agreement: number | null; mismatches: { question: string; expected: string; got: string }[] } | null;
  error: string | null;
};

const MAX_SIDE = 2048;

/** Downscale to at most 2048 px on the long side and re-encode, keeping uploads small and fast. */
export async function prepareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 3_000_000 && (file.type === "image/png" || file.type === "image/jpeg")) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.9));
}

export async function postJson<T>(url: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

/** Run one pipeline step; if the gateway times out, the server keeps working, so poll the job. */
export async function step(id: string, name: "extract" | "check", until: Job["status"][]): Promise<Job> {
  // The step streams: HTTP 200 always, a failure carries `error` and `httpStatus` in the body.
  const r = await postJson<Job & { error?: string; httpStatus?: number }>(`/api/ai/jobs/${id}/${name}`);
  if (r.ok && !r.data.httpStatus) return r.data;
  const code = r.data.httpStatus ?? r.status;
  if (code !== 502 && code !== 504) throw new Error(r.data.error ?? `step failed (${code})`);
  for (let i = 0; i < 30; i++) {
    await new Promise((res) => setTimeout(res, 2000));
    const job = (await (await fetch(`/api/ai/jobs/${id}`)).json()) as Job;
    if (until.includes(job.status) || job.status === "failed") return job;
  }
  throw new Error("timed out");
}

/** Resize and upload a photo; returns the upload key. */
export async function uploadImage(file: File): Promise<string> {
  const blob = await prepareImage(file);
  const up = await postJson<{ key: string; url: string; fields: Record<string, string>; error?: string }>("/api/uploads", { contentType: blob.type || "image/jpeg" });
  if (!up.ok) throw new Error(up.data.error ?? "upload refused");
  const form = new FormData();
  for (const [k, v] of Object.entries(up.data.fields)) form.append(k, v);
  form.append("file", blob);
  const s3 = await fetch(up.data.url, { method: "POST", body: form });
  if (!s3.ok) throw new Error("upload failed");
  return up.data.key;
}

/** Create a job for an uploaded image and run extract then check, with one retry when the AI service is busy. */
export async function convert(imageKey: string, hint: string | undefined, onProgress: (text: string) => void): Promise<Job> {
  const created = await postJson<Job & { error?: string }>("/api/ai/jobs", { imageKey, hint: hint || undefined });
  if (!created.ok) throw new Error(created.data.error ?? "could not start");
  onProgress("Reading the diagram. This takes about 20 seconds.");
  let current: Job;
  try {
    current = await step(created.data.id, "extract", ["extracted", "checking", "done"]);
  } catch (error) {
    if (!(error instanceof Error && error.message === "model_busy_retry")) throw error;
    onProgress("The AI service is busy. Trying once more.");
    current = await step(created.data.id, "extract", ["extracted", "checking", "done"]);
  }
  if (current.status === "failed") throw new Error(current.error ?? "extraction failed");
  onProgress("Checking the result with the math and a second AI model.");
  return step(current.id, "check", ["done"]);
}
