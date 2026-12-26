import {
  layoutTactile,
  type LineStyle as LinePattern,
  type PageItem,
  type TactileLayout,
} from "@unseen/braille";
import {
  Explorer,
  canWalk,
  functionOf,
  normalizedDistance,
  paramScope,
  sample,
  type Command,
  type ExplorerMode,
} from "@unseen/engine";
import type { LandmarkKind, TactileDoc } from "@unseen/tactile-schema";
import { MM_PER_UNIT, pageInPlot, pointOnPlate } from "../relief/plate";
import type { Region } from "./fit";

/**
 * Every rule for drawing a diagram in the Lab, in one place and the same for every diagram: what is
 * drawn, where the point may be, what the key points are, how a ring grows, how a finger maps to the
 * diagram and how a reading is named. Pages and components only call these; none of them knows about
 * a particular diagram. Everything comes from the engine and the tactile page, never invented.
 */

type P2 = [number, number];
type Params = Readonly<Record<string, number>>;

/** The roles drawn as the diagram itself. Key points are drawn from the engine's live list, not the page's. */
const LINE_ROLES = new Set(["data", "wire", "outline", "point", "node"]);
const AXIS_ROLES = new Set(["axis", "tick"]);
/** Room around the plot, in page millimetres, so a point on its edge and its ring stay inside the box. */
const PAD_MM = 8;

/** An SVG path through page points. */
export const pathOf = (pts: readonly P2[], closed = false) =>
  pts
    .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`)
    .join(" ") + (closed ? " Z" : "");

/** A circle as a path, so dots draw with the same stroke as the lines. */
const ringPath = (at: P2, r: number) =>
  `M${(at[0] - r).toFixed(2)} ${at[1].toFixed(2)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;

/**
 * A diagram on the Lab's plot: the same print-small page the relief plate is built from, so a point
 * in the diagram's units lands on the same spot in the plot, the film, the relief and the print.
 * `view` is the shown part of the page (the plot and a margin) in millimetres, as an SVG viewBox.
 */
export interface Plot {
  layout: TactileLayout;
  view: [number, number, number, number];
  /** The same part of the desk in world units, for the stage's camera. */
  region: Region;
  /** The diagram's lines, as SVG paths in page millimetres. */
  /** Each line with its tactile pattern: curves cycle solid, dashed and dotted, as on the printed page. */
  lines: { d: string; pattern: LinePattern }[];
  axes: string[];
  /** Where the ruler under the plot is, in page millimetres. */
  ruler: number;
  toPage(at: readonly [number, number]): P2;
  toWorld(at: readonly [number, number]): P2;
}

function lineOf(it: PageItem): { d: string; pattern: LinePattern } | null {
  if (!("role" in it) || !LINE_ROLES.has(it.role)) return null;
  if (it.kind === "line")
    return { d: pathOf(it.points, it.closed), pattern: it.style };
  if (it.kind === "area")
    return { d: pathOf(it.points, true), pattern: "solid" };
  if (it.kind === "dot") return { d: ringPath(it.at, it.r), pattern: "solid" };
  return null;
}

export function plotOf(doc: TactileDoc, params?: Params): Plot {
  const layout = layoutTactile(doc, {
    paper: "print-small",
    printText: false,
    params: params ? { ...params } : undefined,
  });
  const { left, right, top, bottom } = layout.plot;
  const { widthMm: W, heightMm: H } = layout.graphic;
  const view: [number, number, number, number] = [
    left - PAD_MM,
    top - PAD_MM,
    right - left + 2 * PAD_MM,
    bottom - top + 2 * PAD_MM,
  ];
  const items = layout.graphic.items;
  return {
    layout,
    view,
    region: {
      cx: (view[0] + view[2] / 2 - W / 2) / MM_PER_UNIT,
      cz: (view[1] + view[3] / 2 - H / 2) / MM_PER_UNIT,
      w: view[2] / MM_PER_UNIT,
      d: view[3] / MM_PER_UNIT,
    },
    lines: items.flatMap((it) => lineOf(it) ?? []),
    axes: items.flatMap((it) =>
      it.kind === "line" && AXIS_ROLES.has(it.role) ? [pathOf(it.points)] : [],
    ),
    ruler: bottom,
    toPage: (at) => pageInPlot(layout, doc, at),
    toWorld: (at) => pointOnPlate({ layout }, doc, at),
  };
}

/**
 * Where the orange point can be drawn:
 * - "on": inside the plotted range, exactly where the engine says;
 * - "edge": above or below the plotted range (a curve leaving the plot), a caret at the edge at its x,
 *   never a dot off the line;
 * - "none": the engine has no value here (a gap in a curve), so nothing is drawn.
 */
export type Placement =
  | { kind: "on"; at: P2 }
  | { kind: "edge"; x: number; side: "above" | "below" }
  | { kind: "none" };

export function placePoint(
  space: TactileDoc["space"],
  at: readonly [number, number] | null,
): Placement {
  if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1]))
    return { kind: "none" };
  const x = Math.min(space.x.max, Math.max(space.x.min, at[0]));
  if (at[1] > space.y.max) return { kind: "edge", x, side: "above" };
  if (at[1] < space.y.min) return { kind: "edge", x, side: "below" };
  return { kind: "on", at: [at[0], at[1]] };
}

/** A key point as the engine reports it: where, and what kind. */
export interface KeyPoint {
  at: P2;
  kind: LandmarkKind;
}

/** The engine's key points, in the plot's form. */
export const keyPointsOf = (
  landmarks: readonly { at: readonly [number, number]; kind: LandmarkKind }[],
): KeyPoint[] =>
  landmarks.map((l) => ({ at: [l.at[0], l.at[1]], kind: l.kind }));

/**
 * What the engine says before anyone explores, with the given values: where the point begins, where
 * the key points are and which mode it starts in. Key points move with the values, so the plot always
 * asks the engine.
 */
export function engineAt(
  doc: TactileDoc,
  params: Params,
): { start: P2 | null; landmarks: KeyPoint[]; mode: ExplorerMode } {
  const e = new Explorer(doc, { params });
  return {
    start: e.position.every(Number.isFinite) ? e.position : null,
    landmarks: keyPointsOf(e.landmarks),
    mode: e.currentMode,
  };
}

/** As near as the engine calls reached, as a share of the plot: the reading and the sound name the same point. */
const REACH = 0.01;
/** Nearer than this share of the plot is the same place. */
const SAME = 1e-6;

/** The key point the point is on, or null. */
export const keyPointAt = (
  points: readonly KeyPoint[],
  at: P2 | null,
  space: TactileDoc["space"],
): KeyPoint | null =>
  (at && points.find((k) => normalizedDistance(k.at, at, space) <= REACH)) ??
  null;

/** 1 at the bottom of the diagram, 0 at the top: low notes are low on the page. */
export function lowOf(space: TactileDoc["space"], y: number): number {
  const t = (y - space.y.min) / (space.y.max - space.y.min || 1);
  return 1 - Math.min(1, Math.max(0, t));
}

/** A sound's ring, in page millimetres (PLAN 7a, "reveal"): a low note sends a wide ring, a high note a tight one. */
export function ringReach(low: number): number {
  return 9 + Math.min(1, Math.max(0, low)) * 13;
}

/** How many curves the point can trace. */
export const curvesOf = (doc: TactileDoc) =>
  doc.elements.filter((e) => e.type === "function" || e.type === "curve")
    .length;

/** The modes this diagram offers: Trace needs a curve, Walk a network of nodes; Free always reads the plane. */
export function modesOf(doc: TactileDoc): ExplorerMode[] {
  return [
    ...(doc.elements.some((e) => e.type === "function")
      ? (["trace"] as const)
      : []),
    "free",
    ...(canWalk(doc) ? (["walk"] as const) : []),
  ];
}

/** The parts, in words: "2 curves" or "7 parts". */
export function partsOf(doc: TactileDoc): string {
  const c = curvesOf(doc);
  const n = c || doc.elements.length;
  return `${n} ${c ? "curve" : "part"}${n > 1 ? "s" : ""}`;
}

/** The name of a part, as the engine reports it. */
export const partName = (doc: TactileDoc, id: string | null) =>
  id ? (doc.elements.find((e) => e.id === id)?.label ?? id) : null;

/** Where a node is, in the diagram's units, for drawing a connection. */
export function nodeAt(doc: TactileDoc, id: string): P2 | null {
  const el = doc.elements.find((e) => e.id === id);
  return el && el.type === "node" ? [el.at[0], el.at[1]] : null;
}

/** A finger on the touch pad: left to right is x; in free mode top to bottom is y. */
export function touchCommand(
  space: TactileDoc["space"],
  mode: ExplorerMode,
  fx: number,
  fy: number,
): Command {
  const u = Math.min(1, Math.max(0, fx));
  const v = Math.min(1, Math.max(0, fy));
  const cmd: Command = {
    type: "moveTo",
    x: space.x.min + u * (space.x.max - space.x.min),
  };
  if (mode === "free") cmd.y = space.y.max - v * (space.y.max - space.y.min);
  return cmd;
}

/** How far a guess is from its target along x, the way the learner moved: the number the hint says too. */
export const gapOf = (
  guess: readonly [number, number],
  target: readonly [number, number],
) => Math.abs(Math.round((guess[0] - target[0]) * 100) / 100);

/** The Braille line in words: which cell the point is in, and where the curve is lowest and highest. */
export function brailleText(
  sample: { label: string; ys: number[]; cursor: number },
  cells: number,
): string {
  const n = sample.ys.length;
  const cellOf = (i: number) =>
    (Math.round((i * (cells * 2 - 1)) / Math.max(1, n - 1)) >> 1) + 1;
  let lo = -1;
  let hi = -1;
  sample.ys.forEach((y, i) => {
    if (!Number.isFinite(y)) return;
    if (lo < 0 || y < sample.ys[lo]!) lo = i;
    if (hi < 0 || y > sample.ys[hi]!) hi = i;
  });
  return `${sample.label}, ${cells} cells. The point is in cell ${cellOf(sample.cursor)}. Lowest in cell ${cellOf(lo)}, highest in cell ${cellOf(hi)}.`;
}

export type { LinePattern };

/** The pattern each curve is drawn with, in order: the same cycle as the printed tactile page. */
const PATTERNS: LinePattern[] = ["solid", "dashed", "dotted"];
export const curvePattern = (index: number): LinePattern =>
  PATTERNS[index % PATTERNS.length]!;
export const PATTERN_WORDS: Record<LinePattern, string> = {
  solid: "solid line",
  dashed: "dashed line",
  dotted: "dotted line",
};

/** A key point's name in words, by its kind: the same names for every diagram. */
const KEY_POINT_NAMES: Record<LandmarkKind, string> = {
  vertex: "Turning point",
  root: "Crossing",
  intercept: "Axis crossing",
  intersection: "Meeting point",
  max: "Highest point",
  min: "Lowest point",
  inflection: "Bend change",
  node: "Junction",
  corner: "Corner",
  custom: "Key point",
};
export const keyPointName = (kind: LandmarkKind) => KEY_POINT_NAMES[kind];

/** One key point before and after a change of values, matched by kind and order. */
export interface KeyPointChange {
  kind: LandmarkKind;
  from: P2;
  to: P2;
  dx: number;
  dy: number;
}

/** The kinds a learner watches first when a value changes: turning points, then crossings. */
const WATCH_ORDER: LandmarkKind[] = [
  "min",
  "max",
  "vertex",
  "intercept",
  "root",
  "intersection",
  "inflection",
  "corner",
  "node",
  "custom",
];

/** The key point a learner listens for first: a turning point before a crossing. */
export const leadKeyPoint = (
  points: readonly KeyPoint[],
): KeyPoint | undefined =>
  [...points].sort(
    (a, b) =>
      WATCH_ORDER.indexOf(a.kind) - WATCH_ORDER.indexOf(b.kind) ||
      a.at[0] - b.at[0],
  )[0];

/**
 * Which key points moved when the values changed (Learn from the change). Key points pair up by kind
 * and order along x, so the lowest point before is compared with the lowest point after. The first
 * change is the one to say: a turning point before a crossing. Points that did not move are left out.
 */
export function compareKeyPoints(
  before: readonly KeyPoint[],
  after: readonly KeyPoint[],
  space: TactileDoc["space"],
): KeyPointChange[] {
  const byKind = (list: readonly KeyPoint[], kind: LandmarkKind) =>
    list.filter((k) => k.kind === kind).sort((a, b) => a.at[0] - b.at[0]);
  const out: KeyPointChange[] = [];
  for (const kind of WATCH_ORDER) {
    const was = byKind(before, kind);
    const now = byKind(after, kind);
    for (let i = 0; i < Math.min(was.length, now.length); i++) {
      const from = was[i]!.at;
      const to = now[i]!.at;
      if (normalizedDistance(from, to, space) > SAME)
        out.push({
          kind,
          from: [from[0], from[1]],
          to: [to[0], to[1]],
          dx: to[0] - from[0],
          dy: to[1] - from[1],
        });
    }
  }
  return out;
}

/**
 * Whether key points are named while answering. The engine stays silent about them in a task (except
 * a free one), because a name like "Root" would give the answer away; the screen says no more than
 * the sound does.
 */
export const namesKeyPoints = (task?: { kind: string } | null) =>
  !task || task.kind === "free";

/**
 * A path split into the runs that lie inside the plotted range. Points outside it on either axis, or
 * without a value, end a run, so nothing is drawn flat along an edge and no line jumps across a gap.
 */
export function runsInRange(
  points: readonly (readonly [number, number])[],
  space: TactileDoc["space"],
): P2[][] {
  const runs: P2[][] = [];
  let run: P2[] = [];
  const inside = (x: number, y: number) =>
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= space.x.min &&
    x <= space.x.max &&
    y >= space.y.min &&
    y <= space.y.max;
  for (const [x, y] of points) {
    if (inside(x, y)) run.push([x, y]);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 1);
}

/**
 * The path of one curve with the current values, in the diagram's units, for drawing which curve the
 * point is on, as runs inside the plotted range. Empty for anything but a function.
 */
export function curvePath(
  doc: TactileDoc,
  params: Params,
  elementId: string | null,
  n = 160,
): P2[][] {
  const el = doc.elements.find((e) => e.id === elementId);
  if (!el || el.type !== "function") return [];
  const a = Math.max(doc.space.x.min, el.domain?.[0] ?? doc.space.x.min);
  const b = Math.min(doc.space.x.max, el.domain?.[1] ?? doc.space.x.max);
  return runsInRange(
    sample(functionOf(el.expr, paramScope(doc.params, params)), a, b, n),
    doc.space,
  );
}

/** A search as it is drawn: `order` as the point went, `parts` with every searched part once. */
export interface Search {
  order: P2[][];
  parts: P2[][];
}

/**
 * Where a learner searched, along the diagram's own curves, so the search can be read against them.
 * From each recorded place to the next it follows the curve as the point did. A part searched twice is
 * one part, so a dashed line keeps its dashes there. A change of curve leaves no line.
 */
export function searchOn(
  doc: TactileDoc,
  trail: readonly (readonly [number, number])[],
): Search {
  const { x, y } = doc.space;
  const near = (y.max - y.min) * 1e-6;
  const scope = paramScope(doc.params);
  const curves = doc.elements.flatMap((el) =>
    el.type === "function"
      ? [{ f: functionOf(el.expr, scope), spans: [] as P2[] }]
      : [],
  );
  type Curve = (typeof curves)[number];
  const along = ({ f }: Curve, a: number, b: number): P2[] =>
    sample(f, a, b, 2 + Math.ceil((Math.abs(b - a) / (x.max - x.min)) * 160));
  const order: P2[][] = [];
  let on: Curve | undefined;
  for (let i = 1; i < trail.length; i++) {
    const step = [trail[i - 1]!, trail[i]!];
    const curve = curves.find(({ f }) =>
      step.every((p) => Math.abs(f(p[0]) - p[1]) < near),
    );
    const [a, b] = [step[0]![0], step[1]![0]];
    if (curve) {
      if (curve === on) order.at(-1)!.push(...along(curve, a, b));
      else order.push(along(curve, a, b));
      curve.spans.push([Math.min(a, b), Math.max(a, b)]);
    }
    on = curve;
  }
  const once = (spans: P2[]) =>
    spans
      .sort((p, q) => p[0] - q[0])
      .reduce<P2[]>((all, [a, b]) => {
        const last = all.at(-1);
        if (last && a <= last[1]) last[1] = Math.max(last[1], b);
        else all.push([a, b]);
        return all;
      }, []);
  const shown = (lines: P2[][]) =>
    lines.flatMap((line) => runsInRange(line, doc.space));
  return {
    order: shown(order),
    parts: shown(
      curves.flatMap((c) => once(c.spans).map(([a, b]) => along(c, a, b))),
    ),
  };
}

/** A line that runs from left to right, moved a little to its upper side, in page millimetres. */
export const beside = (line: readonly P2[], distance: number): P2[] =>
  line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const long = Math.hypot(dx, dy) || 1;
    return [p[0] + (dy / long) * distance, p[1] - (dx / long) * distance];
  });

/** What to listen for next time, by the kind of point that was hidden. */
const LISTEN_FOR: Partial<Record<LandmarkKind, string>> = {
  vertex: "listen for where the pitch stops moving one way and turns back",
  min: "listen for where the pitch stops falling and starts to rise",
  max: "listen for where the pitch stops rising and starts to fall",
  root: "listen for the click where the curve crosses the axis",
  intersection: "switch curves often: where they meet, both notes match",
};

/**
 * A turning point as the learner hears it: the top or the bottom of its curve, so the tip fits a ball's
 * flight as well as a valley. Every other kind stays what it is.
 */
export const turnOf = (
  target: { kind: LandmarkKind; at: readonly [number, number] },
  curve: readonly (readonly [number, number])[],
): LandmarkKind =>
  target.kind !== "vertex"
    ? target.kind
    : curve.every(([, y]) => y <= target.at[1] + 1e-9)
      ? "max"
      : "min";

/**
 * The one thing to try next after a reveal (design plan, "Creative boundary"): how far the guess was
 * from the target and which way, and what to listen for. The same sentence shape for every challenge.
 */
export function revealHint(
  kind: LandmarkKind,
  guess: readonly [number, number],
  target: readonly [number, number],
  /** Close enough to be scored as found: then the next thing to try is another challenge. */
  found: boolean,
): string {
  const name = keyPointName(kind).toLowerCase();
  const gap = gapOf(guess, target);
  const side = guess[0] < target[0] ? "left" : "right";
  const where = gap ? `${gap} to the ${side} of` : "on";
  const tip = LISTEN_FOR[kind] ?? "move slowly and listen for the change";
  return `Your guess was ${where} the ${name}. ${found ? "Next, try another challenge" : `Next time, ${tip}`}.`;
}

/** One button of the movement pad: what it says, its mark, the engine command, and its width (of 6). */
export interface PadButton {
  label: string;
  icon: "left" | "right" | "where" | "prev-point" | "next-point" | "next-curve";
  command: Command;
  span: 2 | 3 | 6;
}

/**
 * The movement pad for the explorer's mode, so every button moves the point or says exactly what it
 * does instead (Motion Guide: "Walk presents named choices at a junction. Choose, Follow, Back").
 * Trace and free: Left, Where am I, Right; then the key points and, with more than one, Next curve.
 * Walk: choose the previous or next way, Where am I; then Back and Follow, which move the point.
 * Without key points (Find by sound), the key point buttons are left out.
 */
export function padFor(
  mode: ExplorerMode,
  o: { curves: number; keyPoints: boolean },
): PadButton[] {
  const where: PadButton = {
    label: "Where am I",
    icon: "where",
    command: { type: "whereAmI" },
    span: 2,
  };
  if (mode === "walk")
    return [
      {
        label: "Previous way",
        icon: "left",
        command: { type: "walk", step: "prev" },
        span: 2,
      },
      where,
      {
        label: "Next way",
        icon: "right",
        command: { type: "walk", step: "next" },
        span: 2,
      },
      {
        label: "Back",
        icon: "prev-point",
        command: { type: "walk", step: "back" },
        span: 3,
      },
      {
        label: "Follow this way",
        icon: "next-point",
        command: { type: "walk", step: "follow" },
        span: 3,
      },
    ];
  const pad: PadButton[] = [
    { label: "Left", icon: "left", command: { type: "move", dx: -1 }, span: 2 },
    where,
    {
      label: "Right",
      icon: "right",
      command: { type: "move", dx: 1 },
      span: 2,
    },
  ];
  const second = [
    ...(o.keyPoints
      ? [
          {
            label: "Previous key point",
            icon: "prev-point",
            command: { type: "prevLandmark" },
          } as const,
        ]
      : []),
    ...(o.curves > 1
      ? [
          {
            label: "Next curve",
            icon: "next-curve",
            command: { type: "nextElement" },
          } as const,
        ]
      : []),
    ...(o.keyPoints
      ? [
          {
            label: "Next key point",
            icon: "next-point",
            command: { type: "nextLandmark" },
          } as const,
        ]
      : []),
  ];
  const span = second.length === 1 ? 6 : second.length === 2 ? 3 : 2;
  return [...pad, ...second.map((b) => ({ ...b, span }) as PadButton)];
}

/**
 * Where the point rests before anyone explores: where the engine starts it, or, when that is outside
 * the plotted range (a curve that begins above the plot), the first point of the curve inside it.
 */
export function restingPoint(doc: TactileDoc, params: Params): P2 | null {
  const { start } = engineAt(doc, params);
  if (start && placePoint(doc.space, start).kind === "on") return start;
  const fn = doc.elements.find((e) => e.type === "function");
  const first = fn ? curvePath(doc, params, fn.id)[0]?.[0] : undefined;
  return first ?? start;
}
