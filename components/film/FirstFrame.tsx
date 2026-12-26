import { IDLE_PERIOD } from "@/scenes/film/director";
import { opening } from "@/scenes/film/opening";
import { UntilFilm } from "./UntilFilm";
import s from "@/app/(site)/home.module.css";

/** Drawn once, on the server, from the film's own camera. */
const frame = opening();
const dur = `${IDLE_PERIOD}s`;
const values = (pick: (b: (typeof frame.breath)[number]) => number | string) =>
  frame.breath.map(pick).join(";");

/** One line of the wave: its edge, or the soft light just around it. */
function Wave({ className }: { className?: string }) {
  return (
    <ellipse className={className}>
      <animate
        attributeName="cy"
        values={values((b) => b.cy)}
        dur={dur}
        repeatCount="indefinite"
      />
      <animate
        attributeName="rx"
        values={values((b) => b.rx)}
        dur={dur}
        repeatCount="indefinite"
      />
      <animate
        attributeName="ry"
        values={values((b) => b.ry)}
        dur={dur}
        repeatCount="indefinite"
      />
    </ellipse>
  );
}

/** The part of the parabola the wave is passing over; `inset` narrows it for the brighter heart. */
function Lit({ className, inset }: { className?: string; inset: number }) {
  const dash = ({ lit: [from, to] }: (typeof frame.breath)[number]) => {
    const cut = ((to - from) * inset) / 2;
    return `0 ${(from + cut).toFixed(1)} ${Math.max(0, to - from - 2 * cut).toFixed(1)} 9999`;
  };
  return (
    <path d={frame.curve} className={className} strokeDasharray="0 9999">
      <animate
        attributeName="stroke-dasharray"
        values={values(dash)}
        dur={dur}
        repeatCount="indefinite"
      />
    </path>
  );
}

/**
 * What the film looks like before it has started (PLAN 5b, "Before the film starts"): the lamp in its
 * place with its light on the paper, and a wave at every breath that lights the hidden parabola where
 * it passes. In light mode, the printed point, the line's first grains and the wave, all in ink. It is
 * a drawing: everything it means is in the words beside it.
 */
export function FirstFrame() {
  return (
    <UntilFilm className={s.first}>
      <svg
        className={s.firstScene}
        viewBox="-1000 -1000 2000 2000"
        focusable="false"
      >
        <defs>
          <radialGradient id="lamp-pool">
            {frame.pool.fade.map(({ at, opacity }) => (
              <stop
                key={at}
                offset={at}
                stopColor={frame.pool.colour}
                stopOpacity={opacity}
              />
            ))}
          </radialGradient>
          <linearGradient
            id="lamp-line"
            gradientUnits="userSpaceOnUse"
            x1={0}
            y1={0}
            x2={frame.warm.end[0]}
            y2={frame.warm.end[1]}
          >
            {frame.warm.fade.map(({ at, opacity }) => (
              <stop
                key={at}
                offset={at}
                stopColor="currentColor"
                stopOpacity={opacity}
              />
            ))}
          </linearGradient>
        </defs>
        <ellipse
          className={s.pool}
          rx={frame.pool.rx}
          ry={frame.pool.ry}
          fill="url(#lamp-pool)"
        />
        <path
          className={s.grains}
          d={frame.warm.grains}
          stroke="url(#lamp-line)"
        />
        <g className={s.breath}>
          <animate
            attributeName="opacity"
            values={values((b) => b.light)}
            dur={dur}
            repeatCount="indefinite"
          />
          <Wave className={s.waveSoft} />
          <Wave className={s.waveEdge} />
          <Lit className={s.litSoft} inset={0} />
          <Lit className={s.litEdge} inset={0.45} />
        </g>
      </svg>
      <span className={s.bead} />
    </UntilFilm>
  );
}
