import type { Task, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { roundTo, speakPlace } from "./analysis";
import { Emitter } from "./emitter";
import { Explorer, type Command, type ExplorerOptions } from "./explorer";
import { normalizedDistance } from "./sonify";

/**
 * Solve and Draw Back homework (F09).
 *
 * A HomeworkSession wraps an Explorer, lets the student mark points, connect nodes and move
 * sliders by keyboard alone, and records every action with a timestamp so the teacher can
 * replay how the student reasoned. gradeHomework scores the answer deterministically.
 */

// ---------------------------------------------------------------- task targets

export interface MoveTarget {
  at: Vec2;
  /** Allowed distance as a share of the plot's diagonal. Default 0.03. */
  tolerance?: number;
}
export interface MarkTarget {
  points: Vec2[];
  tolerance?: number;
}
export interface ParamsTarget {
  values: Record<string, number>;
  /** Allowed absolute difference per parameter. Default: one slider step. */
  tolerance?: number;
}
export interface ConnectTarget {
  /** Node id pairs that must be connected. Order does not matter. */
  edges: [string, string][];
}

export interface HomeworkAnswer {
  /** Where the cursor was when the student submitted. */
  cursor: Vec2;
  marks: Vec2[];
  params: Record<string, number>;
  edges: [string, string][];
}

export type HomeworkAction =
  | { t: number; type: "command"; command: Command }
  | { t: number; type: "mark"; at: Vec2 }
  | { t: number; type: "undo" }
  | { t: number; type: "select"; node: string }
  /** The chosen first end was let go: chosen again, or already connected to the second one. */
  | { t: number; type: "clear" }
  | { t: number; type: "connect"; from: string; to: string }
  | { t: number; type: "submit" };

/** What one answer can hold. The server refuses more, so the session stops there and says so. */
export const HOMEWORK_LIMITS = { marks: 50, edges: 100, actions: 5000 } as const;

/** An action before its timestamp is added. */
type ActionInput = HomeworkAction extends infer A ? (A extends HomeworkAction ? Omit<A, "t"> : never) : never;

export interface GradeItem {
  ok: boolean;
  message: string;
}

export interface GradeResult {
  score: number;
  items: GradeItem[];
  summary: string;
  graded: boolean;
}

/** Check a task's target before it is saved, so a teacher cannot create an ungradable task. */
export function validateTask(doc: TactileDoc, task: Task): string | null {
  const t = (task.target ?? {}) as Record<string, unknown>;
  const isVec = (v: unknown): v is Vec2 => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n));
  switch (task.kind) {
    case "move_landmark":
      return isVec(t.at) ? null : "The target point is missing.";
    case "mark_points":
      return Array.isArray(t.points) && t.points.length > 0 && t.points.length <= 20 && t.points.every(isVec) ? null : "Give 1 to 20 target points.";
    case "set_params": {
      const values = t.values as Record<string, unknown> | undefined;
      if (!values || typeof values !== "object" || Object.keys(values).length === 0) return "Give at least one parameter value.";
      for (const [id, v] of Object.entries(values)) {
        const p = doc.params.find((q) => q.id === id);
        if (!p) return `The diagram has no parameter "${id}".`;
        if (typeof v !== "number" || v < p.min || v > p.max) return `${p.label} must be between ${p.min} and ${p.max}.`;
      }
      return null;
    }
    case "connect": {
      const nodes = new Set(doc.elements.filter((e) => e.type === "node").map((e) => e.id));
      const edges = t.edges as unknown;
      if (!Array.isArray(edges) || edges.length === 0) return "Give at least one connection.";
      for (const e of edges) {
        if (!Array.isArray(e) || e.length !== 2 || !nodes.has(e[0]) || !nodes.has(e[1])) return "Every connection must join two nodes of the diagram.";
      }
      return null;
    }
    case "free":
      return null;
  }
}

// ---------------------------------------------------------------- grading

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Pair marks with targets so that as many as possible fit, each used once. Taking the nearest mark for
 * one target after the other can use up the only mark that another target could have had.
 */
function matchMarks(targets: readonly Vec2[], marks: readonly Vec2[], isNear: (p: Vec2, q: Vec2) => boolean): Map<number, number> {
  const markOf = new Map<number, number>(); // target to mark
  const targetOf = new Map<number, number>(); // mark to target
  const place = (target: number, tried: Set<number>): boolean =>
    marks.some((m, i) => {
      if (tried.has(i) || !isNear(targets[target]!, m)) return false;
      tried.add(i);
      const other = targetOf.get(i);
      if (other !== undefined && !place(other, tried)) return false;
      markOf.set(target, i);
      targetOf.set(i, target);
      return true;
    });
  targets.forEach((_, t) => place(t, new Set()));
  return markOf;
}

export function gradeHomework(doc: TactileDoc, task: Task, answer: HomeworkAnswer): GradeResult {
  // A student's copy of a homework has no target (the server keeps the answer to itself and grades
  // again), so the browser cannot grade it. Before this check, submit() threw and nothing was sent.
  if (task.kind !== "free" && validateTask(doc, task)) return { score: 0, items: [], summary: "Sent for grading.", graded: false };
  const t = (task.target ?? {}) as Record<string, unknown>;
  const say = (p: Vec2) => speakPlace(p, doc.space);
  const items: GradeItem[] = [];
  let score = 0;

  switch (task.kind) {
    case "move_landmark": {
      const target = t as unknown as MoveTarget;
      const d = normalizedDistance(answer.cursor, target.at, doc.space);
      const tol = target.tolerance ?? 0.03;
      score = d <= tol ? 100 : Math.max(0, Math.round(100 * (1 - (d - tol) / (tol * 5))));
      items.push({ ok: d <= tol, message: d <= tol ? `You found it at ${say(answer.cursor)}.` : `You stopped at ${say(answer.cursor)}. The answer is ${say(target.at)}.` });
      break;
    }
    case "mark_points": {
      const target = t as unknown as MarkTarget;
      const tol = target.tolerance ?? 0.03;
      const found = matchMarks(target.points, answer.marks, (p, q) => normalizedDistance(p, q, doc.space) <= tol);
      target.points.forEach((p, i) => items.push({ ok: found.has(i), message: `${found.has(i) ? "Found" : "Missed"} ${say(p)}.` }));
      const used = new Set(found.values());
      answer.marks.forEach((m, i) => {
        if (!used.has(i)) items.push({ ok: false, message: `Extra mark at ${say(m)}.` });
      });
      const hits = found.size;
      const precision = answer.marks.length ? hits / answer.marks.length : 0;
      const recall = hits / target.points.length;
      score = precision + recall ? Math.round((200 * precision * recall) / (precision + recall)) : 0;
      break;
    }
    case "set_params": {
      const target = t as unknown as ParamsTarget;
      const entries = Object.entries(target.values);
      let ok = 0;
      for (const [id, want] of entries) {
        const p = doc.params.find((q) => q.id === id)!;
        const got = answer.params[id] ?? p.value;
        const good = Math.abs(got - want) <= (target.tolerance ?? p.step) + 1e-9;
        if (good) ok++;
        items.push({ ok: good, message: good ? `${p.label} is right: ${roundTo(got, 4)}.` : `${p.label} is ${roundTo(got, 4)}; it should be ${want}.` });
      }
      score = Math.round((100 * ok) / entries.length);
      break;
    }
    case "connect": {
      const target = t as unknown as ConnectTarget;
      const want = new Set(target.edges.map(([a, b]) => pairKey(a, b)));
      const got = new Set(answer.edges.map(([a, b]) => pairKey(a, b)));
      const label = (id: string) => {
        const n = doc.elements.find((e) => e.id === id);
        return n?.label ?? id;
      };
      let hits = 0;
      for (const k of want) {
        const [a, b] = k.split("|") as [string, string];
        const ok = got.has(k);
        if (ok) hits++;
        items.push({ ok, message: ok ? `Connected ${label(a)} to ${label(b)}.` : `Missing the connection from ${label(a)} to ${label(b)}.` });
      }
      for (const k of got) {
        if (want.has(k)) continue;
        const [a, b] = k.split("|") as [string, string];
        items.push({ ok: false, message: `Extra connection from ${label(a)} to ${label(b)}.` });
      }
      const precision = got.size ? hits / got.size : 0;
      const recall = hits / want.size;
      score = precision + recall ? Math.round((200 * precision * recall) / (precision + recall)) : 0;
      break;
    }
    case "free":
      return { score: 100, items: [{ ok: true, message: "Submitted. Your teacher will look at it." }], summary: "Submitted for your teacher to review.", graded: false };
  }

  const right = items.filter((i) => i.ok).length;
  const summary = score === 100 ? "Everything is right. Well done." : `Score ${score} out of 100. ${right} of ${items.length} right.`;
  return { score, items, summary, graded: true };
}

// ---------------------------------------------------------------- the session

export interface HomeworkEvents extends Record<string, unknown> {
  marks: { marks: Vec2[] };
  edges: { edges: [string, string][]; selected: string | null };
  message: { text: string };
}

/** Movement that arrives faster than this (a held key, a finger, a slider) is one step of the replay. */
const ONE_STEP_MS = 250;

/** True when `next` leaves no trace of `prev`: a move after a move, or the same slider again. */
function overrides(next: HomeworkAction | undefined, prev: HomeworkAction): boolean {
  if (next?.type !== "command" || prev.type !== "command") return false;
  const [n, p] = [next.command, prev.command];
  return (n.type === "moveTo" && p.type === "moveTo") || (n.type === "setParam" && p.type === "setParam" && n.id === p.id);
}

export class HomeworkSession extends Emitter<HomeworkEvents> {
  readonly explorer: Explorer;
  private readonly started: number;
  private log: HomeworkAction[] = [];
  private readonly markList: Vec2[] = [];
  private readonly edgeList: [string, string][] = [];
  /** The completed answers in the order they were made, so Undo always takes back the newest one. */
  private readonly done: ("mark" | "connect")[] = [];
  private selected: string | null = null;
  private readonly now: () => number;

  constructor(
    readonly doc: TactileDoc,
    readonly task: Task,
    options: ExplorerOptions & { now?: () => number } = {},
  ) {
    super();
    this.now = options.now ?? (() => Date.now());
    this.started = this.now();
    // Landmarks would give the answer away in most tasks: announce them only for free tasks.
    this.explorer = new Explorer(doc, { announceLandmarks: task.kind === "free", ...options });
    // Values the student opened the diagram with are part of the way, so a replay starts from them too.
    for (const p of doc.params) {
      const value = this.explorer.params[p.id]!;
      if (value !== p.value) this.record({ type: "command", command: { type: "setParam", id: p.id, value } });
    }
  }

  private record(action: ActionInput): void {
    const entry = { ...action, t: this.now() - this.started } as HomeworkAction;
    const last = this.log[this.log.length - 1];
    if (last && overrides(entry, last) && entry.t - last.t < ONE_STEP_MS) {
      this.log[this.log.length - 1] = { ...entry, t: last.t };
      return;
    }
    if (this.log.length >= HOMEWORK_LIMITS.actions - 1) this.thinLog();
    this.log.push(entry);
  }

  /** A very long session: leave out every second step that the next one overrides, so the log still covers all of it. */
  private thinLog(): void {
    let left = false;
    this.log = this.log.filter((a, i) => {
      left = !left && overrides(this.log[i + 1], a);
      return !left;
    });
  }

  private say(text: string): void {
    this.emit("message", { text });
  }

  private labelOf(id: string): string {
    return this.doc.elements.find((e) => e.id === id)?.label ?? id;
  }

  command(command: Command): void {
    this.explorer.command(command);
    // Moves are kept as the place they led to: a replay needs no step sizes, and steps in a row can be joined.
    const isMove = command.type === "move" && this.explorer.currentMode !== "walk";
    const [x, y] = this.explorer.position;
    const place: Command = Number.isFinite(y) && this.explorer.currentMode === "free" ? { type: "moveTo", x, y } : { type: "moveTo", x };
    this.record({ type: "command", command: isMove ? place : command });
  }

  /** The keys decide which action it is; `apply` does it and the log keeps it, so a replay does exactly the same. */
  private act(action: ActionInput, words?: string): void {
    this.record(action);
    this.apply(action, words);
  }

  /** Do what one action says, and tell it. The replay calls this with the actions of a log. */
  apply(action: ActionInput, words?: string): void {
    switch (action.type) {
      case "command":
        this.explorer.command(action.command);
        return;
      case "mark":
        this.markList.push(action.at);
        this.done.push("mark");
        this.emit("marks", { marks: [...this.markList] });
        return this.say(`Marked ${speakPlace(action.at, this.doc.space)}. ${this.markList.length} mark${this.markList.length === 1 ? "" : "s"}.`);
      case "select":
        this.selected = action.node;
        this.tellEdges();
        return this.say(`Selected ${this.labelOf(action.node)}. Move to another junction and press C again.`);
      case "clear":
        this.selected = null;
        this.tellEdges();
        return this.say(words ?? "Selection cleared.");
      case "connect":
        this.selected = null;
        this.edgeList.push([action.from, action.to]);
        this.done.push("connect");
        this.tellEdges();
        return this.say(`Connected ${this.labelOf(action.from)} to ${this.labelOf(action.to)}.`);
      case "undo": {
        if (this.selected) {
          const label = this.labelOf(this.selected);
          this.selected = null;
          this.tellEdges();
          return this.say(`Cancelled the connection from ${label}.`);
        }
        const last = this.done.pop();
        if (!last) return this.say("Nothing to undo.");
        if (last === "mark") {
          this.markList.pop();
          this.emit("marks", { marks: [...this.markList] });
          return this.say("Removed the last mark.");
        }
        this.edgeList.pop();
        this.tellEdges();
        return this.say("Removed the last connection.");
      }
    }
  }

  private tellEdges(): void {
    this.emit("edges", { edges: [...this.edgeList], selected: this.selected });
  }

  /** Mark the cursor position (key M). */
  mark(): void {
    const [x, y] = this.explorer.position;
    if (!Number.isFinite(y)) return this.say("Nothing to mark: the curve is undefined here.");
    if (this.markList.length >= HOMEWORK_LIMITS.marks) return this.say("That is the most marks an answer can hold. Press U to undo one.");
    this.act({ type: "mark", at: [roundTo(x, 6), roundTo(y, 6)] });
  }

  /**
   * Undo (key U): an unfinished connection first (its first end is let go), then the newest completed
   * answer, mark or connection.
   */
  undo(): void {
    if (this.selected || this.done.length) this.act({ type: "undo" });
    else this.say("Nothing to undo.");
  }

  /** The node within reach of the cursor: 8 percent of the plot. */
  private nearestNode(): string | null {
    const at = this.explorer.position;
    let best: { id: string; d: number } | null = null;
    for (const el of this.doc.elements) {
      if (el.type !== "node") continue;
      const d = normalizedDistance(el.at, at, this.doc.space);
      if (d <= 0.08 && (!best || d < best.d)) best = { id: el.id, d };
    }
    return best && best.id;
  }

  /** Select the nearest node; the second selection connects the two (key C). */
  connect(): void {
    const node = this.nearestNode();
    const from = this.selected;
    if (!node) return this.say("No junction here. Move closer to one.");
    if (!from) return this.act({ type: "select", node });
    if (from === node) return this.act({ type: "clear" });
    if (this.edgeList.some(([a, b]) => pairKey(a, b) === pairKey(from, node))) return this.act({ type: "clear" }, "Those are already connected.");
    if (this.edgeList.length >= HOMEWORK_LIMITS.edges) return this.say("That is the most connections an answer can hold. Press U twice to undo one.");
    this.act({ type: "connect", from, to: node });
  }

  answer(): HomeworkAnswer {
    const { y } = this.doc.space;
    const [px, py] = this.explorer.position;
    // Where the curve is undefined there is no height. An answer needs a number, so it is the edge the curve left through.
    const cursor: Vec2 = [px, Number.isFinite(py) ? py : py > 0 ? y.max : y.min];
    return { cursor, marks: [...this.markList], params: { ...this.explorer.params }, edges: [...this.edgeList] };
  }

  /** Finish: the answer, the replay log and the time taken. The server grades again; this is for instant feedback. */
  submit(): { answer: HomeworkAnswer; actions: HomeworkAction[]; durationMs: number; grade: GradeResult } {
    this.record({ type: "submit" });
    const answer = this.answer();
    return { answer, actions: [...this.log], durationMs: this.now() - this.started, grade: gradeHomework(this.doc, this.task, answer) };
  }

  dispose(): void {
    this.explorer.dispose();
  }
}

// ---------------------------------------------------------------- replay

export interface ReplayStep {
  t: number;
  text: string;
  cursor: Vec2;
  marks: Vec2[];
  edges: [string, string][];
}

/** Rebuild what the student did, step by step, for the teacher's replay view. */
export function buildReplay(doc: TactileDoc, task: Task, actions: HomeworkAction[]): ReplayStep[] {
  const session = new HomeworkSession(doc, task, { now: () => 0 });
  const nodes = new Map(doc.elements.flatMap((e) => (e.type === "node" ? [[e.id, e.at] as const] : [])));
  const steps: ReplayStep[] = [];
  let lastText = "";
  session.on("message", ({ text }) => (lastText = text));
  let before = session.answer().cursor;
  for (const a of actions) {
    lastText = "";
    if (a.type === "submit") lastText = "Submitted.";
    else {
      // The place first: logs from before moves were kept as places, and thinned ones, can stop a little beside it.
      const at = a.type === "mark" ? a.at : a.type === "select" || a.type === "connect" ? nodes.get(a.type === "select" ? a.node : a.to) : undefined;
      if (at) session.explorer.command({ type: "moveTo", x: at[0], y: at[1] });
      session.apply(a);
    }
    const { cursor, marks, edges } = session.answer();
    if (a.type === "command") lastText = describeCommand(a.command, before, cursor);
    steps.push({ t: a.t, text: lastText, cursor, marks, edges });
    before = cursor;
  }
  session.dispose();
  return steps;
}

function describeCommand(c: Command, from: Vec2, to: Vec2): string {
  switch (c.type) {
    case "move":
    case "moveTo": {
      const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      return dx ? (dx > 0 ? "Moved right" : "Moved left") : dy ? (dy > 0 ? "Moved up" : "Moved down") : "Moved";
    }
    case "setParam":
      return `Set ${c.id} to ${c.value}`;
    case "nextLandmark":
    case "prevLandmark":
      return "Jumped to a key point";
    default:
      return c.type.replace(/([A-Z])/g, " $1").toLowerCase();
  }
}

// ---------------------------------------------------------------- draw back

/**
 * Turn a circuit or tree into a "draw it back" task: the student gets the nodes only and must
 * rebuild every connection by keyboard. Returns the stripped document and the grading target.
 */
export function drawBackTask(doc: TactileDoc, prompt?: string): { doc: TactileDoc; task: Task } {
  const nodes = new Set(doc.elements.filter((e) => e.type === "node").map((e) => e.id));
  const edges: [string, string][] = [];
  const kept = doc.elements.filter((e) => {
    if (e.type === "edge" && nodes.has(e.from) && nodes.has(e.to)) {
      if (!edges.some(([a, b]) => pairKey(a, b) === pairKey(e.from, e.to))) edges.push([e.from, e.to]);
      return false;
    }
    return true;
  });
  const keptIds = new Set(kept.map((e) => e.id));
  const stripped: TactileDoc = {
    ...doc,
    id: `${doc.id.slice(0, 64 - "-drawback".length)}-drawback`,
    elements: kept,
    // Landmarks on removed edges would reveal the answer; node landmarks keep only the node name.
    landmarks: doc.landmarks
      .filter((lm) => !lm.on?.length || lm.on.every((id) => keptIds.has(id)))
      .map((lm) => {
        const node = lm.on?.length === 1 ? kept.find((e) => e.id === lm.on![0] && e.type === "node") : undefined;
        return node && node.type === "node" ? { ...lm, say: node.label ?? node.id } : lm;
      }),
    narration: { summary: `${nodes.size} junctions with no connections. Rebuild the ${edges.length} connections.`, tour: [] },
  };
  return {
    doc: stripped,
    task: { kind: "connect", prompt: prompt ?? `Rebuild all ${edges.length} connections of ${doc.meta.title}. Press C on one junction, then C on another to connect them.`, target: { edges } },
  };
}
