"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import s from "./lab.module.css";

/**
 * One supporting tool of the Lab (sound guide, tour, tutor, Braille, touch copy, share), folded
 * under its heading until asked for, so the instrument stays in view and a phone is never crowded.
 * The heading is a disclosure button (WAI accordion pattern); its content stays mounted while
 * folded, so a playing tour or a conversation is kept.
 */
export function Tool({
  id,
  title,
  hint,
  children,
  opened = 0,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
  /** Goes up each time something else opens this tool ("play the tour", a question by voice); above 0 it is open on arrival. */
  opened?: number;
}) {
  const [open, setOpen] = useState(opened > 0);
  const [seen, setSeen] = useState(opened);
  if (opened !== seen) {
    setSeen(opened);
    setOpen(true);
  }
  return (
    <section className={s.tool} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className={s.toolHead}>
        <button
          type="button"
          className={s.toolButton}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={s.toolTitle}>{title}</span>
          <span className={s.toolHint}>{hint}</span>
          <Icon name="fold" className={s.chevron} />
        </button>
      </h3>
      <div id={`${id}-body`} className={s.toolBody} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
