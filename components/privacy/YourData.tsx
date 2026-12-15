"use client";

import { useState } from "react";
import Link from "next/link";

/**
 * Privacy rights on the teacher page (F38, ADR-023): download everything the account holds as
 * JSON, and delete the account with everything it owns. Deleting needs the exact words
 * "delete my account" typed in, so it cannot happen by a stray click or a misheard command.
 */

const PHRASE = "delete my account";

export default function YourData({ onDeleted, setMessage }: { onDeleted: () => void; setMessage: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/me").catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const code = ((await res?.json().catch(() => null)) as { error?: string } | null)?.error;
      setError(code === "sign_in_required" ? "Your sign-in expired. Sign in again." : code === "rate_limited" ? "Too many requests. Try again in an hour." : "Your data could not be downloaded. Try again later.");
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(await res.json(), null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `unseen-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Your data is downloaded as a JSON file: your profile, diagrams, homework with submissions, classes, study classes, tests and photo jobs.");
  }

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (typed.trim().toLowerCase() !== PHRASE) {
      setError(`Type ${PHRASE} exactly to confirm.`);
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/me", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: PHRASE }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setError("Your account was not deleted. Try again later, or write to us from the privacy page.");
      return;
    }
    setMessage("Your account and everything it held are deleted.");
    onDeleted();
  }

  return (
    <section aria-labelledby="data-h">
      <h2 id="data-h">Your data</h2>
      <p>
        Download a copy of everything your account holds, or delete the account and all of it. What is kept and for how long is on the{" "}
        <Link href="/privacy">privacy page</Link>.
      </p>
      {error && <p role="alert">{error}</p>}
      <p>
        <button type="button" onClick={() => void download()} disabled={busy}>
          Download my data
        </button>
      </p>
      {!asking ? (
        <p>
          <button type="button" onClick={() => setAsking(true)} disabled={busy}>
            Delete my account
          </button>
        </p>
      ) : (
        <form onSubmit={(e) => void remove(e)} aria-labelledby="delete-h">
          <h3 id="delete-h">Delete your account</h3>
          <p>
            This deletes your profile, diagrams, homework and every student submission, live and study classes with their students and results, and your photo jobs, at once and
            for good. Download your data first if you want a copy.
          </p>
          <p>
            <label htmlFor="delete-confirm">Type {PHRASE} to confirm</label>{" "}
            <input id="delete-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </p>
          <p>
            <button type="submit" disabled={busy}>
              Delete my account for good
            </button>{" "}
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                setTyped("");
                setError("");
              }}
            >
              Keep my account
            </button>
          </p>
        </form>
      )}
    </section>
  );
}
