"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { stage } from "@/components/stage/store";
import {
  beside,
  keyPointAt,
  lowOf,
  nodeAt,
  pathOf,
  placePoint,
  plotOf,
  ringReach,
  runsInRange,
  type KeyPoint,
  type KeyPointChange,
  type Search,
} from "@/scenes/lab/plot";
import { formatPoint, num } from "./format";
import s from "./lab.module.css";

type P2 = [number, number];

/** What the plot draws over the diagram: answers, a search path, the real curve, a target. */
export interface PlotMarks {
  /** Placed answers: ink diamonds. */
  marks?: P2[];
  /** Number each diamond, matching the numbered answer list. */
  numbered?: boolean;
  /** Completed connections, by node id, drawn dashed. */
  edges?: [string, string][];
  /** A first endpoint waiting for its second: an outlined diamond. */
  selected?: string | null;
  /** A search, dashed ink beside the curve, uncovered in the order it was made. */
  search?: Search;
  /** The real curve, drawn solid from left to right. */
  curve?: P2[];
  /** The target: a ring, with the measured gap under it, or over it at the top of a curve. */
  target?: { at: P2; label: string; top: boolean } | null;
  /** The locked guess: an ink diamond. */
  guess?: P2 | null;
}

interface Props {
  doc: TactileDoc;
  params: Readonly<Record<string, number>>;
  /** The engine's point, in the diagram's units, or null. Where it may be drawn is decided by `placePoint`. */
  point: P2 | null;
  /** The engine's key points for the current values. */
  landmarks?: KeyPoint[];
  /** The curve the point is on, drawn a little heavier when a diagram has more than one (runs in range). */
  focusCurve?: P2[][];
  /** Where sounds have been heard: those parts of the lines keep a light memory. */
  heard?: P2[];
  /** The newest sounds: each sends one ring. */
  pings?: { at: P2; n: number }[];
  hidden?: boolean;
  relief?: boolean;
  /** Counters from the engine: each change closes the ring around the point once, or presses a tick. */
  where?: number;
  landmark?: number;
  marks?: PlotMarks;
  /**
   * Learn from the change: key points that moved since the learner changed a value. The old place
   * stays as a hollow ring and a bracket with the signed difference grows beside the first one.
   */
  compare?: KeyPointChange[];
  /**
   * A still figure (a preview, a review, a slice): drawn the same way, but it does not speak for the
   * Lab to the stage, so it never moves the film's camera or the relief view.
   */
  still?: boolean;
  /** Shown over the empty plot while the graph is hidden. */
  hiddenNote?: ReactNode;
  label: string;
}

/**
 * The Lab's plot. Everything is drawn here in one SVG from the diagram rules in `scenes/lab/plot.ts`,
 * so the lines, the key points, the point and every mark line up at any size and scroll with the
 * page. Sound leaves its trace: a ring from each sound and a lighter line where it has been. The plot
 * box is also published to the stage, where the film's camera lands and the relief view is framed.
 * Decorative for assistive technology: every fact is also text and sound.
 */
export function LabPlot({
  doc,
  params,
  point,
  landmarks = [],
  focusCurve = [],
  heard = [],
  pings = [],
  hidden = false,
  relief = false,
  where = 0,
  landmark = 0,
  marks = {},
  compare = [],
  still = false,
  hiddenNote,
  label,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const clipId = `heard-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [pxPerMm, setPxPerMm] = useState(4);
  const plot = useMemo(() => plotOf(doc, params), [doc, params]);
  const { view } = plot;
  const place = placePoint(doc.space, point);
  const shown = place.kind === "on" ? place.at : null;
  const onKey = keyPointAt(landmarks, shown, doc.space);
  const sx = shown ? shown[0] : null;
  const sy = shown ? shown[1] : null;

  // The stage needs the diagram only to land the film's camera on this box and for the relief view.
  useEffect(() => {
    if (still) return;
    stage.set({
      lab: {
        doc,
        params,
        point: hidden || sx === null || sy === null ? null : [sx, sy],
        relief,
      },
    });
  }, [still, doc, params, sx, sy, hidden, relief]);
  useEffect(
    () => (still ? undefined : () => stage.set({ lab: null, clear: null })),
    [still],
  );

  // Publish where the box is, and keep the scale for marks drawn in screen pixels.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const clear: [number, number, number, number] = [
        r.left,
        r.top,
        r.right,
        r.bottom,
      ];
      const was = stage.get().clear;
      if (!still && (!was || was.some((v, i) => Math.abs(v - clear[i]!) > 0.5)))
        stage.set({ clear });
      const scale = Math.min(r.width / view[2], r.height / view[3]);
      setPxPerMm((p) => (Math.abs(p - scale) > 0.01 ? scale : p));
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const ro = new ResizeObserver(request);
    ro.observe(el);
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      removeEventListener("scroll", request);
      removeEventListener("resize", request);
    };
  }, [view, still]);

  const mm = (px: number) => px / pxPerMm;
  const page = (p: readonly [number, number]) => plot.toPage(p);
  const at = shown ? page(shown) : null;
  const diamond = (p: P2, r: number) =>
    `M${p[0]} ${p[1] - r} L${p[0] + r} ${p[1]} L${p[0]} ${p[1] + r} L${p[0] - r} ${p[1]} Z`;
  /** A value above or below the plotted range: a caret on that edge, pointing out. `r` is half its width. */
  const caret = (x: number, side: "above" | "below", r: number) => {
    const [ex, ey] = page([
      x,
      side === "above" ? doc.space.y.max : doc.space.y.min,
    ]);
    const tip = ((side === "above" ? -4 : 4) / 3) * r;
    return {
      at: [ex, ey] as P2,
      d: `M${ex - r} ${ey} L${ex} ${ey + tip} L${ex + r} ${ey} Z`,
    };
  };
  /** An answer's mark, by the same rule as the point: on its place, at the edge, or nowhere. */
  const mark = (value: P2, r: number) => {
    const to = placePoint(doc.space, value);
    if (to.kind === "none") return null;
    if (to.kind === "edge") return caret(to.x, to.side, r);
    const p = page(to.at);
    return { at: p, d: diamond(p, r) };
  };
  const node = (id: string) => {
    const n = nodeAt(doc, id);
    return n ? page(n) : null;
  };

  return (
    <figure
      className={s.plot}
      data-relief={relief || undefined}
      aria-label={label}
    >
      <div ref={box} className={s.box}>
        {!hidden && (
          <svg
            className={s.svg}
            viewBox={view.join(" ")}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
            focusable="false"
            style={{ "--px": `${mm(1)}px` } as CSSProperties}
          >
            <defs>
              <clipPath id={clipId}>
                {heard.map((h, i) => {
                  const [x, y] = page(h);
                  return (
                    <circle
                      key={i}
                      cx={x}
                      cy={y}
                      r={ringReach(lowOf(doc.space, h[1])) * 0.7}
                    />
                  );
                })}
              </clipPath>
            </defs>
            <g className={s.axes}>
              {plot.axes.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            <g className={s.lines} data-late={marks.curve ? "" : undefined}>
              {plot.lines.map((l, i) => (
                <path
                  key={i}
                  d={l.d}
                  data-pattern={l.pattern === "solid" ? undefined : l.pattern}
                />
              ))}
            </g>
            {heard.length > 0 && (
              <g className={s.heard} clipPath={`url(#${clipId})`}>
                {plot.lines.map((l, i) => (
                  <path
                    key={i}
                    d={l.d}
                    data-pattern={l.pattern === "solid" ? undefined : l.pattern}
                  />
                ))}
              </g>
            )}
            {focusCurve.length > 0 && (
              <path
                key={pathOf(focusCurve[0]!.slice(0, 2))}
                className={s.focusCurve}
                d={focusCurve.map((r) => pathOf(r.map(page))).join(" ")}
              />
            )}
            <g className={s.keyPoints}>
              {landmarks.map((l, i) => {
                const [x, y] = page(l.at);
                return <circle key={i} cx={x} cy={y} r={2.4} />;
              })}
            </g>
            {pings.map((p) => {
              const [x, y] = page(p.at);
              return (
                <circle
                  key={p.n}
                  className={s.ring}
                  cx={x}
                  cy={y}
                  r={ringReach(lowOf(doc.space, p.at[1]))}
                />
              );
            })}
            <g className={s.marks}>
              {marks.curve && (
                <path
                  className={s.realCurve}
                  d={runsInRange(marks.curve, doc.space)
                    .map((r) => pathOf(r.map(page)))
                    .join(" ")}
                  pathLength={1}
                />
              )}
              {marks.search && (
                <>
                  <mask id={`${clipId}-search`} maskUnits="userSpaceOnUse">
                    <path
                      className={s.searchMask}
                      d={marks.search.order
                        .map((r) => pathOf(r.map(page)))
                        .join(" ")}
                      pathLength={1}
                    />
                  </mask>
                  <path
                    className={s.search}
                    d={marks.search.parts
                      .map((r) => pathOf(beside(r.map(page), mm(8))))
                      .join(" ")}
                    mask={`url(#${clipId}-search)`}
                  />
                </>
              )}
              {marks.edges?.map(([a, b]) => {
                const pa = node(a);
                const pb = node(b);
                return pa && pb ? (
                  <path
                    key={`${a}-${b}`}
                    className={s.connector}
                    d={pathOf([pa, pb])}
                  />
                ) : null;
              })}
              {marks.marks?.map((value, i) => {
                const m = mark(value, mm(8));
                if (!m) return null;
                return (
                  <g key={i}>
                    <path className={s.diamond} d={m.d} />
                    {marks.numbered && (
                      <text
                        x={m.at[0] + mm(11)}
                        y={m.at[1] - mm(9)}
                        fontSize={mm(13)}
                      >
                        {i + 1}
                      </text>
                    )}
                  </g>
                );
              })}
              {marks.selected &&
                (() => {
                  const p = node(marks.selected);
                  return p ? (
                    <path className={s.diamondOpen} d={diamond(p, mm(8))} />
                  ) : null;
                })()}
              {marks.target && (
                <g className={s.target}>
                  <circle
                    cx={page(marks.target.at)[0]}
                    cy={page(marks.target.at)[1]}
                    r={mm(14)}
                  />
                  <text
                    x={page(marks.target.at)[0]}
                    y={
                      page(marks.target.at)[1] + mm(marks.target.top ? -24 : 34)
                    }
                    fontSize={mm(15)}
                    textAnchor="middle"
                  >
                    {marks.target.label}
                  </text>
                </g>
              )}
              {marks.guess && (
                <path
                  className={s.diamond}
                  d={mark(marks.guess, mm(9))?.d ?? ""}
                />
              )}
            </g>
            {/* Learn from the change (Frame Atlas, "Compare a change", 200 ms): the new point holds (F0-4),
                a bracket grows between old and new (F4-9), then the signed difference settles (F9-12). */}
            {compare.length > 0 &&
              (() => {
                const lead = compare[0]!;
                const a = page(lead.from);
                const b = page(lead.to);
                const vertical = Math.abs(lead.dy) > 1e-9;
                const off = mm(16);
                const signed = (v: number) => `${v > 0 ? "+" : ""}${num(v)}`;
                const d = vertical
                  ? `M${b[0] + off - mm(5)} ${a[1]} L${b[0] + off} ${a[1]} L${b[0] + off} ${b[1]} L${b[0] + off - mm(5)} ${b[1]}`
                  : `M${a[0]} ${b[1] + off - mm(5)} L${a[0]} ${b[1] + off} L${b[0]} ${b[1] + off} L${b[0]} ${b[1] + off - mm(5)}`;
                return (
                  <g
                    key={`cmp-${lead.from.join()}-${lead.to.join()}`}
                    className={s.compare}
                  >
                    {compare.map((c, i) => {
                      const r = page(c.from);
                      return (
                        <circle
                          key={i}
                          className={s.refRing}
                          cx={r[0]}
                          cy={r[1]}
                          r={mm(7)}
                        />
                      );
                    })}
                    <path className={s.bracket} d={d} pathLength={1} />
                    <text
                      className={s.bracketLabel}
                      x={vertical ? b[0] + off + mm(7) : (a[0] + b[0]) / 2}
                      y={
                        vertical
                          ? (a[1] + b[1]) / 2 + mm(5)
                          : b[1] + off + mm(18)
                      }
                      fontSize={mm(15)}
                      textAnchor={vertical ? "start" : "middle"}
                    >
                      {signed(vertical ? lead.dy : lead.dx)}
                    </text>
                  </g>
                );
              })()}
            {/* The point: exactly where the engine says, or a caret at the edge when its value is off the plot. */}
            {at && (
              <g className={s.locator}>
                <circle cx={at[0]} cy={at[1]} r={mm(14)} className={s.gap} />
                <circle cx={at[0]} cy={at[1]} r={mm(11)} className={s.rim} />
                <circle cx={at[0]} cy={at[1]} r={mm(8)} className={s.disc} />
              </g>
            )}
            {place.kind === "edge" && (
              <path
                className={s.edgeCaret}
                d={caret(place.x, place.side, mm(12)).d}
              />
            )}
            {/* On a key point (Frame Atlas, "Next key point", 133 ms): a fine tick presses into the ruler
                under the plot (F0-2), then an 18 px leader reaches toward the value (F2-5). */}
            {at &&
              shown &&
              onKey &&
              (() => {
                const left = at[0] > view[0] + view[2] * 0.7;
                const x0 = at[0] + (left ? -1 : 1) * mm(16);
                const x1 = x0 + (left ? -1 : 1) * mm(18);
                return (
                  <g
                    key={`key-${landmark}-${onKey.at.join()}`}
                    className={s.keyMark}
                  >
                    <path
                      className={s.tick}
                      d={`M${at[0]} ${plot.ruler + mm(6)} L${at[0]} ${plot.ruler + mm(14)}`}
                    />
                    <path
                      className={s.leader}
                      d={`M${x0} ${at[1]} L${x1} ${at[1]}`}
                      pathLength={1}
                    />
                    <text
                      className={s.value}
                      x={x1 + (left ? -1 : 1) * mm(6)}
                      y={at[1] + mm(5)}
                      fontSize={mm(15)}
                      textAnchor={left ? "end" : "start"}
                    >
                      {formatPoint(onKey.at)}
                    </text>
                  </g>
                );
              })()}
            {/* Where am I: the ring around the point closes once. */}
            {at && where > 0 && (
              <circle
                key={`where-${where}`}
                className={s.whereRing}
                cx={at[0]}
                cy={at[1]}
                r={mm(20)}
                pathLength={1}
              />
            )}
          </svg>
        )}
        {hidden && <div className={s.hiddenNote}>{hiddenNote}</div>}
      </div>
    </figure>
  );
}
