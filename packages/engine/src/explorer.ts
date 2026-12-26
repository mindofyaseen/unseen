import type {
  Element,
  Landmark,
  TactileDoc,
  Vec2,
} from "@unseen/tactile-schema";
import {
  byPlace,
  crossesZero,
  curveStrokes,
  curvesOf,
  keyPoints,
  speakOn,
  speakPlace,
  tidy,
  type Curve,
} from "./analysis";
import { Emitter } from "./emitter";
import { tryCompileExpr } from "./expr";
import { GraphWalk, canWalk, sentence } from "./graphwalk";
import {
  DEFAULT_SONIFY,
  clamp,
  gridCrossings,
  normalizedDistance,
  proximityGain,
  xToPan,
  yToFrequency,
  type CueKind,
  type SonifyConfig,
} from "./sonify";

/** trace follows a curve, free moves anywhere, walk goes node to node along edges (F19). */
export type ExplorerMode = "trace" | "free" | "walk";
export type Timbre = "sine" | "triangle" | "square" | "sawtooth";

export interface ToneFrame {
  /** False when nothing should sound (for example the function is undefined here). */
  active: boolean;
  pan: number;
  hz: number;
  /** 0 to 1. */
  gain: number;
  timbre: Timbre;
  clipped: boolean;
}

export interface Speech {
  text: string;
  /** "assertive" interrupts the screen reader; use it only for direct answers to a command. */
  priority: "polite" | "assertive";
}

export interface CueEvent {
  kind: CueKind;
  pan: number;
  landmark?: Landmark;
}

export interface ExplorerEvents extends Record<string, unknown> {
  cursor: { at: Vec2; mode: ExplorerMode; elementId: string | null };
  tone: ToneFrame;
  cue: CueEvent;
  speech: Speech;
  params: { values: Readonly<Record<string, number>> };
  landmarks: { landmarks: readonly Landmark[] };
}

export type StepScale = "fine" | "normal" | "coarse";

export type Command =
  | { type: "move"; dx?: number; dy?: number; scale?: StepScale }
  | { type: "moveTo"; x: number; y?: number }
  | { type: "home" }
  | { type: "end" }
  | { type: "nextElement" }
  | { type: "prevElement" }
  | { type: "nextLandmark" }
  | { type: "prevLandmark" }
  | { type: "setMode"; mode: ExplorerMode }
  | { type: "toggleMode" }
  /** Walk mode: choose the next or previous way on, follow it, or go back. */
  | { type: "walk"; step: "next" | "prev" | "follow" | "back" }
  | { type: "whereAmI" }
  | { type: "describe" }
  | { type: "setParam"; id: string; value: number };

export interface ExplorerOptions {
  mode?: ExplorerMode;
  /**
   * Speak and chime when a landmark is reached, and include the narration summary in Describe. Off
   * in the Blindfold Challenge and in a task that asks for a feature: then Describe stays neutral
   * (title, ranges and parts), so it never says the answer.
   */
  announceLandmarks?: boolean;
  /** Normal step as a fraction of the x range. */
  stepFraction?: number;
  sonify?: SonifyConfig;
  /** Slider values to open with, kept inside each slider's range. The others start as the document says. */
  params?: Readonly<Record<string, number>>;
}

type Traceable = Curve & { timbre: Timbre };

/** An element as the ear finds it in free mode. */
interface Shape {
  el: Element;
  /** Its strokes: x, y, x, y and so on, with NaN between two strokes. A dot is a single point. */
  outline: Float64Array;
  timbre: Timbre;
}

/** A shape and how far it is from the cursor, as a share of the plot's diagonal. */
interface Hit {
  shape: Shape;
  distance: number;
}

/** Reaching a key point: within 1 percent of the plot. */
const REACH = 0.01;
/** The most facts told in one message about points passed on the way. */
const MOST_TOLD = 4;
const STEP: Record<StepScale, number> = { fine: 0.2, normal: 1, coarse: 5 };

const TIMBRES: readonly Timbre[] = ["sine", "triangle", "square", "sawtooth"];
const COMPONENT_TIMBRE: Record<string, Timbre> = {
  wire: "sine",
  resistor: "sawtooth",
  battery: "square",
  capacitor: "triangle",
  bulb: "triangle",
};

function timbreOf(el: Element, index: number): Timbre {
  if (el.sound && (TIMBRES as readonly string[]).includes(el.sound))
    return el.sound as Timbre;
  if (el.type === "edge" && el.component)
    return COMPONENT_TIMBRE[el.component] ?? "sine";
  return TIMBRES[index % TIMBRES.length]!;
}

function describeElement(el: Element, isCircuit: boolean): string {
  const name = el.label ?? el.id;
  switch (el.type) {
    case "function":
      return `${name}, a curve`;
    case "edge":
      return el.component
        ? `${name}, ${el.component}${el.value ? ` ${el.value}` : ""}`
        : `${name}, a connection`;
    case "node":
      return `${name}, a ${isCircuit ? "junction" : "node"}`;
    case "label":
      return `label: ${el.text}`;
    default:
      return `${name}, a ${el.type}`;
  }
}

/** The strokes of everything but a curve given by a formula; null for an edge without its nodes. */
function strokesOf(
  el: Exclude<Element, { type: "function" }>,
  nodes: ReadonlyMap<string, Vec2>,
): readonly Vec2[] | null {
  switch (el.type) {
    case "curve":
      return el.closed ? [...el.points, el.points[0]!] : el.points;
    case "polygon":
    case "region":
      return [...el.points, el.points[0]!];
    case "segment":
      return [el.from, el.to];
    case "edge": {
      const from = nodes.get(el.from);
      const to = nodes.get(el.to);
      return from && to ? [from, to] : null;
    }
    case "point":
    case "node":
    case "label":
      return [el.at];
  }
}

function outlineOf(strokes: readonly (readonly Vec2[])[]): Float64Array {
  return Float64Array.from(
    strokes.flatMap((stroke, i) => [
      ...(i ? [Number.NaN, Number.NaN] : []),
      ...stroke.flat(),
    ]),
  );
}

/** Distance from a point to an outline, as a share of the plot's diagonal (see normalizedDistance). */
function distanceTo(
  [px, py]: Vec2,
  outline: Float64Array,
  { x, y }: TactileDoc["space"],
): number {
  const kx = 1 / (x.max - x.min);
  const ky = 1 / (y.max - y.min);
  // Measured from the point itself: each corner of the outline as seen from it.
  let ax = (outline[0]! - px) * kx;
  let ay = (outline[1]! - py) * ky;
  let best = ax * ax + ay * ay;
  for (let i = 2; i < outline.length; i += 2) {
    const bx = (outline[i]! - px) * kx;
    const by = (outline[i + 1]! - py) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const long = dx * dx + dy * dy; // not a number across a gap
    if (long >= 0) {
      const t = long > 0 ? clamp(-(ax * dx + ay * dy) / long, 0, 1) : 0;
      const ex = ax + t * dx;
      const ey = ay + t * dy;
      best = Math.min(best, ex * ex + ey * ey);
    }
    ax = bx;
    ay = by;
  }
  return Math.sqrt(best / 2);
}

/** The place halfway along an outline, so an element is met at its middle and not at its end. */
function halfwayAlong(
  outline: Float64Array,
  { x, y }: TactileDoc["space"],
): Vec2 {
  const length = (i: number) =>
    Math.hypot(
      (outline[i + 2]! - outline[i]!) / (x.max - x.min),
      (outline[i + 3]! - outline[i + 1]!) / (y.max - y.min),
    ) || 0; // a gap has no length
  let left = 0;
  for (let i = 0; i + 3 < outline.length; i += 2) left += length(i);
  left /= 2;
  for (let i = 0; i + 3 < outline.length; i += 2) {
    const l = length(i);
    if (l > 0 && l >= left) {
      const t = left / l;
      return [
        outline[i]! + t * (outline[i + 2]! - outline[i]!),
        outline[i + 1]! + t * (outline[i + 3]! - outline[i + 1]!),
      ];
    }
    left -= l;
  }
  return [outline[0]!, outline[1]!];
}

/** True when a move from p to q lands on 0 or passes it. Leaving 0 is not a second crossing. */
const passesZero = (p: number, q: number) =>
  Number.isFinite(p) &&
  Number.isFinite(q) &&
  p !== 0 &&
  p !== q &&
  (q === 0 || p < 0 !== q < 0);

const factOf = (lm: Landmark, space: TactileDoc["space"]) =>
  lm.say ?? `${lm.kind} at ${speakPlace(lm.at, space)}`;

/**
 * Headless explorer for one Tactile document. It owns the cursor, navigation, landmark detection
 * and the sound model, and reports everything as events. It renders nothing and plays nothing:
 * the Web Audio renderer, haptics driver, screen reader bridge and 3D UI all subscribe to it.
 */
export class Explorer extends Emitter<ExplorerEvents> {
  readonly doc: TactileDoc;
  private cfg: SonifyConfig;
  private readonly announceLandmarks: boolean;
  private readonly stepFraction: number;

  private mode: ExplorerMode;
  private paramValues: Record<string, number>;
  private traceables: Traceable[] = [];
  /** Outlines that no slider can change. */
  private readonly fixed = new Map<string, Float64Array>();
  private shapes: Shape[] = [];
  private landmarkList: Landmark[] = [];
  private focus = 0;
  private cursor: Vec2;
  /** The shape at the cursor: the one gone to with up and down, else the nearest, searched once per place. */
  private here: { at: Vec2; hit: Hit | null } | null = null;
  /** The key point last gone to, with the cursor it set (at a node that can be a little beside it). */
  private stop: { id: string; at: Vec2 } | null = null;
  private disposed = false;
  private readonly isCircuit: boolean;
  /** Node by node navigation, when the diagram has nodes (trees, graphs, flowcharts, circuits). */
  private readonly walk: GraphWalk | null;

  constructor(doc: TactileDoc, options: ExplorerOptions = {}) {
    super();
    this.doc = doc;
    this.cfg = options.sonify ?? DEFAULT_SONIFY;
    this.announceLandmarks = options.announceLandmarks ?? true;
    this.stepFraction = options.stepFraction ?? 1 / 80;
    this.paramValues = Object.fromEntries(
      doc.params.map((p) => {
        const value = options.params?.[p.id];
        return [
          p.id,
          Number.isFinite(value) ? clamp(value!, p.min, p.max) : p.value,
        ];
      }),
    );
    this.isCircuit = doc.elements.some((e) => e.type === "edge" && e.component);
    const nodes = new Map<string, Vec2>();
    for (const el of doc.elements)
      if (el.type === "node") nodes.set(el.id, el.at);
    for (const el of doc.elements) {
      const stroke = el.type === "function" ? null : strokesOf(el, nodes);
      if (stroke) this.fixed.set(el.id, outlineOf([stroke]));
    }
    this.rebuild();
    this.walk = canWalk(doc) ? new GraphWalk(doc) : null;
    // A diagram made of nodes and edges (and no curve) starts in walk mode: structure first.
    const walkFirst =
      this.walk &&
      this.traceables.length === 0 &&
      doc.elements.some((e) => e.type === "edge");
    this.mode =
      options.mode ??
      (this.traceables.length > 0 ? "trace" : walkFirst ? "walk" : "free");
    if (this.mode === "trace" && this.traceables.length === 0)
      this.mode = "free";
    if (this.mode === "walk" && !this.walk) this.mode = "free";
    const { x, y } = doc.space;
    const startX =
      this.mode === "trace" ? this.traceables[0]!.a : (x.min + x.max) / 2;
    this.cursor = [
      startX,
      this.mode === "trace"
        ? this.traceables[0]!.f(startX)
        : (y.min + y.max) / 2,
    ];
    if (this.mode === "walk") this.cursor = [...this.walk!.current.at];
  }

  // ---------------------------------------------------------------- queries

  get position(): Vec2 {
    return [this.cursor[0], this.cursor[1]];
  }
  get currentMode(): ExplorerMode {
    return this.mode;
  }
  get landmarks(): readonly Landmark[] {
    return this.landmarkList;
  }
  get params(): Readonly<Record<string, number>> {
    return { ...this.paramValues };
  }
  get focusedElementId(): string | null {
    if (this.mode === "walk") return this.walk!.current.id;
    return this.mode === "trace"
      ? (this.traceables[this.focus]?.id ?? null)
      : (this.nearestShape()?.shape.el.id ?? null);
  }

  /** True when the diagram can be walked node by node. */
  get walkable(): boolean {
    return this.walk !== null;
  }

  /**
   * The curve being traced (or the first curve), sampled evenly across the diagram's x range, with
   * the sample nearest the cursor. Used to draw the curve on a refreshable Braille display (ADR-040).
   */
  sampleCurve(
    count = 80,
  ): {
    label: string;
    ys: number[];
    cursor: number;
    yMin: number;
    yMax: number;
    xMin: number;
    xMax: number;
  } | null {
    const t = this.traceables[this.mode === "trace" ? this.focus : 0];
    if (!t || count < 2) return null;
    const { x, y } = this.doc.space;
    const ys = Array.from({ length: count }, (_, i) => {
      const xi = x.min + ((x.max - x.min) * i) / (count - 1);
      return xi < t.a || xi > t.b ? Number.NaN : t.f(xi);
    });
    const cursor = Math.round(
      ((this.cursor[0] - x.min) / (x.max - x.min || 1)) * (count - 1),
    );
    return {
      label: t.label,
      ys,
      cursor: Math.max(0, Math.min(count - 1, cursor)),
      yMin: y.min,
      yMax: y.max,
      xMin: x.min,
      xMax: x.max,
    };
  }

  /** Change how the diagram sounds (the personal sound profile) without moving the cursor. */
  setSonify(cfg: SonifyConfig): void {
    this.cfg = cfg;
    this.emit("tone", this.tone());
  }

  /** The sound that should be playing right now. */
  tone(): ToneFrame {
    const pan = xToPan(this.cursor[0], this.doc.space, this.cfg);
    if (this.mode === "trace") {
      const t = this.traceables[this.focus]!;
      const y = this.cursor[1];
      if (!Number.isFinite(y))
        return {
          active: false,
          pan,
          hz: this.cfg.lowHz,
          gain: 0,
          timbre: t.timbre,
          clipped: true,
        };
      const { hz, clipped } = yToFrequency(y, this.doc.space, this.cfg);
      return {
        active: true,
        pan,
        hz,
        gain: clipped ? 0.35 : 0.8,
        timbre: t.timbre,
        clipped,
      };
    }
    const near = this.nearestShape();
    const { hz, clipped } = yToFrequency(
      this.cursor[1],
      this.doc.space,
      this.cfg,
    );
    const gain = near ? proximityGain(near.distance) : 0;
    return {
      active: gain > 0.01,
      pan,
      hz,
      gain,
      timbre: near?.shape.timbre ?? "sine",
      clipped,
    };
  }

  // ---------------------------------------------------------------- commands

  command(cmd: Command): void {
    if (this.disposed) return;
    switch (cmd.type) {
      case "move":
        if (this.mode === "walk")
          return this.walkCommand(
            cmd.dx
              ? cmd.dx > 0
                ? "next"
                : "prev"
              : (cmd.dy ?? 0) > 0
                ? "back"
                : "follow",
          );
        return this.move(cmd.dx ?? 0, cmd.dy ?? 0, cmd.scale ?? "normal");
      case "moveTo":
        if (this.mode === "walk")
          return this.walkArrive(
            this.walk!.goTo(
              this.walk!.nearest([cmd.x, cmd.y ?? this.cursor[1]]),
            ),
          );
        return this.moveTo(cmd.x, cmd.y);
      case "walk":
        return this.walkCommand(cmd.step);
      case "home":
        if (this.mode === "walk") return this.walkArrive(this.walk!.home());
        return this.moveTo(
          this.mode === "trace"
            ? this.traceables[this.focus]!.a
            : this.doc.space.x.min,
          undefined,
        );
      case "end":
        if (this.mode === "walk")
          return this.say(this.walk!.outline(), "assertive");
        return this.moveTo(
          this.mode === "trace"
            ? this.traceables[this.focus]!.b
            : this.doc.space.x.max,
          undefined,
        );
      case "nextElement":
        if (this.mode === "walk") return this.walkCommand("back");
        return this.cycleElement(1);
      case "prevElement":
        if (this.mode === "walk") return this.walkCommand("follow");
        return this.cycleElement(-1);
      case "nextLandmark":
        return this.jumpLandmark(1);
      case "prevLandmark":
        return this.jumpLandmark(-1);
      case "setMode":
        return this.setMode(cmd.mode);
      case "toggleMode":
        return this.setMode(this.nextMode());
      case "whereAmI":
        return this.say(
          this.mode === "walk" ? this.walk!.whereAmI() : this.whereAmIText(),
          "assertive",
        );
      case "describe":
        return this.say(this.describeText(), "assertive");
      case "setParam":
        return this.setParam(cmd.id, cmd.value);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearListeners();
  }

  // ---------------------------------------------------------------- internals

  /** Follow the sliders: the curves, their outlines and the key points. */
  private rebuild(): void {
    const { elements, space } = this.doc;
    const curves = new Map(
      curvesOf(this.doc, this.paramValues).map((c) => [c.id, c]),
    );
    this.traceables = [];
    this.shapes = [];
    elements.forEach((el, index) => {
      const timbre = timbreOf(el, index);
      const curve = curves.get(el.id);
      if (curve) this.traceables.push({ ...curve, timbre });
      const outline = curve
        ? outlineOf(curveStrokes(curve.f, curve.a, curve.b, space.y, 400))
        : this.fixed.get(el.id);
      // A curve that never enters the view cannot be found in free mode.
      if (outline?.length) this.shapes.push({ el, outline, timbre });
    });
    this.landmarkList = keyPoints(this.doc, this.paramValues);
    this.here = null;
  }

  private move(dx: number, dy: number, scale: StepScale): void {
    const { x, y } = this.doc.space;
    const step = (at: number, by: number, axis: typeof x) =>
      by
        ? tidy(
            at + by * (axis.max - axis.min) * this.stepFraction * STEP[scale],
            axis,
          )
        : at;
    this.moveTo(
      step(this.cursor[0], dx, x),
      this.mode === "free" ? step(this.cursor[1], dy, y) : undefined,
    );
  }

  private moveTo(x: number, y: number | undefined): void {
    if (!Number.isFinite(x)) return;
    const prev = this.cursor;
    const { space } = this.doc;
    const curve = this.mode === "trace" ? this.traceables[this.focus]! : null;
    let nx: number;
    let ny: number;
    let hitBoundary = false;

    if (curve) {
      nx = clamp(x, curve.a, curve.b);
      hitBoundary = nx !== x;
      ny = curve.f(nx);
    } else {
      nx = clamp(x, space.x.min, space.x.max);
      const wantY = y ?? prev[1];
      ny = clamp(wantY, space.y.min, space.y.max);
      hitBoundary = nx !== x || ny !== wantY;
    }

    this.cursor = [nx, ny];
    const pan = xToPan(nx, space, this.cfg);

    if (hitBoundary) this.cue("boundary", pan);
    if (passesZero(prev[0], nx)) this.cue("y-axis", pan);
    // A curve that jumps over the axis (1/x) does not cross it.
    if (
      passesZero(prev[1], ny) &&
      (!curve ||
        ny === 0 ||
        crossesZero(curve.f, prev[0], nx, space.y.max - space.y.min))
    )
      this.cue("x-axis", pan);
    if (gridCrossings(prev[0], nx, space.grid?.major).length > 0)
      this.cue("grid", pan);
    if (curve) {
      const wasClipped = yToFrequency(prev[1], space, this.cfg).clipped;
      const isClipped = yToFrequency(ny, space, this.cfg).clipped;
      if (isClipped && !wasClipped) this.cue("clipped", pan);
    }

    this.detectLandmarks(prev, this.cursor);
    this.arrive();
  }

  /** Report the point's place and the sound it makes there. */
  private arrive(): void {
    this.emit("cursor", {
      at: this.position,
      mode: this.mode,
      elementId: this.focusedElementId,
    });
    this.emit("tone", this.tone());
  }

  /** The key points this mode can visit, one group for each place: one stop, one chime, one message. */
  private places(): Landmark[][] {
    const curve = this.mode === "trace" ? this.traceables[this.focus]! : null;
    // Along a curve these are the points that name it and those that lie on it, not the centre of a circle.
    const isOn = ({ on, at }: Landmark, c: Traceable) =>
      at[0] >= c.a &&
      at[0] <= c.b &&
      (on
        ? on.includes(c.id)
        : normalizedDistance([at[0], c.f(at[0])], at, this.doc.space) <= REACH);
    const visited = curve
      ? this.landmarkList.filter((lm) => isOn(lm, curve))
      : this.landmarkList;
    return byPlace(visited, this.doc.space);
  }

  /** What there is to know about some key points: one fact as it is, more as sentences. */
  private factsOf(points: readonly Landmark[]): string {
    // Two curves with a root at the same place: one fact.
    const facts = [...new Set(points.map((lm) => factOf(lm, this.doc.space)))];
    return facts.length === 1 ? facts[0]! : facts.map(sentence).join(" ");
  }

  /** Tell the key points the point reached or passed on its way, in the order it met them. */
  private detectLandmarks(prev: Vec2, next: Vec2): void {
    if (!this.announceLandmarks) return;
    const { space } = this.doc;
    const isNear = (p: Vec2, [lm]: Landmark[]) =>
      normalizedDistance(p, lm!.at, space) <= REACH;
    const passed = ([lm]: Landmark[]) => {
      const x = lm!.at[0];
      if (this.mode !== "trace") return false;
      return prev[0] < next[0]
        ? prev[0] < x && x <= next[0]
        : next[0] <= x && x < prev[0];
    };
    const met = this.places().filter(
      (place) => !isNear(prev, place) && (isNear(next, place) || passed(place)),
    );
    if (met.length === 0) return;
    if (next[0] < prev[0]) met.reverse();
    const last = met[met.length - 1]!;
    this.cue("landmark", xToPan(last[0]!.at[0], space, this.cfg), last[0]);
    if (met.length === 1 || met.flat().length <= MOST_TOLD)
      return this.say(this.factsOf(met.flat()), "polite");
    // A jump along the whole curve: how many it passed, then only the place it came to.
    const arrived = isNear(next, last);
    const n = met.length - (arrived ? 1 : 0);
    const passedBy = `Passed ${n} key point${n === 1 ? "" : "s"}.`;
    this.say(
      arrived ? `${passedBy} ${sentence(this.factsOf(last))}` : passedBy,
      "polite",
    );
  }

  private cycleElement(direction: 1 | -1): void {
    if (this.mode === "trace") {
      if (this.traceables.length < 2) {
        this.cue("error", xToPan(this.cursor[0], this.doc.space, this.cfg));
        this.say("There is only one curve here.", "assertive");
        return;
      }
      this.focus =
        (this.focus + direction + this.traceables.length) %
        this.traceables.length;
      const t = this.traceables[this.focus]!;
      const x = clamp(this.cursor[0], t.a, t.b);
      this.cursor = [x, t.f(x)];
      this.cue("element", xToPan(x, this.doc.space, this.cfg));
      this.say(`Now tracing ${t.label}`, "assertive");
      return this.arrive();
    }
    // Free mode: go to the middle of the next element.
    const n = this.shapes.length;
    if (n === 0) return;
    const index = this.shapes.indexOf(this.nearestShape()!.shape);
    const shape = this.shapes[(index + direction + n) % n]!;
    const { space } = this.doc;
    const [x, y] = halfwayAlong(shape.outline, space);
    this.cursor = [
      clamp(x, space.x.min, space.x.max),
      clamp(y, space.y.min, space.y.max),
    ];
    this.here = { at: this.cursor, hit: { shape, distance: 0 } };
    this.cue("element", xToPan(this.cursor[0], space, this.cfg));
    this.say(describeElement(shape.el, this.isCircuit), "assertive");
    this.arrive();
  }

  /** The stop after the current one, going round at the ends. */
  private nextStop(places: Landmark[][], direction: 1 | -1): Landmark[] {
    const n = places.length;
    const { stop } = this;
    const at =
      stop?.at === this.cursor
        ? places.findIndex((place) => place[0]!.id === stop.id)
        : -1;
    if (at >= 0) return places[(at + direction + n) % n]!;
    const { x, y } = this.doc.space;
    /** Which side of the cursor a place is on, in the order places are visited: left to right, then up. */
    const side = ([lm]: Landmark[]) => {
      const dx = (lm!.at[0] - this.cursor[0]) / (x.max - x.min);
      const dy = (lm!.at[1] - this.cursor[1]) / (y.max - y.min);
      if (Math.abs(dx) > 1e-9) return Math.sign(dx);
      return this.mode === "trace" || Math.abs(dy) <= 1e-9 ? 0 : Math.sign(dy);
    };
    return direction === 1
      ? (places.find((place) => side(place) > 0) ?? places[0]!)
      : (places.filter((place) => side(place) < 0).pop() ?? places[n - 1]!);
  }

  private jumpLandmark(direction: 1 | -1): void {
    const places = this.places();
    if (places.length === 0)
      return this.say("No key points here.", "assertive");
    const place = this.nextStop(places, direction);
    const target = place[0]!;
    if (this.mode === "walk") {
      const node =
        target.on?.find((id) => this.walk!.nodes.has(id)) ??
        this.walk!.nearest(target.at);
      const res = this.walk!.goTo(node);
      this.walkArrive({
        ...res,
        text:
          this.announceLandmarks && target.say && !this.walk!.isTree
            ? `${sentence(this.factsOf(place))} ${res.text}`
            : res.text,
      });
      this.stop = { id: target.id, at: this.cursor };
      return;
    }
    this.cursor =
      this.mode === "trace"
        ? [target.at[0], this.traceables[this.focus]!.f(target.at[0])]
        : [target.at[0], target.at[1]];
    this.stop = { id: target.id, at: this.cursor };
    const pan = xToPan(target.at[0], this.doc.space, this.cfg);
    if (this.announceLandmarks) {
      this.cue("landmark", pan, target);
      this.say(this.factsOf(place), "assertive");
    } else {
      this.cue("element", pan);
    }
    this.arrive();
  }

  /** The mode T switches to: trace, free and walk in turn, skipping those this diagram cannot use. */
  private nextMode(): ExplorerMode {
    const order: ExplorerMode[] = ["trace", "free", "walk"];
    const usable = order.filter((m) =>
      m === "trace"
        ? this.traceables.length > 0
        : m === "walk"
          ? this.walk !== null
          : true,
    );
    return usable[(usable.indexOf(this.mode) + 1) % usable.length]!;
  }

  private walkCommand(step: "next" | "prev" | "follow" | "back"): void {
    if (this.mode !== "walk" || !this.walk) {
      this.cue("error", xToPan(this.cursor[0], this.doc.space, this.cfg));
      this.say(
        "Walking needs a diagram with nodes. Press T to change mode.",
        "assertive",
      );
      return;
    }
    if (step === "next" || step === "prev") {
      const { text, link } = this.walk.select(step === "next" ? 1 : -1);
      const to = link ? this.walk.nodes.get(link.to)!.at : this.cursor;
      this.cue(
        link ? "grid" : "boundary",
        xToPan(to[0], this.doc.space, this.cfg),
      );
      this.say(text, "assertive");
      return;
    }
    this.walkArrive(step === "follow" ? this.walk.follow() : this.walk.back());
  }

  private walkArrive(res: { text: string; moved: boolean }): void {
    if (!res.moved) {
      this.cue("boundary", xToPan(this.cursor[0], this.doc.space, this.cfg));
      this.say(res.text, "assertive");
      return;
    }
    const at = this.walk!.current.at;
    this.cursor = [at[0], at[1]];
    this.cue("element", xToPan(at[0], this.doc.space, this.cfg));
    this.say(res.text, "assertive");
    this.arrive();
  }

  private setMode(mode: ExplorerMode): void {
    if (mode === this.mode) return;
    if (mode === "walk") {
      if (!this.walk) {
        this.cue("error", 0);
        this.say(
          "Walk mode needs a diagram with nodes. This one has none.",
          "assertive",
        );
        return;
      }
      this.mode = "walk";
      const res = this.walk.goTo(this.walk.nearest(this.cursor));
      return this.walkArrive({
        ...res,
        text: `Walk mode: left and right choose a way on, down follows it, up goes back. ${res.text}`,
      });
    }
    if (mode === "trace" && this.traceables.length === 0) {
      this.cue("error", 0);
      this.say("Trace mode needs a curve. This diagram has none.", "assertive");
      return;
    }
    this.mode = mode;
    if (mode === "trace") {
      const t = this.traceables[this.focus]!;
      const x = clamp(this.cursor[0], t.a, t.b);
      this.cursor = [x, t.f(x)];
    }
    this.say(
      mode === "trace"
        ? "Trace mode: left and right follow the curve."
        : "Free mode: arrows move in every direction.",
      "assertive",
    );
    this.arrive();
  }

  private setParam(id: string, value: number): void {
    const p = this.doc.params.find((q) => q.id === id);
    if (!p || !Number.isFinite(value)) return;
    this.paramValues[id] = clamp(value, p.min, p.max);
    this.rebuild();
    if (this.mode === "trace") {
      const t = this.traceables[this.focus]!;
      this.cursor = [this.cursor[0], t.f(this.cursor[0])];
    }
    this.emit("params", { values: this.params });
    this.emit("landmarks", { landmarks: this.landmarkList });
    this.arrive();
  }

  private nearestShape(): Hit | null {
    if (this.here?.at === this.cursor) return this.here.hit;
    let hit: Hit | null = null;
    for (const shape of this.shapes) {
      const distance = distanceTo(this.cursor, shape.outline, this.doc.space);
      // Where lines meet in a dot, the dot is what is here.
      const isDot = shape.outline.length === 2;
      if (
        !hit ||
        distance < hit.distance ||
        (isDot && distance === hit.distance)
      )
        hit = { shape, distance };
    }
    this.here = { at: this.cursor, hit };
    return hit;
  }

  private whereAmIText(): string {
    const { space } = this.doc;
    const x = speakOn(this.cursor[0], space.x);
    const y = speakOn(this.cursor[1], space.y);
    if (this.mode === "trace") {
      const { label } = this.traceables[this.focus]!;
      return Number.isFinite(this.cursor[1])
        ? `On ${label} at x ${x}, y ${y}`
        : `On ${label} at x ${x}, where it is undefined`;
    }
    const near = this.nearestShape();
    const where = `At x ${x}, y ${y}`;
    if (!near) return where;
    const closeness =
      near.distance < 0.02
        ? "on"
        : near.distance < 0.1
          ? "near"
          : "far from";
    return `${where}, ${closeness} ${describeElement(near.shape.el, this.isCircuit)}`;
  }

  private describeText(): string {
    const { meta, narration, space } = this.doc;
    const parts = [meta.title + "."];
    // The summary names roots, peaks and values: in a task that asks for them it would give the answer away.
    if (narration?.summary && this.announceLandmarks)
      parts.push(narration.summary);
    if (this.mode === "walk") {
      parts.push(this.walk!.outline());
      return parts.join(" ");
    }
    parts.push(
      `x runs from ${speakOn(space.x.min, space.x)} to ${speakOn(space.x.max, space.x)}, y from ${speakOn(space.y.min, space.y)} to ${speakOn(space.y.max, space.y)}.`,
    );
    const counts = new Map<string, number>();
    for (const el of this.doc.elements)
      if (el.type !== "label")
        counts.set(el.type, (counts.get(el.type) ?? 0) + 1);
    const list = [...counts]
      .map(([type, n]) => `${n} ${type}${n > 1 ? "s" : ""}`)
      .join(", ");
    if (list) parts.push(`It has ${list}.`);
    for (const el of this.doc.elements)
      if (el.type === "function" && !this.traceables.some((t) => t.id === el.id))
        parts.push(
          `${el.label ?? el.id} has no sound: ${tryCompileExpr(el.expr).ok ? "it lies outside the plot" : "its equation cannot be read"}.`,
        );
    const stops = this.places().length;
    if (this.announceLandmarks && stops)
      parts.push(
        stops === 1
          ? "1 key point. Press L to visit it."
          : `${stops} key points. Press L to visit them.`,
      );
    return parts.join(" ");
  }

  private cue(kind: CueKind, pan: number, landmark?: Landmark): void {
    this.emit("cue", landmark ? { kind, pan, landmark } : { kind, pan });
  }

  private say(text: string, priority: Speech["priority"]): void {
    this.emit("speech", { text, priority });
  }

  /** Say something through whatever listens for speech (SpeechBridge, a persona simulator). */
  announce(text: string, priority: Speech["priority"] = "polite"): void {
    if (!this.disposed) this.say(text, priority);
  }
}

export function createExplorer(
  doc: TactileDoc,
  options?: ExplorerOptions,
): Explorer {
  return new Explorer(doc, options);
}
