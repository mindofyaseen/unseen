"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/**
 * Where a request stands (PLAN 7c, "Waiting" and "Request endings"). Every request in the Lab has
 * one, beside the control that started it.
 */
export type RequestState =
  | { kind: "idle" }
  /** Accepted and waiting: an accurate label such as "Preparing the tour". */
  | { kind: "pending"; label: string }
  /** A real result: "Ready", "Saved" or "Download started", with what it was. */
  | { kind: "done"; label: string; detail?: string }
  /**
   * A recoverable error: what went wrong and, when there is one, the control or page to fix it with.
   * `back` returns to a page as it was left.
   */
  | {
      kind: "error";
      message: string;
      fix?: { href: string; label: string; back?: boolean };
    }
  /** Nothing to show, with the real reason. */
  | { kind: "empty"; reason: string }
  /** The last confirmed content is kept but may be out of date. */
  | { kind: "stale"; note: string };

export const IDLE: RequestState = { kind: "idle" };

/** After this long with no useful update, say so plainly (Motion Guide, "While waiting"). */
const STILL_WAITING_MS = 8000;

/**
 * The line under a control. Pending: the label at once; after 150 ms a 24 px rule presses into the
 * margin beside it; at 8 seconds "Still waiting for a result." Confirmed: a check drawn in two
 * strokes and a plain word. Error: the message on a 2 px error rule, with a link to the control.
 * One polite announcement per change; never a fake percentage.
 */
export function RequestStatus({
  state,
  id,
}: {
  state: RequestState;
  id?: string;
}) {
  const [slow, setSlow] = useState(false);
  const pendingLabel = state.kind === "pending" ? state.label : null;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSlow(false);
    if (pendingLabel === null) return;
    const t = setTimeout(() => setSlow(true), STILL_WAITING_MS);
    return () => clearTimeout(t);
  }, [pendingLabel]);

  return (
    <p className={`request request-${state.kind}`} role="status" id={id}>
      {state.kind === "pending" && (
        <>
          <span className="request-rule" aria-hidden="true" />
          <span>{state.label}</span>
          {slow && (
            <span className="request-slow">Still waiting for a result.</span>
          )}
        </>
      )}
      {state.kind === "done" && (
        <>
          <span className="confirmed">
            <Icon name="check" />
            <strong>{state.label}</strong>
          </span>
          {state.detail && <span>{state.detail}</span>}
        </>
      )}
      {state.kind === "error" && (
        <>
          <Icon name="error" />
          <span>
            {state.message}{" "}
            {state.fix &&
              (state.fix.href.startsWith("/") ? (
                <Link
                  href={state.fix.href}
                  scroll={!state.fix.back}
                  data-back={state.fix.back || undefined}
                >
                  {state.fix.label}
                </Link>
              ) : (
                <a href={state.fix.href}>{state.fix.label}</a>
              ))}
          </span>
        </>
      )}
      {state.kind === "empty" && <span>{state.reason}</span>}
      {state.kind === "stale" && (
        <span>
          <strong>Possibly out of date.</strong> {state.note}
        </span>
      )}
    </p>
  );
}
