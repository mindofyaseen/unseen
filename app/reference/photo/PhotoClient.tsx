"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { parseTactileDoc } from "@unseen/tactile-schema";
import DiagramCanvas from "../../_preview/DiagramCanvas";

/**
 * Reference Photo to Tactile client (F05, F07). Shows the exact call sequence the real UI uses:
 * resize in the browser, presigned S3 upload, create job, extract, check (ADR-004).
 */

type Job = {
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
async function prepareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 3_000_000 && (file.type === "image/png" || file.type === "image/jpeg")) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.9));
}

async function postJson<T>(url: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

/** Run one pipeline step; if the gateway times out, the server keeps working, so poll the job. */
async function step(id: string, name: "extract" | "check", until: Job["status"][]): Promise<Job> {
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

export default function PhotoClient() {
  const [progress, setProgress] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function run() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setProgress("Choose a photo or screenshot first.");
      return;
    }
    setBusy(true);
    setJob(null);
    try {
      setProgress("Preparing the image.");
      const blob = await prepareImage(file);
      const contentType = blob.type || "image/jpeg";

      setProgress("Uploading.");
      const up = await postJson<{ key: string; url: string; fields: Record<string, string>; error?: string }>("/api/uploads", { contentType });
      if (!up.ok) throw new Error(up.data.error ?? "upload refused");
      const form = new FormData();
      for (const [k, v] of Object.entries(up.data.fields)) form.append(k, v);
      form.append("file", blob);
      const s3 = await fetch(up.data.url, { method: "POST", body: form });
      if (!s3.ok) throw new Error("upload failed");

      const created = await postJson<Job & { error?: string }>("/api/ai/jobs", { imageKey: up.data.key, hint: hint || undefined });
      if (!created.ok) throw new Error(created.data.error ?? "could not start");

      setProgress("Reading the diagram. This takes about 20 seconds.");
      let current: Job;
      try {
        current = await step(created.data.id, "extract", ["extracted", "checking", "done"]);
      } catch (error) {
        // model_busy_retry: the AI service was slow; one automatic retry.
        if (!(error instanceof Error && error.message === "model_busy_retry")) throw error;
        setProgress("The AI service is busy. Trying once more.");
        current = await step(created.data.id, "extract", ["extracted", "checking", "done"]);
      }
      if (current.status === "failed") throw new Error(current.error ?? "extraction failed");

      setProgress("Checking the result with the math and a second AI model.");
      current = await step(current.id, "check", ["done"]);
      setJob(current);
      setProgress(current.status === "done" ? `Done. Confidence ${current.confidence}.` : `Failed: ${current.error}`);
    } catch (error) {
      setProgress(`Something went wrong: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main">
      <h1>Photo to Tactile</h1>
      <p>Take a photo of a graph or circuit in a textbook. Unseen turns it into a diagram you can explore by sound.</p>

      <p>
        <label>
          Photo or screenshot <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" />
        </label>
      </p>
      <p>
        <label>
          Optional context for the AI <input type="text" maxLength={500} value={hint} onChange={(e) => setHint(e.target.value)} placeholder="For example: Grade 9 physics, page 42" />
        </label>
      </p>
      <button type="button" onClick={() => void run()} disabled={busy} aria-disabled={busy}>
        {busy ? "Working" : "Convert"}
      </button>

      <p role="status" aria-live="polite">
        {progress}
      </p>

      {job?.status === "done" && job.doc && (
        <section aria-labelledby="result-heading">
          <h2 id="result-heading">{job.doc.meta.title}</h2>
          {(() => {
            const parsed = parseTactileDoc(job.doc);
            return parsed.ok ? <DiagramCanvas doc={parsed.doc} /> : null;
          })()}
          <p>{job.doc.narration?.summary}</p>
          <p>
            <strong>Confidence: {job.confidence}.</strong>{" "}
            {job.confidence === "high" ? "Every check agreed." : job.confidence === "medium" ? "Mostly right. A teacher should glance at it." : "Probably wrong somewhere. A teacher must review it before a student relies on it."}
          </p>
          <h3>Checks</h3>
          <ul className="pv-checks">
            {job.report?.checks.map((c, i) => (
              <li key={i} className={`pv-check-${c.status}`}>
                {c.status}: {c.message}
              </li>
            ))}
            {job.crosscheck?.mismatches.map((m, i) => (
              <li key={`m${i}`}>
                Second model disagreed. {m.question} Expected {m.expected}, it saw {m.got}.
              </li>
            ))}
          </ul>
          <p>
            <Link href={`/reference/explore?job=${job.id}`}>Explore this diagram by sound</Link>
          </p>
        </section>
      )}
    </main>
  );
}
