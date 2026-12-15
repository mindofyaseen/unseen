import type { Element, Landmark, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { deriveFunctionLandmarks, functionOf, paramScope, speakNumber, speakPoint, type Fn1 } from "./analysis";
import { Emitter } from "./emitter";
import { GraphWalk, canWalk, sentence } from "./graphwalk";
import {
  DEFAULT_SONIFY,
  clamp,
  diagonal,
  gridCrossings,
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
  /** Speak and chime when a landmark is reached. Off in the Blindfold Challenge. */
  announceLandmarks?: boolean;
  /** Normal step as a fraction of the x range. */
  stepFraction?: number;
  sonify?: SonifyConfig;
}

interface Traceable {
  id: string;
  label: string;
  f: Fn1;
  a: number;
  b: number;
  timbre: Timbre;
}

interface Shape {
  id: string;
  label: string;
  /** Polyline approximating the element (one point for points, nodes and labels). */
  points: Vec2[];
  timbre: Timbre;
}

const TIMBRES: readonly Timbre[] = ["sine", "triangle", "square", "sawtooth"];
const COMPONENT_TIMBRE: Record<string, Timbre> = {
  wire: "sine",
  resistor: "sawtooth",
  battery: "square",
  capacitor: "triangle",
  bulb: "triangle",
};

function timbreOf(el: Element, index: number): Timbre {
  if (el.sound && (TIMBRES as readonly string[]).includes(el.sound)) return el.sound as Timbre;
  if (el.type === "edge" && el.component) return COMPONENT_TIMBRE[el.component] ?? "sine";
  return TIMBRES[index % TIMBRES.length]!;
}

function describeElement(el: Element): string {
  const name = el.label ?? el.id;
  switch (el.type) {
    case "function":
      return `${name}, a curve`;
    case "edge":
      return el.component ? `${name}, ${el.component}${el.value ? ` ${el.value}` : ""}` : `${name}, a connection`;
    case "node":
      return `${name}, a junction`;
    case "label":
      return `label: ${el.text}`;
    default:
      return `${name}, a ${el.type}`;
  }
}

function distanceToPolyline(p: Vec2, pts: Vec2[]): number {
  if (pts.length === 1) return Math.hypot(p[0] - pts[0]![0], p[1] - pts[0]![1]);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    if (![ax, ay, bx, by].every(Number.isFinite)) continue;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : clamp(((p[0] - ax) * dx + (p[1] - ay) * dy) / len2, 0, 1);
    best = Math.min(best, Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)));
  }
  return best;
}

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
  private shapes: Shape[] = [];
  private landmarkList: Landmark[] = [];
  private focus = 0;
  private cursor: Vec2;
  private landmarkIndex = -1;
  private disposed = false;
  /** Node by node navigation, when the diagram has nodes (trees, graphs, flowcharts, circuits). */
  private readonly walk: GraphWalk | null;

  constructor(doc: TactileDoc, options: ExplorerOptions = {}) {
    super();
    this.doc = doc;
    this.cfg = options.sonify ?? DEFAULT_SONIFY;
    this.announceLandmarks = options.announceLandmarks ?? true;
    this.stepFraction = options.stepFraction ?? 1 / 80;
    this.paramValues = Object.fromEntries(doc.params.map((p) => [p.id, p.value]));
    this.rebuild();
    this.walk = canWalk(doc) ? new GraphWalk(doc) : null;
    // A diagram made of nodes and edges (and no curve) starts in walk mode: structure first.
    const walkFirst = this.walk && this.traceables.length === 0 && doc.elements.some((e) => e.type === "edge");
    this.mode = options.mode ?? (this.traceables.length > 0 ? "trace" : walkFirst ? "walk" : "free");
    if (this.mode === "trace" && this.traceables.length === 0) this.mode = "free";
    if (this.mode === "walk" && !this.walk) this.mode = "free";
    const { x, y } = doc.space;
    const startX = this.mode === "trace" ? this.traceables[0]!.a : (x.min + x.max) / 2;
    this.cursor = [startX, this.mode === "trace" ? this.traceables[0]!.f(startX) : (y.min + y.max) / 2];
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
    return this.mode === "trace" ? (this.traceables[this.focus]?.id ?? null) : (this.nearestShape()?.shape.id ?? null);
  }

  /** True when the diagram can be walked node by node. */
  get walkable(): boolean {
    return this.walk !== null;
  }

  /**
   * The curve being traced (or the first curve), sampled evenly across the diagram's x range, with
   * the sample nearest the cursor. Used to draw the curve on a refreshable Braille display (ADR-040).
   */
  sampleCurve(count = 80): { label: string; ys: number[]; cursor: number; yMin: number; yMax: number; xMin: number; xMax: number } | null {
    const t = this.traceables[this.mode === "trace" ? this.focus : 0];
    if (!t || count < 2) return null;
    const { x, y } = this.doc.space;
    const ys = Array.from({ length: count }, (_, i) => {
      const xi = x.min + ((x.max - x.min) * i) / (count - 1);
      return xi < t.a || xi > t.b ? Number.NaN : t.f(xi);
    });
    const cursor = Math.round(((this.cursor[0] - x.min) / (x.max - x.min || 1)) * (count - 1));
    return { label: t.label, ys, cursor: Math.max(0, Math.min(count - 1, cursor)), yMin: y.min, yMax: y.max, xMin: x.min, xMax: x.max };
  }

  /** The sound that should be playing right now. */
  /** Change how the diagram sounds (the personal sound profile) without moving the cursor. */
  setSonify(cfg: SonifyConfig): void {
    this.cfg = cfg;
    this.emit("tone", this.tone());
  }

  tone(): ToneFrame {
    const pan = xToPan(this.cursor[0], this.doc.space, this.cfg);
    if (this.mode === "trace") {
      const t = this.traceables[this.focus]!;
      const y = this.cursor[1];
      if (!Number.isFinite(y)) return { active: false, pan, hz: this.cfg.lowHz, gain: 0, timbre: t.timbre, clipped: true };
      const { hz, clipped } = yToFrequency(y, this.doc.space, this.cfg);
      return { active: true, pan, hz, gain: clipped ? 0.35 : 0.8, timbre: t.timbre, clipped };
    }
    const near = this.nearestShape();
    const { hz, clipped } = yToFrequency(this.cursor[1], this.doc.space, this.cfg);
    const gain = near ? proximityGain(near.distanceRatio) : 0;
    return { active: gain > 0.01, pan, hz, gain, timbre: near?.shape.timbre ?? "sine", clipped };
  }

  // ---------------------------------------------------------------- commands

  command(cmd: Command): void {
    if (this.disposed) return;
    switch (cmd.type) {
      case "move":
        if (this.mode === "walk") return this.walkCommand(cmd.dx ? (cmd.dx > 0 ? "next" : "prev") : (cmd.dy ?? 0) > 0 ? "back" : "follow");
        return this.move(cmd.dx ?? 0, cmd.dy ?? 0, cmd.scale ?? "normal");
      case "moveTo":
        if (this.mode === "walk") return this.walkArrive(this.walk!.goTo(this.walk!.nearest([cmd.x, cmd.y ?? this.cursor[1]])));
        return this.moveTo(cmd.x, cmd.y);
      case "walk":
        return this.walkCommand(cmd.step);
      case "home":
        if (this.mode === "walk") return this.walkArrive(this.walk!.home());
        return this.moveTo(this.mode === "trace" ? this.traceables[this.focus]!.a : this.doc.space.x.min, undefined);
      case "end":
        if (this.mode === "walk") return this.say(this.walk!.outline(), "assertive");
        return this.moveTo(this.mode === "trace" ? this.traceables[this.focus]!.b : this.doc.space.x.max, undefined);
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
        return this.say(this.mode === "walk" ? this.walk!.whereAmI() : this.whereAmIText(), "assertive");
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

  private rebuild(): void {
    const scope = paramScope(this.doc.params, this.paramValues);
    const { x } = this.doc.space;
    const nodes = new Map<string, Vec2>();
    for (const el of this.doc.elements) if (el.type === "node") nodes.set(el.id, el.at);

    this.traceables = [];
    this.shapes = [];
    this.doc.elements.forEach((el, index) => {
      const timbre = timbreOf(el, index);
      const label = el.label ?? el.id;
      switch (el.type) {
        case "function": {
          const f = functionOf(el.expr, scope);
          const [a, b] = el.domain ?? [x.min, x.max];
          const lo = Math.max(a, x.min);
          const hi = Math.min(b, x.max);
          this.traceables.push({ id: el.id, label, f, a: lo, b: hi, timbre });
          const pts: Vec2[] = [];
          for (let i = 0; i <= 400; i++) {
            const px = lo + ((hi - lo) * i) / 400;
            pts.push([px, f(px)]);
          }
          this.shapes.push({ id: el.id, label, points: pts, timbre });
          break;
        }
        case "curve":
          this.shapes.push({ id: el.id, label, points: el.closed ? [...el.points, el.points[0]!] : el.points, timbre });
          break;
        case "polygon":
        case "region":
          this.shapes.push({ id: el.id, label, points: [...el.points, el.points[0]!], timbre });
          break;
        case "segment":
          this.shapes.push({ id: el.id, label, points: [el.from, el.to], timbre });
          break;
        case "edge": {
          const a = nodes.get(el.from);
          const b = nodes.get(el.to);
          if (a && b) this.shapes.push({ id: el.id, label, points: [a, b], timbre });
          break;
        }
        case "point":
        case "node":
        case "label":
          this.shapes.push({ id: el.id, label, points: [el.at], timbre });
          break;
      }
    });

    // Function landmarks are always recomputed from the math; other landmarks come from the document.
    const functionIds = new Set(this.traceables.map((t) => t.id));
    const kept = this.doc.landmarks.filter((lm) => !lm.on?.some((id) => functionIds.has(id)));
    const derived = functionIds.size > 0 ? deriveFunctionLandmarks(this.doc, this.paramValues) : [];
    this.landmarkList = [...kept, ...derived].sort((p, q) => p.at[0] - q.at[0] || p.at[1] - q.at[1]);
  }

  private step(scale: StepScale): number {
    const range = this.doc.space.x.max - this.doc.space.x.min;
    const factor = scale === "fine" ? 0.2 : scale === "coarse" ? 5 : 1;
    return range * this.stepFraction * factor;
  }

  private stepY(scale: StepScale): number {
    const range = this.doc.space.y.max - this.doc.space.y.min;
    const factor = scale === "fine" ? 0.2 : scale === "coarse" ? 5 : 1;
    return range * this.stepFraction * factor;
  }

  private move(dx: number, dy: number, scale: StepScale): void {
    const nx = this.cursor[0] + dx * this.step(scale);
    const ny = this.mode === "free" ? this.cursor[1] + dy * this.stepY(scale) : undefined;
    this.moveTo(nx, ny);
  }

  private moveTo(x: number, y: number | undefined): void {
    if (!Number.isFinite(x)) return;
    const prev = this.cursor;
    const { space } = this.doc;
    let nx: number;
    let ny: number;
    let hitBoundary = false;

    if (this.mode === "trace") {
      const t = this.traceables[this.focus]!;
      nx = clamp(x, t.a, t.b);
      hitBoundary = nx !== x;
      ny = t.f(nx);
    } else {
      nx = clamp(x, space.x.min, space.x.max);
      const wantY = y ?? prev[1];
      ny = clamp(wantY, space.y.min, space.y.max);
      hitBoundary = nx !== x || ny !== wantY;
    }

    this.cursor = [nx, ny];
    const pan = xToPan(nx, space, this.cfg);

    if (hitBoundary) this.cue("boundary", pan);
    if (prev[0] !== 0 && (prev[0] < 0) !== (nx < 0)) this.cue("y-axis", pan);
    if (Number.isFinite(prev[1]) && Number.isFinite(ny) && prev[1] !== 0 && (prev[1] < 0) !== (ny < 0)) this.cue("x-axis", pan);
    if (gridCrossings(prev[0], nx, space.grid?.major).length > 0) this.cue("grid", pan);
    if (this.mode === "trace") {
      const wasClipped = yToFrequency(prev[1], space, this.cfg).clipped;
      const isClipped = yToFrequency(ny, space, this.cfg).clipped;
      if (isClipped && !wasClipped) this.cue("clipped", pan);
    }

    this.detectLandmarks(prev, this.cursor);
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: this.focusedElementId });
    this.emit("tone", this.tone());
  }

  private detectLandmarks(prev: Vec2, next: Vec2): void {
    const tolerance = diagonal(this.doc.space) * 0.01;
    const focusId = this.mode === "trace" ? this.traceables[this.focus]!.id : null;
    for (const lm of this.landmarkList) {
      if (focusId && lm.on && !lm.on.includes(focusId)) continue;
      const lo = Math.min(prev[0], next[0]);
      const hi = Math.max(prev[0], next[0]);
      const crossed = this.mode === "trace" && lo !== hi && lm.at[0] >= lo && lm.at[0] <= hi && prev[0] !== lm.at[0];
      const near = Math.hypot(next[0] - lm.at[0], next[1] - lm.at[1]) <= tolerance;
      const wasNear = Math.hypot(prev[0] - lm.at[0], prev[1] - lm.at[1]) <= tolerance;
      if ((crossed || near) && !wasNear) this.reachLandmark(lm);
    }
  }

  private reachLandmark(lm: Landmark): void {
    if (!this.announceLandmarks) return;
    this.landmarkIndex = this.landmarkList.indexOf(lm);
    this.cue("landmark", xToPan(lm.at[0], this.doc.space, this.cfg), lm);
    this.say(lm.say ?? `${lm.kind} at ${speakPoint(lm.at)}`, "polite");
  }

  private cycleElement(direction: 1 | -1): void {
    if (this.mode === "trace") {
      if (this.traceables.length < 2) {
        this.cue("error", xToPan(this.cursor[0], this.doc.space, this.cfg));
        this.say("There is only one curve here.", "assertive");
        return;
      }
      this.focus = (this.focus + direction + this.traceables.length) % this.traceables.length;
      const t = this.traceables[this.focus]!;
      const x = clamp(this.cursor[0], t.a, t.b);
      this.cursor = [x, t.f(x)];
      this.cue("element", xToPan(x, this.doc.space, this.cfg));
      this.say(`Now tracing ${t.label}`, "assertive");
      this.emit("cursor", { at: this.position, mode: this.mode, elementId: t.id });
      this.emit("tone", this.tone());
      return;
    }
    // Free mode: jump to the centre of the next element.
    if (this.shapes.length === 0) return;
    const current = this.nearestShape()?.shape;
    const index = current ? this.shapes.indexOf(current) : -1;
    const next = this.shapes[(index + direction + this.shapes.length) % this.shapes.length]!;
    const finite = next.points.filter((p) => p.every(Number.isFinite));
    const mid = finite[Math.floor(finite.length / 2)] ?? finite[0];
    if (!mid) return;
    this.cursor = [mid[0], mid[1]];
    const el = this.doc.elements.find((e) => e.id === next.id);
    this.cue("element", xToPan(mid[0], this.doc.space, this.cfg));
    this.say(el ? describeElement(el) : next.label, "assertive");
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: next.id });
    this.emit("tone", this.tone());
  }

  private jumpLandmark(direction: 1 | -1): void {
    const focusId = this.mode === "trace" ? this.traceables[this.focus]!.id : null;
    const candidates = this.landmarkList.filter((lm) => !focusId || !lm.on || lm.on.includes(focusId));
    if (candidates.length === 0) {
      this.say("No landmarks here.", "assertive");
      return;
    }
    const x = this.cursor[0];
    const eps = 1e-9 * (this.doc.space.x.max - this.doc.space.x.min);
    const target =
      direction === 1
        ? (candidates.find((lm) => lm.at[0] > x + eps) ?? candidates[0]!)
        : ([...candidates].reverse().find((lm) => lm.at[0] < x - eps) ?? candidates[candidates.length - 1]!);
    if (this.mode === "walk") {
      this.landmarkIndex = this.landmarkList.indexOf(target);
      const node = target.on?.find((id) => this.walk!.nodes.has(id)) ?? this.walk!.nearest(target.at);
      const res = this.walk!.goTo(node);
      return this.walkArrive({ ...res, text: this.announceLandmarks && target.say && !this.walk!.isTree ? `${sentence(target.say)} ${res.text}` : res.text });
    }
    this.cursor = this.mode === "trace" ? [target.at[0], this.traceables[this.focus]!.f(target.at[0])] : [target.at[0], target.at[1]];
    this.landmarkIndex = this.landmarkList.indexOf(target);
    const pan = xToPan(target.at[0], this.doc.space, this.cfg);
    if (this.announceLandmarks) {
      this.cue("landmark", pan, target);
      this.say(target.say ?? `${target.kind} at ${speakPoint(target.at)}`, "assertive");
    } else {
      this.cue("element", pan);
    }
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: this.focusedElementId });
    this.emit("tone", this.tone());
  }

  /** The mode T switches to: trace, free and walk in turn, skipping those this diagram cannot use. */
  private nextMode(): ExplorerMode {
    const order: ExplorerMode[] = ["trace", "free", "walk"];
    const usable = order.filter((m) => (m === "trace" ? this.traceables.length > 0 : m === "walk" ? this.walk !== null : true));
    return usable[(usable.indexOf(this.mode) + 1) % usable.length]!;
  }

  private walkCommand(step: "next" | "prev" | "follow" | "back"): void {
    if (this.mode !== "walk" || !this.walk) {
      this.cue("error", xToPan(this.cursor[0], this.doc.space, this.cfg));
      this.say("Walking needs a diagram with nodes. Press T to change mode.", "assertive");
      return;
    }
    if (step === "next" || step === "prev") {
      const { text, link } = this.walk.select(step === "next" ? 1 : -1);
      const to = link ? this.walk.nodes.get(link.to)!.at : this.cursor;
      this.cue(link ? "grid" : "boundary", xToPan(to[0], this.doc.space, this.cfg));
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
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: this.focusedElementId });
    this.emit("tone", this.tone());
  }

  private setMode(mode: ExplorerMode): void {
    if (mode === this.mode) return;
    if (mode === "walk") {
      if (!this.walk) {
        this.cue("error", 0);
        this.say("Walk mode needs a diagram with nodes. This one has none.", "assertive");
        return;
      }
      this.mode = "walk";
      const res = this.walk.goTo(this.walk.nearest(this.cursor));
      return this.walkArrive({ ...res, text: `Walk mode: left and right choose a way on, down follows it, up goes back. ${res.text}` });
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
    this.say(mode === "trace" ? "Trace mode: left and right follow the curve." : "Free mode: arrows move in every direction.", "assertive");
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: this.focusedElementId });
    this.emit("tone", this.tone());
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
    this.emit("cursor", { at: this.position, mode: this.mode, elementId: this.focusedElementId });
    this.emit("tone", this.tone());
  }

  private nearestShape(): { shape: Shape; distanceRatio: number } | null {
    let best: { shape: Shape; distanceRatio: number } | null = null;
    const diag = diagonal(this.doc.space);
    for (const shape of this.shapes) {
      const d = distanceToPolyline(this.cursor, shape.points) / diag;
      if (!best || d < best.distanceRatio) best = { shape, distanceRatio: d };
    }
    return best;
  }

  private whereAmIText(): string {
    const [x, y] = this.cursor;
    if (this.mode === "trace") {
      const t = this.traceables[this.focus]!;
      return Number.isFinite(y) ? `On ${t.label} at x ${speakNumber(x)}, y ${speakNumber(y)}` : `On ${t.label} at x ${speakNumber(x)}, where it is undefined`;
    }
    const near = this.nearestShape();
    const where = `At x ${speakNumber(x)}, y ${speakNumber(y)}`;
    if (!near) return where;
    const el = this.doc.elements.find((e) => e.id === near.shape.id);
    const closeness = near.distanceRatio < 0.02 ? "on" : near.distanceRatio < 0.1 ? "near" : "far from";
    return `${where}, ${closeness} ${el ? describeElement(el) : near.shape.label}`;
  }

  private describeText(): string {
    const { meta, narration, space } = this.doc;
    const parts = [meta.title + "."];
    if (narration?.summary) parts.push(narration.summary);
    if (this.mode === "walk") {
      parts.push(this.walk!.outline());
      return parts.join(" ");
    }
    parts.push(`x runs from ${speakNumber(space.x.min)} to ${speakNumber(space.x.max)}, y from ${speakNumber(space.y.min)} to ${speakNumber(space.y.max)}.`);
    const counts = new Map<string, number>();
    for (const el of this.doc.elements) if (el.type !== "label") counts.set(el.type, (counts.get(el.type) ?? 0) + 1);
    const list = [...counts].map(([type, n]) => `${n} ${type}${n > 1 ? "s" : ""}`).join(", ");
    if (list) parts.push(`It has ${list}.`);
    if (this.announceLandmarks && this.landmarkList.length) parts.push(`${this.landmarkList.length} landmarks. Press L to visit them.`);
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

export function createExplorer(doc: TactileDoc, options?: ExplorerOptions): Explorer {
  return new Explorer(doc, options);
}
