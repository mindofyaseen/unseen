import { speakable } from "@unseen/engine";
import { chunkFacts, spokenBreaths } from "../neuro/chunker";
import { PAUSE, compileProsody, toPlainText, type ProsodyPart } from "../prosody/prosody";
import type { ScratchpadState, ScratchpadStep } from "./store";

/**
 * Reading the scratchpad aloud. One step is read through the math prosody compiler, so
 * "2x = 10" is heard as "Step 2: 2 x, equals 10" with the long pause before "equals". All steps are
 * read in breaths of at most four steps (the working memory guard).
 */

export interface StepReading {
  /** For a screen reader or a Braille display. */
  plain: string;
  /** For speech: the step number, then the math parts. */
  parts: ProsodyPart[];
}

const FUNCTIONS = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "cbrt", "abs", "exp", "ln", "log", "pi"]);

/** Math, not words: every run of letters is one letter (a variable) or a known function name. */
export function looksLikeMath(text: string): boolean {
  const runs = text.match(/[A-Za-z]+/g) ?? [];
  return /[0-9=+\-*/^()]|^[A-Za-z]$/.test(text.trim()) && runs.every((r) => r.length === 1 || FUNCTIONS.has(r.toLowerCase()));
}

/** The math of one step as spoken parts. Text that is not math is read with the engine's word table. */
export function stepParts(text: string): ProsodyPart[] {
  if (!looksLikeMath(text)) return [{ text: speakable(text), pauseMs: 0, depth: 0 }];
  try {
    return compileProsody(text);
  } catch {
    return [{ text: speakable(text), pauseMs: 0, depth: 0 }];
  }
}

/** One step: `index` is its number as the student hears it, from 1. */
export function readStep(index: number, step: Pick<ScratchpadStep, "text">): StepReading {
  const math = stepParts(step.text);
  const label = `Step ${index}`;
  return { plain: `${label}: ${toPlainText(math)}`, parts: [{ text: `${label}:`, pauseMs: PAUSE.short, depth: 0 }, ...math] };
}

export interface AllReading {
  /** Lines of each breath, at most four steps per breath. */
  breaths: string[][];
  parts: ProsodyPart[];
}

/** Every step, for Alt+0. */
export function readAll(state: ScratchpadState): AllReading {
  if (!state.steps.length) return { breaths: [["The scratchpad is empty."]], parts: [{ text: "The scratchpad is empty.", pauseMs: 0, depth: 0 }] };
  const breaths = chunkFacts(state.steps.map((s, i) => readStep(i + 1, s).plain));
  return { breaths, parts: spokenBreaths(breaths) };
}
