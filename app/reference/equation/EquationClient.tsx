"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { TactileDoc } from "@unseen/tactile-schema";
import { docFromEquations, verifyTactileDoc, type VerificationReport } from "@unseen/engine";
import DiagramCanvas from "../../_preview/DiagramCanvas";
import { LOCAL_DOC_KEY } from "../localDoc";

/**
 * Reference Equation to Tactile page (F06): POST /api/diagrams/from-equation, then show the
 * verification report and open the result in the sound explorer. No AI, so it is instant and exact.
 */

export default function EquationClient() {
  const [text, setText] = useState("y = x^2 - 4x + 3");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ doc: TactileDoc; verification: VerificationReport } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const router = useRouter();

  async function make(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const equations = text
        .split(/\n|;/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      // The engine is deterministic and runs in the browser too, so offline (ADR-038) it builds the diagram here.
      if (!navigator.onLine) {
        const local = docFromEquations({ equations });
        if (!local.ok) {
          setError(local.error);
          return;
        }
        setResult({ doc: local.doc, verification: verifyTactileDoc(local.doc) });
        requestAnimationFrame(() => headingRef.current?.focus());
        return;
      }
      const res = await fetch("/api/diagrams/from-equation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ equations }),
      });
      const body = (await res.json()) as { doc?: TactileDoc; verification?: VerificationReport; message?: string };
      if (!res.ok || !body.doc || !body.verification) {
        setError(body.message ?? "That equation could not be read. Try a form like y = 2x + 1.");
        return;
      }
      setResult({ doc: body.doc, verification: body.verification });
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch {
      setError("The service could not be reached. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function hear() {
    if (!result) return;
    sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(result.doc));
    router.push("/reference/explore?local=1");
  }

  const v = result?.verification;
  return (
    <main id="main">
      <h1>Equation to Tactile</h1>
      <form onSubmit={(e) => void make(e)}>
        <p>
          <label htmlFor="eq">Equations, one per line (up to four)</label>
          <br />
          <textarea id="eq" rows={3} cols={40} value={text} onChange={(e) => setText(e.target.value)} />
        </p>
        <p>
          Examples: <code>y = sin(x)</code>, <code>y = 2x + 1</code>, <code>y = x^3 - 3x</code>
        </p>
        <button type="submit" disabled={busy}>
          {busy ? "Making diagram" : "Make diagram"}
        </button>
      </form>
      <p role="alert">{error}</p>

      {result && v && (
        <section aria-labelledby="eq-result">
          <h2 id="eq-result" ref={headingRef} tabIndex={-1}>
            {result.doc.meta.title}
          </h2>
          <DiagramCanvas doc={result.doc} />
          {result.doc.narration?.summary && <p>{result.doc.narration.summary}</p>}
          <h3>Verification</h3>
          <p>
            Confidence: <strong>{v.confidence}</strong>. {v.summary.pass} checks passed, {v.summary.warn} warnings,{" "}
            {v.summary.fail} failed.
          </p>
          <ul className="pv-checks">
            {v.checks.map((c, i) => (
              <li key={`${c.id}-${i}`} className={`pv-check-${c.status}`}>
                <strong>{c.status === "pass" ? "Passed" : c.status === "warn" ? "Warning" : "Failed"}:</strong> {c.message}
              </li>
            ))}
          </ul>
          <button type="button" onClick={hear}>
            Hear it in the sound explorer
          </button>
        </section>
      )}
    </main>
  );
}
