"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { stage } from "@/components/stage/store";

/** The page's first frame fades for this long under the film's own (see .first in home.module.css). */
const FADE_MS = 700;

/**
 * Keeps the page's first frame until the canvas has drawn the same picture, then lets it go. While it
 * is there it tells the stage when its breath began, so the film's wave carries on where the drawn one is.
 */
export function UntilFilm({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const svg = ref.current?.querySelector("svg");
    if (svg)
      stage.set({
        pulseStart: performance.now() - svg.getCurrentTime() * 1000,
      });
    const html = document.documentElement;
    let timer = 0;
    const check = () => {
      if (html.dataset.canvas !== "film" && html.dataset.stage !== "still")
        return;
      watch.disconnect();
      timer = window.setTimeout(() => setGone(true), FADE_MS);
    };
    const watch = new MutationObserver(check);
    watch.observe(html, {
      attributes: true,
      attributeFilter: ["data-canvas", "data-stage"],
    });
    check();
    return () => {
      watch.disconnect();
      clearTimeout(timer);
    };
  }, []);

  if (gone) return null;
  return (
    <div ref={ref} className={className} aria-hidden="true">
      {children}
    </div>
  );
}
