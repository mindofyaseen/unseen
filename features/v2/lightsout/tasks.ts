import { applyStep, BUILDS, type CloudGraph, type CloudNode, type Role, type StepResult } from "@/core/v2/cloud";

/** Pure helpers for the three Lights Out tasks. */

// Task 1: the lowest point of y = x^2 - 4x + 3 is (2, -1).
export const VERTEX: readonly [number, number] = [2, -1];

/** Reads "2, -1", "(2, -1)", "2 minus 1" or "x 2 y -1" into a point, or null. */
export function parsePoint(text: string): [number, number] | null {
  const plain = text
    .toLowerCase()
    .replace(/negative|minus/g, "-")
    .replace(/\s*-\s*(?=\d|\.)/g, " -")
    .replace(/[()x=y]/g, " ");
  const nums = plain.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length !== 2) return null;
  return [Number(nums[0]), Number(nums[1])];
}

/** True when the answer is within a quarter step of the vertex. */
export function isVertex(text: string): boolean {
  const p = parsePoint(text);
  return !!p && Math.abs(p[0] - VERTEX[0]) <= 0.25 && Math.abs(p[1] - VERTEX[1]) <= 0.25;
}

// Task 2: Level 1 "A static website", with only spoken steps.
export const BUILD = BUILDS.find((b) => b.id === "static-website")!;

export interface Part {
  role: Role;
  name: string;
  node: CloudNode;
}

/** Parts on offer. Only three belong in this build; the rest are there so a choice is real. */
export const PARTS: readonly Part[] = [
  { role: "visitor", name: "Visitor", node: { id: "visitor", actor: "user" } },
  { role: "storage", name: "File storage", node: { id: "pages", service: "s3" } },
  { role: "cdn", name: "Content delivery network", node: { id: "shop", service: "cloudfront" } },
  { role: "database", name: "Database", node: { id: "notebook", service: "dynamodb" } },
  { role: "compute-worker", name: "Compute worker", node: { id: "worker", service: "lambda" } },
];

export const partByRole = (role: string) => PARTS.find((p) => p.role === role);

export type CloudMove = { add: Role } | { link: [Role, Role] };

export interface CloudOutcome {
  graph: CloudGraph;
  step: number;
  result: StepResult;
}

/**
 * Tries one move against the current step. A move that does not pass is not kept, so the plan
 * never fills with wrong parts; the step's hint is said instead.
 */
export function tryMove(graph: CloudGraph, step: number, move: CloudMove): CloudOutcome {
  let next = graph;
  if ("add" in move) {
    const part = partByRole(move.add);
    if (part && !graph.nodes.some((n) => n.id === part.node.id)) next = { ...graph, nodes: [...graph.nodes, part.node] };
  } else {
    const a = partByRole(move.link[0]);
    const b = partByRole(move.link[1]);
    const has = (p?: Part) => !!p && graph.nodes.some((n) => n.id === p.node.id);
    if (a && b && a !== b && has(a) && has(b) && !graph.edges.some((e) => e.from === a.node.id && e.to === b.node.id)) {
      next = { ...graph, edges: [...graph.edges, { from: a.node.id, to: b.node.id }] };
    }
  }
  const result = applyStep(BUILD, step, next);
  return result.pass ? { graph: next, step: result.nextStep, result } : { graph, step, result };
}

// Task 3: a short passage, read one sentence at a time, then a question.
export const PASSAGE: readonly string[] = [
  "Plants make their own food.",
  "They use light from the sun, water from the soil and a gas from the air called carbon dioxide.",
  "This process is called photosynthesis.",
  "It happens mostly in the green leaves of the plant.",
  "As it happens, the plant gives off oxygen, which people and animals breathe.",
];

export const QUESTION = "Where in a plant does photosynthesis mostly happen?";
export const CHOICES: readonly { key: string; text: string }[] = [
  { key: "A", text: "In the roots" },
  { key: "B", text: "In the green leaves" },
  { key: "C", text: "In the flowers" },
  { key: "D", text: "In the seeds" },
];
export const CORRECT = "B";

/** Everything read aloud, in order: the passage, the question, then each choice. */
export const READING: readonly string[] = [
  ...PASSAGE,
  `Question. ${QUESTION}`,
  ...CHOICES.map((c) => `Choice ${c.key}. ${c.text}.`),
];
