import type { Task, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { roundTo, speakPoint } from "./analysis";
import { Emitter } from "./emitter";
import { Explorer, type Command, type ExplorerOptions } from "./explorer";
import { diagonal } from "./sonify";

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
  /** Allowed distance as a fraction of the plot diagonal. Default 0.03. */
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
  | { t: number; type: "connect"; from: string; to: string }
  | { t: number; type: "submit" };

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

export function gradeHomework(doc: TactileDoc, task: Task, answer: HomeworkAnswer): GradeResult {
  const t = (task.target ?? {}) as Record<string, unknown>;
  const diag = diagonal(doc.space);
  const items: GradeItem[] = [];
  let score = 0;

  switch (task.kind) {
    case "move_landmark": {
      const target = t as unknown as MoveTarget;
      const d = Math.hypot(answer.cursor[0] - target.at[0], answer.cursor[1] - target.at[1]) / diag;
      const tol = target.tolerance ?? 0.03;
      score = d <= tol ? 100 : Math.max(0, Math.round(100 * (1 - (d - tol) / (tol * 5))));
      items.push({ ok: d <= tol, message: d <= tol ? `You found it at ${speakPoint(answer.cursor)}.` : `You stopped at ${speakPoint(answer.cursor)}. The answer is ${speakPoint(target.at)}.` });
      break;
    }
    case "mark_points": {
      const target = t as unknown as MarkTarget;
      const tol = (target.tolerance ?? 0.03) * diag;
      const unused = [...answer.marks];
      let hits = 0;
      for (const p of target.points) {
        let best = -1;
        let bestD = Infinity;
        unused.forEach((m, i) => {
          const d = Math.hypot(m[0] - p[0], m[1] - p[1]);
          if (d < bestD) [best, bestD] = [i, d];
        });
        const ok = best >= 0 && bestD <= tol;
        if (ok) {
          hits++;
          unused.splice(best, 1);
        }
        items.push({ ok, message: ok ? `Found ${speakPoint(p)}.` : `Missed ${speakPoint(p)}.` });
      }
      for (const extra of unused) items.push({ ok: false, message: `Extra mark at ${speakPoint(extra)}.` });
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

export class HomeworkSession extends Emitter<HomeworkEvents> {
  readonly explorer: Explorer;
  private readonly started: number;
  private readonly log: HomeworkAction[] = [];
  private readonly markList: Vec2[] = [];
  private readonly edgeList: [string, string][] = [];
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
  }

  private record(action: ActionInput): void {
    this.log.push({ ...action, t: this.now() - this.started } as HomeworkAction);
  }

  private say(text: string): void {
    this.emit("message", { text });
  }

  command(command: Command): void {
    this.explorer.command(command);
    this.record({ type: "command", command });
  }

  /** Mark the cursor position (key M). */
  mark(): void {
    const at = this.explorer.position;
    const p: Vec2 = [roundTo(at[0], 6), roundTo(at[1], 6)];
    this.markList.push(p);
    this.record({ type: "mark", at: p });
    this.emit("marks", { marks: [...this.markList] });
    this.say(`Marked ${speakPoint(p)}. ${this.markList.length} mark${this.markList.length === 1 ? "" : "s"}.`);
  }

  /** Remove the last mark or connection (key U). */
  undo(): void {
    const last = [...this.log].reverse().find((a) => a.type === "mark" || a.type === "connect");
    if (!last) {
      this.say("Nothing to undo.");
      return;
    }
    if (last.type === "mark") this.markList.pop();
    else this.edgeList.pop();
    // Drop the undone action from the effective state but keep the undo in the replay.
    this.record({ type: "undo" });
    this.emit("marks", { marks: [...this.markList] });
    this.emit("edges", { edges: [...this.edgeList], selected: this.selected });
    this.say(last.type === "mark" ? "Removed the last mark." : "Removed the last connection.");
  }

  private nearestNode(): { id: string; label: string } | null {
    const at = this.explorer.position;
    let best: { id: string; label: string; d: number } | null = null;
    for (const el of this.doc.elements) {
      if (el.type !== "node") continue;
      const d = Math.hypot(el.at[0] - at[0], el.at[1] - at[1]);
      if (!best || d < best.d) best = { id: el.id, label: el.label ?? el.id, d };
    }
    return best && best.d <= diagonal(this.doc.space) * 0.08 ? best : null;
  }

  /** Select the nearest node; the second selection connects the two (key C). */
  connect(): void {
    const node = this.nearestNode();
    if (!node) {
      this.say("No junction here. Move closer to one.");
      return;
    }
    if (!this.selected) {
      this.selected = node.id;
      this.record({ type: "select", node: node.id });
      this.emit("edges", { edges: [...this.edgeList], selected: this.selected });
      this.say(`Selected ${node.label}. Move to another junction and press C again.`);
      return;
    }
    if (this.selected === node.id) {
      this.selected = null;
      this.emit("edges", { edges: [...this.edgeList], selected: null });
      this.say("Selection cleared.");
      return;
    }
    const from = this.selected;
    this.selected = null;
    if (this.edgeList.some(([a, b]) => pairKey(a, b) === pairKey(from, node.id))) {
      this.say("Those are already connected.");
      return;
    }
    this.edgeList.push([from, node.id]);
    this.record({ type: "connect", from, to: node.id });
    this.emit("edges", { edges: [...this.edgeList], selected: null });
    const fromLabel = this.doc.elements.find((e) => e.id === from)?.label ?? from;
    this.say(`Connected ${fromLabel} to ${node.label}.`);
  }

  answer(): HomeworkAnswer {
    return { cursor: this.explorer.position, marks: [...this.markList], params: { ...this.explorer.params }, edges: [...this.edgeList] };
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
  const steps: ReplayStep[] = [];
  let lastText = "";
  session.on("message", ({ text }) => (lastText = text));
  for (const a of actions) {
    lastText = "";
    switch (a.type) {
      case "command":
        session.explorer.command(a.command);
        lastText = describeCommand(a.command);
        break;
      case "mark":
        session.explorer.command({ type: "moveTo", x: a.at[0], y: a.at[1] });
        session.mark();
        break;
      case "undo":
        session.undo();
        break;
      case "select":
      case "connect": {
        const id = a.type === "select" ? a.node : a.to;
        const node = doc.elements.find((e) => e.id === id);
        if (node?.type === "node") session.explorer.command({ type: "moveTo", x: node.at[0], y: node.at[1] });
        session.connect();
        break;
      }
      case "submit":
        lastText = "Submitted.";
        break;
    }
    const ans = session.answer();
    steps.push({ t: a.t, text: lastText, cursor: ans.cursor, marks: ans.marks, edges: ans.edges });
  }
  session.dispose();
  return steps;
}

function describeCommand(c: Command): string {
  switch (c.type) {
    case "move":
      return c.dx ? (c.dx > 0 ? "Moved right" : "Moved left") : c.dy ? (c.dy > 0 ? "Moved up" : "Moved down") : "Moved";
    case "moveTo":
      return "Jumped to a point";
    case "setParam":
      return `Set ${c.id} to ${c.value}`;
    case "nextLandmark":
    case "prevLandmark":
      return "Jumped to a landmark";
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
    id: `${doc.id}-drawback`,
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
