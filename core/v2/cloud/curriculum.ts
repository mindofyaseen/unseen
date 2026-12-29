import { z } from "zod";
import { CONCEPT_LABEL, catalog as defaultCatalog, type Catalog, type Concept } from "./catalog";
import { canLink, resolveNode, validateGraph, type CloudGraph, type CloudNode } from "./graph";
import { STORIES } from "./stories";

/**
 * AWS Playground by Ear, Level 1: "First Live Build". Three guided builds, one small step at a
 * time. Each step says one thing, waits for one action and checks the plan with the same rules
 * the playground uses everywhere (validateGraph and canLink). Feedback is calm and specific.
 */

/** A plain role in the plan: a kind of part, or the visitor who starts every request. */
export type Role = Concept | "visitor";

export type StepExpect = { addNode: Role } | { connect: [Role, Role] };

export interface StepCheck {
  pass: boolean;
  feedback: string;
}

export interface BuildStep {
  say: string;
  expect: StepExpect;
  hint: string;
  /** The part a helper adds when the student asks the playground to do this step. */
  example?: CloudNode;
  check(graph: CloudGraph): StepCheck;
}

export interface Build {
  id: string;
  title: string;
  goal: string;
  steps: BuildStep[];
}

const roleName = (r: Role) => (r === "visitor" ? "a visitor" : CONCEPT_LABEL[r]);

/** The role a node plays: its concept, or visitor for any actor. */
export function roleOf(node: CloudNode, cat: Catalog = defaultCatalog): Role | undefined {
  const r = resolveNode(node, cat);
  if (!r) return undefined;
  return r.kind === "actor" ? "visitor" : r.service.concept;
}

const withRole = (graph: CloudGraph, role: Role, cat: Catalog) => graph.nodes.filter((n) => roleOf(n, cat) === role);

const refOf = (n: CloudNode) => n.service ?? n.actor!;

/** Checks one expectation against a plan. The whole plan must also be valid. */
export function checkExpect(expect: StepExpect, graph: CloudGraph, cat: Catalog = defaultCatalog): StepCheck {
  const valid = validateGraph(graph, cat);
  if (!valid.ok) return { pass: false, feedback: `Something in the plan needs care first. ${valid.issues[0]?.message ?? ""}`.trim() };
  if ("addNode" in expect) {
    const found = withRole(graph, expect.addNode, cat).length > 0;
    return found
      ? { pass: true, feedback: `Good. ${capital(roleName(expect.addNode))} is in the plan.` }
      : { pass: false, feedback: `The plan does not have ${roleName(expect.addNode)} yet.` };
  }
  const [a, b] = expect.connect;
  const froms = withRole(graph, a, cat);
  const tos = withRole(graph, b, cat);
  if (!froms.length) return { pass: false, feedback: `First add ${roleName(a)}.` };
  if (!tos.length) return { pass: false, feedback: `First add ${roleName(b)}.` };
  const linked = graph.edges.some((e) => froms.some((f) => f.id === e.from) && tos.some((t) => t.id === e.to));
  if (linked) return { pass: true, feedback: `Good. ${capital(roleName(a))} now sends work to ${roleName(b)}.` };
  const link = canLink(refOf(froms[0]!), refOf(tos[0]!), cat);
  return { pass: false, feedback: link.ok ? `Now link ${roleName(a)} to ${roleName(b)}.` : link.reason };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function step(say: string, expect: StepExpect, hint: string, example?: CloudNode): BuildStep {
  return { say, expect, hint, example, check: (g) => checkExpect(expect, g) };
}

const add = (role: Role, say: string, hint: string, example: CloudNode) => step(say, { addNode: role }, hint, example);
const link = (a: Role, b: Role, say: string, hint: string) => step(say, { connect: [a, b] }, hint);

const visitor: CloudNode = { id: "visitor", actor: "user" };

export const BUILDS: readonly Build[] = [
  {
    id: "static-website",
    title: "A static website",
    goal: "Put a small website on the internet that opens fast everywhere.",
    steps: [
      add("visitor", "Every plan starts with a person. Add a visitor.", "Say: add a visitor.", visitor),
      add("storage", "Your web pages need a shelf to live on. Add file storage.", "File storage is the shelf. Say: add storage.", { id: "pages", service: "s3" }),
      add("cdn", "Add a content delivery network: a corner shop that keeps copies near every visitor.", "Say: add a content delivery network.", { id: "shop", service: "cloudfront" }),
      link("visitor", "cdn", "Link the visitor to the corner shop.", "The visitor asks the shop first. Link visitor to the content delivery network."),
      link("cdn", "storage", "Link the corner shop to the storage shelf, so a miss can fetch the page.", "Link the content delivery network to storage."),
    ],
  },
  {
    id: "photo-upload",
    title: "A photo upload app",
    goal: "Let a student send a photo that is kept safely.",
    steps: [
      add("visitor", "Add a visitor who will send the photo.", "Say: add a visitor.", visitor),
      add("api-door", "Add an API door. It checks every request at the front.", "Say: add an API door.", { id: "door", service: "api-gateway" }),
      add("compute-worker", "Add a worker that wakes up for each photo.", "Say: add a worker.", { id: "worker", service: "lambda" }),
      add("storage", "Add file storage to keep the photos.", "Say: add storage.", { id: "photos", service: "s3" }),
      link("visitor", "api-door", "Link the visitor to the API door.", "Visitors always come in through the door."),
      link("api-door", "compute-worker", "Link the door to the worker.", "The door hands each photo to the worker."),
      link("compute-worker", "storage", "Link the worker to storage, so it can put the photo away.", "The worker saves the photo on the shelf."),
    ],
  },
  {
    id: "simple-api",
    title: "A simple API with a database",
    goal: "Answer questions from a list kept in a database.",
    steps: [
      add("visitor", "Add a visitor who asks a question.", "Say: add a visitor.", visitor),
      add("api-door", "Add an API door at the front.", "Say: add an API door.", { id: "door", service: "api-gateway" }),
      add("compute-worker", "Add a worker that looks up the answer.", "Say: add a worker.", { id: "worker", service: "lambda" }),
      add("database", "Add a database: a tidy notebook of rows.", "Say: add a database.", { id: "notebook", service: "dynamodb" }),
      add("monitoring", "Add monitoring, so someone hears when it breaks.", "Say: add monitoring.", { id: "watch", service: "cloudwatch" }),
      link("visitor", "api-door", "Link the visitor to the API door.", "Visitors come in through the door."),
      link("api-door", "compute-worker", "Link the door to the worker.", "The door passes the question to the worker."),
      link("compute-worker", "database", "Link the worker to the database.", "The worker reads the answer from the notebook."),
      link("compute-worker", "monitoring", "Link the worker to monitoring.", "The worker reports how it is doing."),
    ],
  },
];

export interface StepResult extends StepCheck {
  /** The step to work on next: the same one when it did not pass. */
  nextStep: number;
  done: boolean;
  /** What to say next: the next instruction, or the hint when the step did not pass. */
  say: string;
}

/** Checks the plan against one step and says what comes next. */
export function applyStep(build: Build, stepIndex: number, graph: CloudGraph): StepResult {
  const st = build.steps[stepIndex];
  if (!st) return { pass: true, feedback: `${build.title} is already complete.`, nextStep: build.steps.length, done: true, say: "" };
  const r = st.check(graph);
  if (!r.pass) return { ...r, nextStep: stepIndex, done: false, say: st.hint };
  const next = stepIndex + 1;
  const done = next >= build.steps.length;
  return { ...r, nextStep: next, done, say: done ? `Well done. ${build.title} is complete.` : build.steps[next]!.say };
}

/** Does one step for the student, for a demo or a stuck moment. Returns a new plan. */
export function solveStep(build: Build, stepIndex: number, graph: CloudGraph, cat: Catalog = defaultCatalog): CloudGraph {
  const st = build.steps[stepIndex];
  if (!st) return graph;
  if ("addNode" in st.expect) {
    if (withRole(graph, st.expect.addNode, cat).length || !st.example) return graph;
    return { ...graph, nodes: [...graph.nodes, st.example] };
  }
  const [a, b] = st.expect.connect;
  const from = withRole(graph, a, cat)[0];
  const to = withRole(graph, b, cat)[0];
  if (!from || !to || graph.edges.some((e) => e.from === from.id && e.to === to.id)) return graph;
  return { ...graph, edges: [...graph.edges, { from: from.id, to: to.id }] };
}

export const emptyGraph = (): CloudGraph => ({ nodes: [], edges: [] });

// Levels and progress. Progress is plain data, so it can be saved as JSON and loaded later.

export const LEVELS = [
  { level: 0, title: "What is the Cloud?", unlock: "Open from the start." },
  { level: 1, title: "First Live Build", unlock: "Hear every story in level 0." },
  { level: 2, title: "Real Pressure", unlock: "Finish every build in level 1." },
  { level: 3, title: "Under the Hood", unlock: "Calm at least three crises in level 2." },
] as const;
export type Level = (typeof LEVELS)[number]["level"];

/** How many crises a student must calm before level 3 opens. */
export const CRISES_TO_UNLOCK = 3;

const Ids = z.array(z.string().min(1).max(60)).max(50);
export const ProgressSchema = z.strictObject({
  storiesHeard: Ids,
  buildsDone: Ids,
  /** The step each unfinished build is on. */
  buildSteps: z.record(z.string(), z.number().int().min(0)),
  crisesSolved: Ids,
  examCorrect: Ids,
});
export type Progress = z.infer<typeof ProgressSchema>;

export const newProgress = (): Progress => ({ storiesHeard: [], buildsDone: [], buildSteps: {}, crisesSolved: [], examCorrect: [] });

/** Reads saved progress. Anything broken starts fresh rather than throwing. */
export function loadProgress(json: string): Progress {
  try {
    const p = ProgressSchema.safeParse(JSON.parse(json));
    return p.success ? p.data : newProgress();
  } catch {
    return newProgress();
  }
}

export const saveProgress = (p: Progress): string => JSON.stringify(p);

const addId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export const markStory = (p: Progress, id: string): Progress => ({ ...p, storiesHeard: addId(p.storiesHeard, id) });
export const markCrisis = (p: Progress, id: string): Progress => ({ ...p, crisesSolved: addId(p.crisesSolved, id) });
export const markExam = (p: Progress, id: string): Progress => ({ ...p, examCorrect: addId(p.examCorrect, id) });

/** Stores the result of applyStep for one build. */
export function recordStep(p: Progress, buildId: string, result: StepResult): Progress {
  const buildSteps = { ...p.buildSteps };
  if (result.done) {
    delete buildSteps[buildId];
    return { ...p, buildSteps, buildsDone: addId(p.buildsDone, buildId) };
  }
  buildSteps[buildId] = result.nextStep;
  return { ...p, buildSteps };
}

/** True when a level is open. storyIds defaults to every Level 0 story. */
export function isUnlocked(p: Progress, level: Level, storyIds: readonly string[] = STORIES.map((x) => x.id)): boolean {
  if (level === 0) return true;
  const storiesOk = storyIds.every((id) => p.storiesHeard.includes(id));
  if (level === 1) return storiesOk;
  const buildsOk = storiesOk && BUILDS.every((b) => p.buildsDone.includes(b.id));
  if (level === 2) return buildsOk;
  return buildsOk && p.crisesSolved.length >= CRISES_TO_UNLOCK;
}

export const unlockedLevels = (p: Progress, storyIds: readonly string[] = STORIES.map((x) => x.id)): Level[] => LEVELS.map((l) => l.level).filter((l) => isUnlocked(p, l, storyIds));
