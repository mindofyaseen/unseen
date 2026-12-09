import { circuitLandmarks, deriveFunctionLandmarks, niceStep, polygonLandmarks, solveCircuit, validateTask } from "@unseen/engine";
import { assertTactileDoc, TACTILE_SCHEMA_ID, type Landmark, type TactileDoc, type TactileDocInput, type Task, type Vec2 } from "@unseen/tactile-schema";
import type { LevelId, Practice, SubjectId, Topic } from "./types";

/**
 * Builders for curriculum diagrams. Landmarks come from the engine (roots, extrema, intersections,
 * circuit solutions, polygon measures) or from closed form math written next to the topic, and
 * practice targets are read from those landmarks, so a task can never point at a wrong answer.
 */

const verified = { source: { kind: "template" as const }, confidence: "high" as const, verification: { status: "teacher_verified" as const } };

type AxisSpec = { min: number; max: number; label?: string; unit?: string };

export interface CurveSpec {
  id: string;
  expr: string;
  label: string;
  domain?: [number, number];
  sound?: string;
}

export interface GraphSpec {
  id: string;
  title: string;
  /** Tactile subject tag, for example "math.functions". */
  subject: string;
  x: AxisSpec;
  y: AxisSpec;
  curves: CurveSpec[];
  params?: TactileDocInput["params"];
  /** Extra elements (points, segments, labels, regions) drawn with the curves. */
  extra?: TactileDocInput["elements"];
  /** Landmarks from closed form math, added to (or, with derive false, instead of) the engine's. */
  landmarks?: Landmark[];
  /** Run the engine's root, extremum and intersection search. Default true. */
  derive?: boolean;
  summary: string;
  grid?: number;
}

const SOUNDS = ["sine", "triangle", "square", "sawtooth"];

export function graph(spec: GraphSpec): TactileDoc {
  const input: TactileDocInput = {
    schema: TACTILE_SCHEMA_ID,
    id: spec.id,
    meta: { title: spec.title, subject: spec.subject, locale: "en", ...verified },
    space: {
      dimensions: 2,
      x: { min: spec.x.min, max: spec.x.max, label: spec.x.label ?? "x", ...(spec.x.unit ? { unit: spec.x.unit } : {}) },
      y: { min: spec.y.min, max: spec.y.max, label: spec.y.label ?? "y", ...(spec.y.unit ? { unit: spec.y.unit } : {}) },
      grid: { major: spec.grid ?? niceStep(spec.x.max - spec.x.min) },
    },
    params: spec.params ?? [],
    elements: [
      ...spec.curves.map((c, i) => ({ id: c.id, type: "function" as const, expr: c.expr, label: c.label, sound: c.sound ?? SOUNDS[i % SOUNDS.length], ...(c.domain ? { domain: c.domain } : {}) })),
      ...(spec.extra ?? []),
    ],
    narration: { summary: spec.summary, tour: [] },
  };
  const base = assertTactileDoc(input);
  const derived = spec.derive === false ? [] : deriveFunctionLandmarks(base);
  const own = spec.landmarks ?? [];
  const ownIds = new Set(own.map((l) => l.id));
  return assertTactileDoc({ ...input, landmarks: [...derived.filter((l) => !ownIds.has(l.id)), ...own] });
}

export interface CircuitSpec {
  id: string;
  title: string;
  x: [number, number];
  y: [number, number];
  elements: TactileDocInput["elements"];
  summary: string;
}

export function circuit(spec: CircuitSpec): TactileDoc {
  const input: TactileDocInput = {
    schema: TACTILE_SCHEMA_ID,
    id: spec.id,
    meta: { title: spec.title, subject: "physics.circuits", locale: "en", ...verified },
    space: { dimensions: 2, x: { min: spec.x[0], max: spec.x[1], label: "x" }, y: { min: spec.y[0], max: spec.y[1], label: "y" } },
    elements: spec.elements,
    narration: { summary: spec.summary, tour: [] },
  };
  const doc = assertTactileDoc(input);
  const solution = solveCircuit(doc);
  if (!solution.ok) throw new Error(`${spec.id}: ${solution.reason}`);
  return assertTactileDoc({ ...input, landmarks: circuitLandmarks(doc, solution) });
}

export interface ShapeSpec {
  id: string;
  title: string;
  points: Vec2[];
  label: string;
  names?: string[];
  x: [number, number];
  y: [number, number];
  /** Built from the computed measures, so the spoken numbers always match the shape. */
  summary: (m: ReturnType<typeof polygonLandmarks>["measures"]) => string;
  extra?: TactileDocInput["elements"];
  landmarks?: Landmark[];
}

export function shape(spec: ShapeSpec): TactileDoc {
  const { landmarks, measures } = polygonLandmarks("shape", spec.points, spec.names);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: spec.id,
    meta: { title: spec.title, subject: "math.geometry", locale: "en", ...verified },
    space: { dimensions: 2, x: { min: spec.x[0], max: spec.x[1], label: "x" }, y: { min: spec.y[0], max: spec.y[1], label: "y" }, grid: { major: 1 } },
    elements: [{ id: "shape", type: "polygon", points: spec.points, label: spec.label }, ...(spec.extra ?? [])],
    landmarks: [...landmarks, ...(spec.landmarks ?? [])],
    narration: { summary: spec.summary(measures), tour: [] },
  });
}

export interface NetworkSpec {
  id: string;
  title: string;
  subject: string;
  nodes: { id: string; at: Vec2; label: string; say: string }[];
  edges: { from: string; to: string; value?: string; directed?: boolean }[];
  summary: string;
}

/** A graph of nodes and edges (networks, routes, state machines). Each node is a landmark. */
export function network(spec: NetworkSpec): TactileDoc {
  const xs = spec.nodes.map((n) => n.at[0]);
  const ys = spec.nodes.map((n) => n.at[1]);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: spec.id,
    meta: { title: spec.title, subject: spec.subject, locale: "en", ...verified },
    space: { dimensions: 2, x: { min: Math.min(...xs) - 1, max: Math.max(...xs) + 1, label: "x" }, y: { min: Math.min(...ys) - 1, max: Math.max(...ys) + 1, label: "y" } },
    elements: [
      ...spec.nodes.map((n) => ({ id: n.id, type: "node" as const, at: n.at, label: n.label })),
      ...spec.edges.map((e) => ({
        id: `e-${e.from}-${e.to}`,
        type: "edge" as const,
        from: e.from,
        to: e.to,
        directed: e.directed ?? false,
        ...(e.value ? { value: e.value, label: `${e.from} to ${e.to}, ${e.value}` } : {}),
      })),
    ],
    landmarks: spec.nodes.map((n) => ({ id: `${n.id}-lm`, kind: "node" as const, at: n.at, on: [n.id], say: n.say })),
    narration: { summary: spec.summary, tour: [] },
  });
}

/** Practice written against landmark ids; the builder turns ids into exact targets. */
export type PracticeSpec =
  | { kind: "find"; prompt: string; landmark: string }
  | { kind: "mark"; prompt: string; landmarks: string[] }
  | { kind: "set"; prompt: string; values: Record<string, number> }
  | { kind: "connect"; prompt: string; edges: [string, string][] };

export interface TopicSpec {
  id: string;
  level: LevelId;
  subject: SubjectId;
  title: string;
  aliases?: string[];
  objectives: string[];
  study: string[];
  doc: TactileDoc;
  practice: PracticeSpec[];
}

function landmarkAt(doc: TactileDoc, id: string, topic: string): Vec2 {
  const l = doc.landmarks.find((m) => m.id === id);
  if (!l) throw new Error(`${topic}: no landmark "${id}" (have ${doc.landmarks.map((m) => m.id).join(", ")})`);
  return l.at;
}

export function topic(spec: TopicSpec): Topic {
  if (spec.practice.length < 2 || spec.practice.length > 3) throw new Error(`${spec.id}: give 2 or 3 practice tasks`);
  const practice: Practice[] = spec.practice.map((p, i) => {
    let task: Task;
    switch (p.kind) {
      case "find":
        task = { kind: "move_landmark", prompt: p.prompt, target: { at: landmarkAt(spec.doc, p.landmark, spec.id) } };
        break;
      case "mark":
        task = { kind: "mark_points", prompt: p.prompt, target: { points: p.landmarks.map((id) => landmarkAt(spec.doc, id, spec.id)) } };
        break;
      case "set":
        task = { kind: "set_params", prompt: p.prompt, target: { values: p.values } };
        break;
      case "connect":
        task = { kind: "connect", prompt: p.prompt, target: { edges: p.edges } };
        break;
    }
    const problem = validateTask(spec.doc, task);
    if (problem) throw new Error(`${spec.id} practice ${i + 1}: ${problem}`);
    return { id: `${spec.id}-p${i + 1}`, task };
  });
  return {
    id: spec.id,
    level: spec.level,
    subject: spec.subject,
    title: spec.title,
    aliases: spec.aliases ?? [],
    objectives: spec.objectives,
    study: spec.study,
    doc: { ...spec.doc, meta: { ...spec.doc.meta, title: spec.title } },
    practice,
  };
}

/** A landmark from closed form math. */
export const mark = (id: string, kind: Landmark["kind"], at: Vec2, say: string, on?: string[]): Landmark => ({ id, kind, at, say, ...(on ? { on } : {}) });
