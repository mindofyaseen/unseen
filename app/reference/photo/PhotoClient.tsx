"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { parseTactileDoc } from "@unseen/tactile-schema";
import DiagramCanvas from "../../_preview/DiagramCanvas";
import { convert, uploadImage, type Job } from "./pipeline";

/**
 * Reference Photo to Tactile client (F05, F07). Shows the exact call sequence the real UI uses:
 * resize in the browser, presigned S3 upload, create job, extract, check (ADR-004).
 */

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
      setProgress("Uploading.");
      const imageKey = await uploadImage(file);
      const current = await convert(imageKey, hint, setProgress);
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
