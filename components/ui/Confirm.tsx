"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { RequestStatus, type RequestState } from "./Request";
import s from "./confirm.module.css";

/**
 * One way to confirm a consequential action (Motion Guide, "Consequences"): the title names the
 * thing, the body says exactly what changes, the safe choice comes first and has focus, and the
 * consequential choice waits for a deliberate press. While it is pending it cannot be pressed again;
 * a failure stays in the dialog and keeps everything. Escape is the safe choice, and closing returns
 * focus to the control that opened it. Still: no travel.
 */
export function Confirm({
  open,
  title,
  children,
  keepLabel,
  confirmLabel,
  state,
  onKeep,
  onConfirm,
  canConfirm = true,
  unmet,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  keepLabel: string;
  confirmLabel: string;
  state: RequestState;
  onKeep: () => void;
  onConfirm: () => void;
  /** When the confirmation needs more (a typed phrase): false keeps the button unavailable, and `unmet` says why. */
  canConfirm?: boolean;
  unmet?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // A layout effect, so the modal opens and closes in the same commit as `open` changes, before any
  // frame. With a passive effect, a page that moves focus in the next frame after closing (a result
  // heading) would find itself still inert behind the modal, and the focus would be lost.
  useLayoutEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      d.showModal();
      keep.current?.focus();
    } else if (!open && d.open) {
      d.close();
      // Back to the control that opened it, unless the page has already moved focus on purpose.
      if (
        document.activeElement === document.body &&
        opener.current?.isConnected
      )
        opener.current.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={s.dialog}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        onKeep();
      }}
    >
      <h2 id="confirm-title" className={s.title}>
        {title}
      </h2>
      <div className={s.body}>{children}</div>
      <p className={s.actions}>
        <button
          ref={keep}
          type="button"
          className="btn btn-primary"
          onClick={onKeep}
        >
          {keepLabel}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onConfirm}
          disabled={state.kind === "pending" || !canConfirm}
          aria-describedby={!canConfirm && unmet ? "confirm-unmet" : undefined}
        >
          {state.kind === "pending" ? state.label : confirmLabel}
        </button>
      </p>
      {!canConfirm && unmet && (
        <p id="confirm-unmet" className={s.unmet}>
          {unmet}
        </p>
      )}
      <RequestStatus state={state} />
    </dialog>
  );
}
