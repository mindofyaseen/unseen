import { classStill, diagramsStill, plateStill } from "@/scenes/film/stills";

/**
 * The film's chapters as still figures, for reduced motion and devices without WebGL. Make, Learn and
 * Teach are the film's own pictures (scenes/film/stills.ts); Listen and Explore are the graph itself.
 * Decorative: every fact is in the chapter's text.
 */
export type StillKind = "pitch" | "explore" | "make" | "learn" | "teach";

const W = 480;
const H = 320;

/** The parabola y = x^2 - 4 (x from -3 to 3) inside a box showing y from -5 to 6. */
function curve(x0: number, y0: number, w: number, h: number): string {
  return Array.from({ length: 61 }, (_, i) => {
    const x = -3 + i / 10;
    const [px, py] = at(x0, y0, w, h, x, x * x - 4);
    return `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
  }).join(" ");
}
const at = (
  x0: number,
  y0: number,
  w: number,
  h: number,
  x: number,
  y: number,
): [number, number] => [x0 + ((x + 3) / 6) * w, y0 + h - ((y + 5) / 11) * h];

function Locator({
  x,
  y,
  r = 10,
  printed = false,
}: {
  x: number;
  y: number;
  r?: number;
  /** On paper the point is the printed mark, in the dark world too. */
  printed?: boolean;
}) {
  return (
    <g
      className={printed ? "still-printed" : undefined}
      transform={`translate(${x} ${y})`}
    >
      <circle r={r * 1.5} className="locator-gap" />
      <circle r={r * 1.25} className="locator-rim" />
      <circle r={r} className="locator-dot" />
    </g>
  );
}

/** Make: the printed page, its raised line and the shadow of the hand that reads it. */
function Print() {
  const p = plateStill();
  return (
    <svg
      className="chapter-still still-print"
      viewBox={`0 0 ${p.box.join(" ")}`}
      aria-hidden="true"
    >
      <clipPath id="still-sheet">
        <path d={p.sheet} />
      </clipPath>
      <g className="still-sheet">
        <path d={p.edge} className="still-edge" />
        <path d={p.sheet} className="still-paper" />
      </g>
      <path d={p.axes} className="still-axes" />
      <path d={p.labels} className="still-dots" strokeWidth={p.label} />
      <path d={p.mark} className="still-mark" />
      <path d={p.foot} className="still-side" strokeWidth={p.stroke} />
      <path d={p.keys} className="still-ridge" strokeWidth={p.key} />
      <path d={p.curve} className="still-ridge" strokeWidth={p.stroke} />
      <g clipPath="url(#still-sheet)">
        <g className="still-hand">
          {p.hand.map((limb) => (
            <path key={limb.d} d={limb.d} strokeWidth={limb.width} />
          ))}
        </g>
      </g>
      <Locator x={p.point[0]} y={p.point[1]} r={6} printed />
    </svg>
  );
}

/** Learn: the film's five diagrams, and the point that has passed them all. */
function Diagrams() {
  const { box, diagrams, ways, point } = diagramsStill();
  return (
    <svg
      className="chapter-still"
      viewBox={`0 0 ${box.join(" ")}`}
      aria-hidden="true"
    >
      {diagrams.map((d) => (
        <path key={d} d={d} className="still-line" />
      ))}
      <path d={ways} className="still-way" />
      <Locator x={point[0]} y={point[1]} r={8} />
    </svg>
  );
}

/** Teach: the class, every student at the lowest place of their own graph. */
function ClassRoom() {
  const { box, sheets } = classStill();
  return (
    <svg
      className="chapter-still"
      viewBox={`0 0 ${box.join(" ")}`}
      aria-hidden="true"
    >
      {sheets.map(({ sheet, curve: graph, point }) => (
        <g key={sheet}>
          <path d={sheet} className="still-paper" />
          <path d={graph} className="still-curve still-graph" />
          <Locator x={point[0]} y={point[1]} r={5} printed />
        </g>
      ))}
    </svg>
  );
}

export function ChapterStill({ kind }: { kind: StillKind }) {
  if (kind === "make") return <Print />;
  if (kind === "learn") return <Diagrams />;
  if (kind === "teach") return <ClassRoom />;
  const [vx, vy] = at(60, 30, 360, 260, 0, -4);
  return (
    <svg className="chapter-still" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {kind === "pitch" && (
        <>
          {[40, 78, 120].map((r, i) => (
            <ellipse
              key={r}
              cx={vx}
              cy={vy}
              rx={r}
              ry={r * 0.42}
              className="still-ring"
              style={{ opacity: 0.9 - i * 0.25 }}
            />
          ))}
          <path d={curve(60, 30, 360, 260)} className="still-curve" />
          <Locator x={vx} y={vy} />
        </>
      )}
      {kind === "explore" && (
        <>
          <path d={curve(60, 30, 360, 260)} className="still-curve" />
          <path
            d={`M${vx + 14} ${vy + 10} L${vx + 70} ${vy + 10}`}
            className="still-leader"
          />
          <text x={vx + 78} y={vy + 15} className="still-label">
            (0, −4)
          </text>
          <Locator x={vx} y={vy} />
        </>
      )}
    </svg>
  );
}
