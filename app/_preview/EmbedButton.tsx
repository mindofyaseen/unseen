"use client";

import { useState } from "react";
import { embedCode, type EmbedSource } from "@unseen/tactile-schema";

/**
 * Copy the "hear this diagram" frame code (ADR-035) for a teacher's site or a textbook page.
 * Temporary preview UI; the behaviour (copy, then say so) is the contract.
 */
export default function EmbedButton({ source, title }: { source: EmbedSource; title: string }) {
  const [said, setSaid] = useState("");
  async function copy() {
    const code = embedCode(window.location.origin, source, title);
    try {
      await navigator.clipboard.writeText(code);
      setSaid("Embed code copied. Paste it into any web page to let readers hear this diagram.");
    } catch {
      setSaid(`Copy this code: ${code}`);
    }
  }
  return (
    <p>
      <button type="button" onClick={() => void copy()}>
        Copy embed code
      </button>{" "}
      <span role="status" aria-live="polite" style={{ wordBreak: "break-all" }}>
        {said}
      </span>
    </p>
  );
}
