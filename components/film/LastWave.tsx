"use client";

import { useEffect, useRef } from "react";
import { stage, type StageState } from "@/components/stage/store";
import {
  PRINT,
  PRINT_PATH,
  WAVE_AT,
  codaAt,
  sheetAt,
} from "@/scenes/film/coda";
import s from "@/app/(site)/home.module.css";

/** The radius the round sheet and its halo are drawn at (home.module.css), in CSS pixels. */
const RADIUS = 300;

/**
 * The film's end (PLAN 5b, "The last wave"): the point's last wave runs over the screen and leaves the
 * parabola behind it, with the point at its lowest place: the site's sign, in light on the dark or, in light
 * mode, in ink on paper. The page draws it, not the canvas, so it stands on exactly the ground the
 * directory below has. It follows the scroll. A drawing: the words around it say it all.
 *
 * Every part is painted once and then only moved, scaled and faded, which the browser does without
 * painting; only the curve is painted again while the wave prints it.
 */
export function LastWave() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const paths = [...el.querySelectorAll("path")];
    const set = (name: string, value: string) =>
      el.style.setProperty(name, value);
    const draw = ({ film, clear, coda }: StageState) => {
      const sent = film !== null && clear !== null && coda > WAVE_AT;
      el.toggleAttribute("data-on", sent);
      if (!sent) return;
      const { wave } = codaAt(coda);
      const g = sheetAt(wave, clear, { w: innerWidth, h: innerHeight });
      set("--at", `${g.x.toFixed(1)}px, ${g.y.toFixed(1)}px`);
      set("--wide", String(g.rx / RADIUS));
      set("--tall", String(g.ry / RADIUS));
      set("--scale", String(g.scale));
      set("--tilt", String(g.tilt));
      // The wave spends itself as it opens; at the corners only paper is left.
      set("--left", String(1 - wave));
      for (const p of paths) {
        p.setAttribute("stroke-dasharray", `${g.printed} 2`);
        p.setAttribute("stroke-dashoffset", String(g.printed / 2 - 0.5));
      }
    };
    draw(stage.get());
    return stage.subscribe(draw);
  }, []);

  return (
    <div ref={root} className={s.last} aria-hidden="true">
      <span className={s.sheet} />
      <span className={s.halo} />
      <svg
        className={s.print}
        width={PRINT.width}
        height={PRINT.height}
        focusable="false"
      >
        <path d={PRINT_PATH} pathLength={1} className={s.pressed} />
        <path d={PRINT_PATH} pathLength={1} className={s.inked} />
        <path d={PRINT_PATH} pathLength={1} className={s.lip} />
      </svg>
      <span className={s.bead} />
    </div>
  );
}
