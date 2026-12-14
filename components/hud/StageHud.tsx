"use client";

import { useEffect, useRef } from "react";
import type { Telemetry } from "@/scenes/world/World";

/** Formats a number for the HUD: fixed decimals and a real minus sign. */
export function hudNumber(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "--";
  const s = Math.abs(n).toFixed(digits);
  return n < 0 && Number(s) !== 0 ? `\u2212${s}` : s;
}

/**
 * The editorial HUD over the home stage (ADR-050): which station the camera is on, a vertical
 * index of all stations and live acoustic telemetry from the walking cursor (frequency, x, y,
 * slope). Decorative and hidden from assistive technology: every fact is in the page text, and
 * the numbers change several times a second, which would be noise to a screen reader. The
 * numbers are written straight into the DOM, so React never re-renders for them.
 */
export default function StageHud({
  active,
  titles,
  register,
  label,
  title,
}: {
  active: number | null;
  /** Station titles for the index; empty for a single scene. */
  titles: readonly string[];
  /** Override the chapter label and title (a single scene such as the /world plate). */
  label?: string;
  title?: string;
  /** Receives the function the scene calls with fresh telemetry (null on unmount). Keep it stable. */
  register: (write: ((t: Telemetry) => void) | null) => void;
}) {
  const hz = useRef<HTMLSpanElement>(null);
  const x = useRef<HTMLSpanElement>(null);
  const y = useRef<HTMLSpanElement>(null);
  const slope = useRef<HTMLSpanElement>(null);
  const pitch = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    register((t) => {
      if (hz.current) hz.current.textContent = hudNumber(t.hz, 1);
      if (x.current) x.current.textContent = hudNumber(t.x);
      if (y.current) y.current.textContent = hudNumber(t.y);
      if (slope.current) slope.current.textContent = hudNumber(t.slope);
      if (pitch.current)
        pitch.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, Math.log2(t.hz / 110) / 4))})`;
    });
    return () => register(null);
  }, [register]);

  const count = String(titles.length).padStart(2, "0");
  return (
    <div className="hud" aria-hidden="true">
      <span className="hud-corner hud-tl" />
      <span className="hud-corner hud-tr" />
      <span className="hud-corner hud-bl" />
      <span className="hud-corner hud-br" />
      <div className="hud-chapter">
        <span className="hud-label">
          {label ??
            (active === null
              ? `Overview / ${count} stations`
              : `Station ${String(active + 1).padStart(2, "0")} / ${count}`)}
        </span>
        <span className="hud-title">
          {title ?? (active === null ? "A tactile STEM world" : titles[active])}
        </span>
      </div>
      {titles.length > 0 && (
        <ol className="hud-index">
          {titles.map((t, i) => (
            <li key={t} className={i === active ? "is-on" : undefined}>
              {String(i + 1).padStart(2, "0")}
            </li>
          ))}
        </ol>
      )}
      <div className="hud-telemetry">
        <div>
          <span className="hud-label">Freq</span>
          <span className="hud-value">
            <span ref={hz}>--</span> Hz
          </span>
          <span className="hud-meter">
            <span ref={pitch} />
          </span>
        </div>
        <div>
          <span className="hud-label">x</span>
          <span ref={x} className="hud-value">
            --
          </span>
        </div>
        <div>
          <span className="hud-label">y</span>
          <span ref={y} className="hud-value">
            --
          </span>
        </div>
        <div>
          <span className="hud-label">Slope</span>
          <span ref={slope} className="hud-value">
            --
          </span>
        </div>
      </div>
      <p className="hud-live">
        <span className="hud-dot" /> Live spatial audio
      </p>
    </div>
  );
}
