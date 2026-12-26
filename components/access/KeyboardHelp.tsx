"use client";

import { usePathname } from "next/navigation";
import { useId, useLayoutEffect, useRef } from "react";
import { useShortcutsOn } from "@/components/ui/shortcuts";
import { keysOnPage } from "./keys";
import a from "./access.module.css";

/** Keyboard help for this page. Closing it returns to the control that opened it. */
export function KeyboardHelp({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const id = useId();
  const path = usePathname();
  const letters = useShortcutsOn();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!open) return null;
  const lab = document.getElementById("lab-instrument");
  const groups = keysOnPage({
    path,
    letters,
    diagram: !!lab,
    task: !!document.getElementById("answers-h"),
  });
  return (
    <dialog
      ref={dialog}
      className={a.keys}
      aria-labelledby={id}
      onClose={onClose}
    >
      <h2 id={id} className={a.keysTitle}>
        Keys on this page
      </h2>
      {groups.map((g) => (
        <section key={g.title}>
          <h3 className={a.keysGroup}>{g.title}</h3>
          <dl className={a.keyList}>
            {g.lines.map((l) => (
              <div key={l.keys}>
                <dt className="mono">{l.keys}</dt>
                <dd>{l.does}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <button
        type="button"
        className="btn btn-primary"
        autoFocus
        onClick={() => dialog.current?.close()}
      >
        Close
      </button>
    </dialog>
  );
}
