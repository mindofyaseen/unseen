import { z } from "zod";

/**
 * The math scratchpad (Unseen 2.0). A blind student writes working steps by voice, by typing or
 * with a Braille keyboard, then hears any step again on one key. The state is plain data, so it is
 * saved in local storage and checked again on load. Every operation is pure: it returns a new state
 * and never changes the one it was given. Undo and redo keep whole snapshots of the steps, which
 * stay small (at most 200 steps of at most 500 characters).
 */

export const SCRATCHPAD_LIMITS = { steps: 200, text: 500, history: 100 } as const;

export const StepInput = z.enum(["voice", "text", "keyboard"]);
export type StepInput = z.infer<typeof StepInput>;

const StepSchema = z.object({
  id: z.string().min(1).max(40),
  text: z.string().trim().min(1).max(SCRATCHPAD_LIMITS.text),
  input: StepInput,
  /** The order the step was made in. Never reused, so ids stay unique after a remove. */
  createdSeq: z.number().int().min(1),
});
export type ScratchpadStep = z.infer<typeof StepSchema>;

const Steps = z.array(StepSchema).max(SCRATCHPAD_LIMITS.steps);

export const ScratchpadStateSchema = z.object({
  steps: Steps,
  /** The last sequence number given out. */
  seq: z.number().int().min(0),
  /** Earlier versions of `steps`, the latest last. */
  past: z.array(Steps).max(SCRATCHPAD_LIMITS.history),
  /** Versions undone, the next to redo last. */
  future: z.array(Steps).max(SCRATCHPAD_LIMITS.history),
});
export type ScratchpadState = z.infer<typeof ScratchpadStateSchema>;

/**
 * The keyboard contract, for the page that wires the keys (this module has no DOM). Alt with a
 * digit works with screen readers on Windows and macOS because NVDA, JAWS and VoiceOver leave it alone.
 */
export const SCRATCHPAD_KEYS = {
  recall: ["Alt+1", "Alt+2", "Alt+3", "Alt+4", "Alt+5", "Alt+6", "Alt+7", "Alt+8", "Alt+9"],
  readAll: "Alt+0",
  undo: "Ctrl+Z",
  redo: ["Ctrl+Y", "Ctrl+Shift+Z"],
  names: {
    recall: "Read step 1 to 9",
    readAll: "Read every step",
    undo: "Undo the last change",
    redo: "Redo the change undone",
  },
} as const;

/** The highest step one recall key reaches. */
export const RECALL_KEYS = 9;

export type OpResult = { ok: true; state: ScratchpadState } | { ok: false; state: ScratchpadState; reason: string };

export function emptyScratchpad(): ScratchpadState {
  return { steps: [], seq: 0, past: [], future: [] };
}

/** Load a saved state. Anything that does not pass the schema gives an empty scratchpad, never a crash. */
export function loadScratchpad(json: unknown): ScratchpadState {
  const r = ScratchpadStateSchema.safeParse(json);
  if (!r.success) return emptyScratchpad();
  const ids = new Set(r.data.steps.map((s) => s.id));
  if (ids.size !== r.data.steps.length || r.data.steps.some((s) => s.createdSeq > r.data.seq)) return emptyScratchpad();
  return r.data;
}

const cleanText = (text: string) => text.replace(/\s+/g, " ").trim();

/** Record a change: the old steps go on the undo stack, and the redo stack is cleared. */
function commit(state: ScratchpadState, steps: ScratchpadStep[], seq = state.seq): ScratchpadState {
  const past = [...state.past, state.steps].slice(-SCRATCHPAD_LIMITS.history);
  return { steps, seq, past, future: [] };
}

const fail = (state: ScratchpadState, reason: string): OpResult => ({ ok: false, state, reason });

function checkText(text: string): string | null {
  const t = cleanText(text);
  if (!t) return "The step is empty.";
  if (t.length > SCRATCHPAD_LIMITS.text) return `A step can have at most ${SCRATCHPAD_LIMITS.text} characters.`;
  return null;
}

/** Add a step at the end. */
export function addStep(state: ScratchpadState, text: string, input: StepInput = "text"): OpResult {
  const problem = checkText(text);
  if (problem) return fail(state, problem);
  if (state.steps.length >= SCRATCHPAD_LIMITS.steps) return fail(state, `The scratchpad holds at most ${SCRATCHPAD_LIMITS.steps} steps.`);
  const seq = state.seq + 1;
  const step: ScratchpadStep = { id: `s${seq}`, text: cleanText(text), input: StepInput.parse(input), createdSeq: seq };
  return { ok: true, state: commit(state, [...state.steps, step], seq) };
}

/** Position of a step, by its number (1 is the first) or its id. -1 when there is none. */
function find(state: ScratchpadState, which: number | string): number {
  if (typeof which === "string") return state.steps.findIndex((s) => s.id === which);
  return Number.isInteger(which) && which >= 1 && which <= state.steps.length ? which - 1 : -1;
}

const missing = (which: number | string) => (typeof which === "number" ? `There is no step ${which}.` : "That step is gone.");

/** Change the text of a step, by number or id. The input kind becomes the one used for the edit. */
export function editStep(state: ScratchpadState, which: number | string, text: string, input?: StepInput): OpResult {
  const i = find(state, which);
  if (i < 0) return fail(state, missing(which));
  const problem = checkText(text);
  if (problem) return fail(state, problem);
  const old = state.steps[i]!;
  const next = { ...old, text: cleanText(text), input: input ? StepInput.parse(input) : old.input };
  if (next.text === old.text && next.input === old.input) return { ok: true, state };
  return { ok: true, state: commit(state, state.steps.map((s, j) => (j === i ? next : s))) };
}

export function removeStep(state: ScratchpadState, which: number | string): OpResult {
  const i = find(state, which);
  if (i < 0) return fail(state, missing(which));
  return { ok: true, state: commit(state, state.steps.filter((_, j) => j !== i)) };
}

export function undo(state: ScratchpadState): OpResult {
  const prev = state.past.at(-1);
  if (!prev) return fail(state, "Nothing to undo.");
  return { ok: true, state: { steps: prev, seq: state.seq, past: state.past.slice(0, -1), future: [...state.future, state.steps].slice(-SCRATCHPAD_LIMITS.history) } };
}

export function redo(state: ScratchpadState): OpResult {
  const next = state.future.at(-1);
  if (!next) return fail(state, "Nothing to redo.");
  return { ok: true, state: { steps: next, seq: state.seq, past: [...state.past, state.steps].slice(-SCRATCHPAD_LIMITS.history), future: state.future.slice(0, -1) } };
}

/** The step a recall key reads: 1 to 9. Null when the key has no step yet. */
export function recall(state: ScratchpadState, index: number): ScratchpadStep | null {
  if (!Number.isInteger(index) || index < 1 || index > RECALL_KEYS) return null;
  return state.steps[index - 1] ?? null;
}

/** Every step with its number, in order. */
export function listSteps(state: ScratchpadState): { index: number; step: ScratchpadStep }[] {
  return state.steps.map((step, i) => ({ index: i + 1, step }));
}
