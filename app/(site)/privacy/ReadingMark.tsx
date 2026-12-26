"use client";

import { useEffect } from "react";
import { sectionBeingRead } from "./reading";

/**
 * Marks the part of the page being read (Motion Guide, "21 Privacy"): `data-reading` on its section
 * draws the line in the margin, `aria-current` on its contents link the underline. Without a script
 * neither is there and the page reads the same.
 */
export function ReadingMark({ ids }: { ids: readonly string[] }) {
  useEffect(() => {
    const headings = ids.map((id) => document.getElementById(id)!);
    const links = ids.map((id) =>
      document.querySelector(`nav a[href="#${id}"]`),
    );
    let frame = 0;

    const mark = () => {
      frame = 0;
      const y = window.scrollY;
      const reading = sectionBeingRead({
        tops: headings.map((h) => h.getBoundingClientRect().top),
        height: window.innerHeight,
        atEnd:
          y > 0 &&
          y + window.innerHeight >= document.documentElement.scrollHeight - 2,
        focused: headings.indexOf(document.activeElement as HTMLElement),
      });
      headings.forEach((h, i) =>
        h.closest("section")?.toggleAttribute("data-reading", i === reading),
      );
      links.forEach((a, i) => {
        if (i === reading) a?.setAttribute("aria-current", "location");
        else a?.removeAttribute("aria-current");
      });
    };
    const soon = () => {
      frame ||= requestAnimationFrame(mark);
    };

    const events = ["scroll", "resize", "focusin", "focusout"];
    for (const e of events) window.addEventListener(e, soon, { passive: true });
    soon();
    return () => {
      cancelAnimationFrame(frame);
      for (const e of events) window.removeEventListener(e, soon);
    };
  }, [ids]);
  return null;
}
