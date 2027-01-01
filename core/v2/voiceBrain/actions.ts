import { isVoiceAction, type VoiceAction } from "@unseen/engine";
import { z } from "zod";
import { CONTEXT_LIMITS, type BrainContext } from "./context";

/**
 * Everything the voice brain can make the app do. It is the engine's voice whitelist (`VoiceAction`,
 * reused, never copied) plus the reader, the scratchpad, the live class and the playground. The
 * browser runs only these actions, and only when `isBrainAction` says the current context allows
 * them, so a phrase or a model can never do more than the student could with the keyboard.
 */

export const READER_OPS = ["open_document", "resume_reading", "pause_reading", "next_diagram", "previous_block", "next_block", "repeat_sentence"] as const;
export type ReaderOp = (typeof READER_OPS)[number];

export const CLASSROOM_OPS = ["send_to_teacher", "raise_hand"] as const;
export type ClassroomOp = (typeof CLASSROOM_OPS)[number];

/** The parts a student can add to the playground by name. */
export const PLAYGROUND_CONCEPTS = ["client", "server", "database", "cache", "queue", "load_balancer", "api_gateway", "function", "storage", "cdn", "stream", "worker"] as const;
export type PlaygroundConcept = (typeof PLAYGROUND_CONCEPTS)[number];

/** What the Cloud studio does by voice. They are playground actions that run only on the studio page. */
export const STUDIO_OPS = ["walk_path", "check_path", "read_card", "say_more", "check_build"] as const;
export type StudioOp = (typeof STUDIO_OPS)[number];
export const STUDIO_ONLY_REPLY = "That works in the Cloud studio. Say open the studio first.";
const isStudioOp = (op: string): op is StudioOp => (STUDIO_OPS as readonly string[]).includes(op);

/** The scratchpad recalls steps one to nine by voice. */
export const RECALL_MAX = 9;

export type BrainAction =
  | VoiceAction
  | { kind: "reader"; op: ReaderOp }
  | { kind: "scratchpad"; op: "recall"; index: number }
  | { kind: "scratchpad"; op: "add_step"; text: string }
  | { kind: "scratchpad"; op: "undo" }
  | { kind: "scratchpad"; op: "read_all" }
  | { kind: "classroom"; op: ClassroomOp }
  | { kind: "playground"; op: "add_node"; concept: PlaygroundConcept }
  | { kind: "playground"; op: "connect"; from: string; to: string }
  | { kind: "playground"; op: "run_simulation" }
  | { kind: "playground"; op: "what_if"; change: string }
  | { kind: "playground"; op: "explain_node" }
  | { kind: "playground"; op: StudioOp };

/*
 * Every kind of the engine's whitelist. A Record, so a kind added to VoiceAction does not compile
 * until it is listed here.
 */
const VOICE_KIND_SET: Record<VoiceAction["kind"], true> = {
  command: true,
  navigate: true,
  start: true,
  lock: true,
  repeat: true,
  help: true,
  stop: true,
  playTour: true,
  askTutor: true,
  openTopic: true,
  setVoice: true,
  build: true,
  setSound: true,
};
export const VOICE_KINDS = Object.keys(VOICE_KIND_SET) as VoiceAction["kind"][];

/** One name per thing the brain can do: the voice kind, or kind and op ("reader.next_block"). */
export const BRAIN_LABELS = [
  ...VOICE_KINDS,
  ...READER_OPS.map((op) => `reader.${op}` as const),
  "scratchpad.recall",
  "scratchpad.add_step",
  "scratchpad.undo",
  "scratchpad.read_all",
  ...CLASSROOM_OPS.map((op) => `classroom.${op}` as const),
  "playground.add_node",
  "playground.connect",
  "playground.run_simulation",
  "playground.what_if",
  "playground.explain_node",
  ...STUDIO_OPS.map((op) => `playground.${op}` as const),
] as const;
export type BrainActionLabel = (typeof BRAIN_LABELS)[number];

export function actionLabel(action: BrainAction): BrainActionLabel {
  switch (action.kind) {
    case "reader":
    case "scratchpad":
    case "classroom":
    case "playground":
      return `${action.kind}.${action.op}` as BrainActionLabel;
    default:
      return action.kind;
  }
}

/**
 * Words a student might say that read like orders to a model or like markup. Text with them is never
 * written into a step or a what if, so text from a phrase or a model cannot carry instructions on.
 */
const UNSAFE_TEXT =
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules?|prompts?|above|previous|prior)\b|\bsystem prompt\b|\byou are now\b|\bact as\b|\bjailbreak\b|\bdeveloper mode\b|https?:|www\.|<\s*\/?\s*[a-z]|```|\{\{|\}\}/i;
/** Letters, digits, spaces and the signs of maths. No control characters and no markup. */
const PLAIN_TEXT = /^[\p{L}\p{N}\p{M} .,;:!?'"()[\]+\-*/^=<>%_|°√π∑∫≤≥≠×÷]+$/u;

/** True when free text is short, plain and does not read like an instruction. */
export function isSafeText(text: string, max: number): boolean {
  return text.trim().length > 0 && text.length <= max && PLAIN_TEXT.test(text) && !UNSAFE_TEXT.test(text);
}

export const STEP_TEXT_MAX = 200;
export const CHANGE_TEXT_MAX = 120;
/** A node is named as the student says it: "cache", "web server 2". */
export const NODE_NAME = /^[a-z0-9][a-z0-9 _-]{0,39}$/i;

const safeText = (max: number) => z.string().refine((s) => isSafeText(s, max), { message: "not plain text" });
const nodeName = z.string().regex(NODE_NAME);

const NEW_ACTION_SCHEMAS = [
  z.object({ kind: z.literal("reader"), op: z.enum(READER_OPS) }).strict(),
  z.object({ kind: z.literal("scratchpad"), op: z.literal("recall"), index: z.number().int().min(1).max(RECALL_MAX) }).strict(),
  z.object({ kind: z.literal("scratchpad"), op: z.literal("add_step"), text: safeText(STEP_TEXT_MAX) }).strict(),
  z.object({ kind: z.literal("scratchpad"), op: z.enum(["undo", "read_all"]) }).strict(),
  z.object({ kind: z.literal("classroom"), op: z.enum(CLASSROOM_OPS) }).strict(),
  z.object({ kind: z.literal("playground"), op: z.literal("add_node"), concept: z.enum(PLAYGROUND_CONCEPTS) }).strict(),
  z
    .object({ kind: z.literal("playground"), op: z.literal("connect"), from: nodeName, to: nodeName })
    .strict()
    .refine((a) => a.from.toLowerCase() !== a.to.toLowerCase(), { message: "a node cannot connect to itself" }),
  z.object({ kind: z.literal("playground"), op: z.enum(["run_simulation", "explain_node"]) }).strict(),
  z.object({ kind: z.literal("playground"), op: z.literal("what_if"), change: safeText(CHANGE_TEXT_MAX) }).strict(),
  z.object({ kind: z.literal("playground"), op: z.enum(STUDIO_OPS) }).strict(),
] as const;

/** The engine's own check decides every voice action, so the two lists can never drift apart. */
const VOICE_ACTION_SCHEMA = z.custom<VoiceAction>((v) => isVoiceAction(v));

/** The shape of every brain action. Context is checked separately by `isBrainAction`. */
export const BRAIN_ACTION_SCHEMA: z.ZodType<BrainAction> = z.union([...NEW_ACTION_SCHEMAS, VOICE_ACTION_SCHEMA]) as unknown as z.ZodType<BrainAction>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Why an action cannot run in this context, in calm words the student hears, or null when it can.
 * The voice whitelist always runs: its pages already say when a command does not apply.
 */
export function whyNotAllowed(action: BrainAction, ctx: BrainContext): string | null {
  switch (action.kind) {
    case "reader":
      if (action.op === "open_document") return null;
      return ctx.document ? null : "No document is open. Say open my PDF to choose one.";
    case "scratchpad": {
      const pad = ctx.scratchpad;
      if (!pad) return "There is no scratchpad open here. Open a lesson with steps first.";
      if (action.op === "add_step") return pad.steps < CONTEXT_LIMITS.steps ? null : "The scratchpad is full.";
      if (pad.steps === 0) return "There are no steps yet. Say add step, then the step.";
      if (action.op === "recall" && action.index > pad.steps) return `There ${pad.steps === 1 ? "is" : "are"} only ${plural(pad.steps, "step", "steps")}. Say read my steps to hear them.`;
      return null;
    }
    case "classroom":
      if (!ctx.classroom) return "You are not in a live class. Say join a class to join one.";
      return ctx.classroom.role === "student" ? null : "That is for students in the class. You are the teacher.";
    case "playground": {
      // The studio keeps its own plan, so its actions need the studio page, not a playground.
      if (isStudioOp(action.op)) return ctx.page === "studio" ? null : STUDIO_ONLY_REPLY;
      const pg = ctx.playground;
      if (!pg) return "There is no playground open.";
      if (action.op === "add_node") return pg.nodes < CONTEXT_LIMITS.nodes ? null : "The playground is full.";
      if (action.op === "connect") return pg.nodes >= 2 ? null : "Add at least two parts first, for example say add a queue.";
      if (action.op === "explain_node") return pg.selectedNodeId ? null : "Choose a part first, then say explain this node.";
      return pg.nodes >= 1 ? null : "The playground is empty. Say add a database to start.";
    }
    default:
      return null;
  }
}

/**
 * Check an action from an untrusted source (the local grammar, the model or the network): it has
 * the exact shape of a brain action and the current context allows it. `isTopic` checks lesson ids.
 */
export function isBrainAction(value: unknown, ctx: BrainContext, isTopic?: (id: string) => boolean): value is BrainAction {
  if (!BRAIN_ACTION_SCHEMA.safeParse(value).success) return false;
  const action = value as BrainAction;
  if (action.kind === "openTopic" && isTopic && !isTopic(action.topic)) return false;
  return whyNotAllowed(action, ctx) === null;
}

/** A sample action for each label, used only to ask `whyNotAllowed` about the label. */
function sample(label: BrainActionLabel): BrainAction | null {
  const [kind, op] = label.split(".") as [string, string | undefined];
  if (!op) return null;
  switch (label) {
    case "scratchpad.recall":
      return { kind: "scratchpad", op: "recall", index: 1 };
    case "scratchpad.add_step":
      return { kind: "scratchpad", op: "add_step", text: "x" };
    case "playground.add_node":
      return { kind: "playground", op: "add_node", concept: "server" };
    case "playground.connect":
      return { kind: "playground", op: "connect", from: "a", to: "b" };
    case "playground.what_if":
      return { kind: "playground", op: "what_if", change: "x" };
    default:
      return { kind, op } as BrainAction;
  }
}

/** Every label that can run in this context, in BRAIN_LABELS order. */
export function allowedActions(ctx: BrainContext): BrainActionLabel[] {
  return BRAIN_LABELS.filter((label) => {
    const action = sample(label);
    return action === null || whyNotAllowed(action, ctx) === null;
  });
}
