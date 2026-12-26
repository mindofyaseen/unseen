"use client";

import { useEffect } from "react";
import { focusHeading } from "@/components/ui/focus";
import { LostPage } from "./LostPage";
import s from "./paper.module.css";

export interface Failure {
  error: unknown;
  retry: () => void;
}

/** A page that broke while it was open: what is safe, Try again first, then the ways on. */
export function PageError({
  error,
  retry,
  ways = false,
}: Failure & { ways?: boolean }) {
  useEffect(focusHeading, [error]);
  // Try again brought the page back: its button is gone, so the focus goes to the page's own heading.
  useEffect(() => () => void requestAnimationFrame(focusHeading), []);
  return (
    <LostPage eyebrow="Stopped" title="This page stopped working" ways={ways}>
      <p className={s.lede}>
        What you saved is still in this browser. What you typed and did not send
        may be gone.
      </p>
      <p className={s.row} style={{ marginTop: 20 }}>
        <button type="button" className="btn btn-primary" onClick={retry}>
          Try again
        </button>
      </p>
    </LostPage>
  );
}
