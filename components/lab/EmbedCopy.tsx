"use client";

import { useState } from "react";
import { embedCode, type EmbedSource } from "@unseen/tactile-schema";
import { Icon } from "@/components/ui/Icon";
import { MathText } from "@/components/ui/MathText";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { spokenTitle } from "./format";
import s from "./lab.module.css";

/**
 * Copy embed code (ADR-035): the "hear this diagram" player for any page. Says Copied only after
 * the clipboard accepted it; otherwise shows the code in a field to copy by hand.
 */
export function EmbedCopy({
  source,
  title,
}: {
  source: EmbedSource;
  title: string;
}) {
  const [state, setState] = useState<RequestState>(IDLE);
  const [manual, setManual] = useState<string | null>(null);
  async function copy() {
    // The frame's own title is only ever heard, so its maths is in words.
    const code = embedCode(window.location.origin, source, spokenTitle(title));
    try {
      await navigator.clipboard.writeText(code);
      setManual(null);
      setState({
        kind: "done",
        label: "Copied",
        detail: "Paste it into any web page to let readers hear this diagram.",
      });
    } catch {
      setManual(code);
      setState({
        kind: "error",
        message:
          "The clipboard is not available here. Copy the code from the field below.",
      });
    }
  }
  return (
    <div className={s.embed}>
      <p className={s.meaning}>
        Shares <MathText text={title} />: the diagram and its sound, and nothing
        about you, your answers or your class.
      </p>
      <button
        type="button"
        className={`btn btn-secondary ${s.sheetsBtn}`}
        onClick={() => void copy()}
      >
        <Icon name="sheets" />
        Copy embed code
      </button>
      <RequestStatus state={state} />
      {manual && (
        <label className={s.field}>
          Embed code
          <textarea
            readOnly
            value={manual}
            rows={3}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}
    </div>
  );
}
