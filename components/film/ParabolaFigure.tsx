import { FILM_X, FILM_Y, curveY } from "@/scenes/film/director";

const WIDTH = 566;
const HEIGHT = 429;
const sx = (x: number) => ((x - FILM_X[0]) / (FILM_X[1] - FILM_X[0])) * WIDTH;
const sy = (y: number) =>
  HEIGHT - ((y - FILM_Y[0]) / (FILM_Y[1] - FILM_Y[0])) * HEIGHT;

/**
 * The still version of the film's figure: y = x^2 - 4 as a flat labelled plot. Shown before the
 * canvas draws, with WebGL off and with reduced motion. Decorative: the description is in the HTML.
 */
export function ParabolaFigure() {
  const steps = 120;
  const d = Array.from({ length: steps + 1 }, (_, i) => {
    const x = FILM_X[0] + ((FILM_X[1] - FILM_X[0]) * i) / steps;
    return `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(curveY(x)).toFixed(1)}`;
  }).join(" ");
  const xs = [-3, -2, -1, 1, 2, 3];
  const ys = [-4, -2, 2, 4, 6];

  return (
    <figure className="figure" aria-hidden="true">
      <figcaption className="figure-head mono">
        <span>y = x² − 4</span>
        <span className="muted">Fig. 01 / Parabola</span>
      </figcaption>
      <svg
        viewBox={`-28 -14 ${WIDTH + 52} ${HEIGHT + 40}`}
        className="figure-plot"
      >
        <g className="grid">
          {[-3, -2, -1, 0, 1, 2, 3].map((x) => (
            <line key={`gx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={HEIGHT} />
          ))}
          {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((y) => (
            <line key={`gy${y}`} y1={sy(y)} y2={sy(y)} x1={0} x2={WIDTH} />
          ))}
        </g>
        <g className="axes">
          <line x1={0} x2={WIDTH} y1={sy(0)} y2={sy(0)} />
          <line x1={sx(0)} x2={sx(0)} y1={0} y2={HEIGHT} />
          {xs.map((x) => (
            <text key={`tx${x}`} x={sx(x)} y={sy(0) + 22} textAnchor="middle">
              {x < 0 ? `−${-x}` : x}
            </text>
          ))}
          {ys.map((y) => (
            <text key={`ty${y}`} x={sx(0) - 10} y={sy(y) + 5} textAnchor="end">
              {y < 0 ? `−${-y}` : y}
            </text>
          ))}
        </g>
        <path d={d} className="curve" pathLength={1} />
        {[-2, 2].map((x) => (
          <circle key={x} cx={sx(x)} cy={sy(0)} r={6} className="root" />
        ))}
        <g className="locator" transform={`translate(${sx(0)} ${sy(-4)})`}>
          <circle r={18} className="locator-gap" />
          <circle r={15} className="locator-rim" />
          <circle r={12} className="locator-dot" />
        </g>
      </svg>
    </figure>
  );
}
