import type { Surface } from "@unseen/engine";
import { drawnAt, surfaceDrawing, type Slice } from "@/scenes/surface/grid";
import s from "./surface.module.css";

/**
 * The 3D surface as a still drawing from the fixed view (34 degrees up, 30 degrees round): matte
 * shaded cells, cobalt contours, the row and column lines and the orange point. On arrival the rows
 * sweep in from front to back, then the columns from left to right, then the contours; a selected row
 * or column is strengthened and the rest thinned. The view never turns. Decorative for assistive
 * technology: the reading, the sounds and the slice say everything.
 */
export function SurfaceFigure({
  surface,
  cell,
  slice,
  reveal,
}: {
  surface: Surface;
  cell: [number, number] | null;
  slice: Slice | null;
  reveal: boolean;
}) {
  const d = surfaceDrawing(surface);
  const at = cell ? drawnAt(surface, cell[0], cell[1]) : null;
  const last = Math.max(1, surface.n - 1);
  // The point keeps the same size on the page as the Lab's (about 8 px at a typical width).
  const r = Math.max(d.view[2], d.view[3]) / 70;
  return (
    <svg
      className={s.svg}
      viewBox={d.view.join(" ")}
      aria-hidden="true"
      focusable="false"
      data-reveal={reveal || undefined}
      data-slice={slice ? "" : undefined}
    >
      <g className={s.cells}>
        {d.cells.map((c, k) => (
          <path
            key={k}
            d={c.d}
            style={{ "--l": c.light.toFixed(3) } as React.CSSProperties}
          />
        ))}
      </g>
      <path className={s.contours} d={d.contours} />
      <g className={s.lines}>
        {d.rows.map((p, j) => (
          <path
            key={`r${j}`}
            d={p}
            data-selected={
              slice?.kind === "row" && slice.index === j ? "" : undefined
            }
            style={{ "--k": j / last } as React.CSSProperties}
          />
        ))}
        {d.columns.map((p, i) => (
          <path
            key={`c${i}`}
            d={p}
            data-column=""
            data-selected={
              slice?.kind === "column" && slice.index === i ? "" : undefined
            }
            style={{ "--k": i / last } as React.CSSProperties}
          />
        ))}
      </g>
      {at && (
        <g className={s.locator}>
          <circle cx={at[0]} cy={at[1]} r={r * 1.5} className={s.rim} />
          <circle cx={at[0]} cy={at[1]} r={r} className={s.disc} />
        </g>
      )}
    </svg>
  );
}
