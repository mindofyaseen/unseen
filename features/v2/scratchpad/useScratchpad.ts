"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import {
  addStep,
  checkStep,
  editStep,
  emptyScratchpad,
  loadScratchpad,
  readAll,
  readStep,
  recall,
  redo,
  removeStep,
  undo,
  SCRATCHPAD_LIMITS,
  type CheckResult,
  type OpResult,
  type ScratchpadState,
  type StepInput,
} from "@/core/v2/scratchpad";

/** Where the page keeps its steps unless a panel is given its own key. */
export const DEFAULT_STORAGE_KEY = "unseen.v2.scratchpad";

/** Read saved steps. Missing, broken or tampered data gives an empty scratchpad. */
export function readSaved(storage: Pick<Storage, "getItem"> | null, key: string): ScratchpadState {
  try {
    const raw = storage?.getItem(key);
    return raw ? loadScratchpad(JSON.parse(raw)) : emptyScratchpad();
  } catch {
    return emptyScratchpad();
  }
}

/** Save steps. A full or blocked storage is ignored: the steps still work for this visit. */
export function writeSaved(storage: Pick<Storage, "setItem"> | null, key: string, state: ScratchpadState): void {
  try {
    storage?.setItem(key, JSON.stringify(state));
  } catch {
    /* storage is full or blocked */
  }
}

/** Remove every step in one change that undo can bring back. */
export function clearAll(state: ScratchpadState): OpResult {
  if (!state.steps.length) return { ok: false, state, reason: "There are no steps to clear." };
  const past = [...state.past, state.steps].slice(-SCRATCHPAD_LIMITS.history);
  return { ok: true, state: { steps: [], seq: state.seq, past, future: [] } };
}

/** The calm sentence said after a step is checked against the one before it. */
export function verdictText(r: CheckResult): string {
  if (r.verdict === "consistent") return "This step follows from the last one.";
  if (r.verdict === "inconsistent") return r.witness ? `This step does not follow. Try ${r.witness}.` : "This step does not follow.";
  return "I cannot check this step for sure.";
}

/** Every step checked against the one before it, as one summary to read aloud. */
export function checkAllText(state: ScratchpadState): string {
  const steps = state.steps;
  if (steps.length < 2) return "Add at least two steps to check them.";
  const lines: string[] = [];
  let wrong = 0;
  for (let i = 1; i < steps.length; i++) {
    const r = checkStep(steps[i - 1]!.text, steps[i]!.text);
    if (r.verdict === "inconsistent") wrong++;
    lines.push(`Step ${i + 1}: ${verdictText(r)}`);
  }
  const head = wrong ? `${wrong} ${wrong === 1 ? "step does" : "steps do"} not follow.` : "No step was found wrong.";
  return [head, ...lines].join(" ");
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const SPOKEN: [RegExp, string][] = [
  [/\b(is equal to|equal to|equals|equal|is)\b/g, "="],
  [/\b(plus|add)\b/g, "+"],
  [/\b(minus|take away)\b/g, "-"],
  [/\b(times|multiplied by)\b/g, "*"],
  [/\b(divided by|over)\b/g, "/"],
  [/\bsquared\b/g, "^2"],
  [/\bcubed\b/g, "^3"],
  [/\b(to the power of|power)\b/g, "^"],
  [/\bex\b/g, "x"],
  [/\bwhy\b/g, "y"],
];

/** Turn simple dictated math such as "two x plus three equals seven" into "2 x + 3 = 7". */
export function spokenToMath(words: string): string {
  let t = ` ${words.toLowerCase()} `;
  for (const [re, sym] of SPOKEN) t = t.replace(re, ` ${sym} `);
  t = t.replace(/\b[a-z]+\b/g, (w) => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : w));
  return t.replace(/\s+/g, " ").replace(/ ?\^ ?/g, "^").trim();
}

export type KeyAction = { kind: "recall"; index: number } | { kind: "readAll" } | { kind: "undo" } | { kind: "redo" };

type KeyLike = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

/** The scratchpad key a press means, or null. Undo and redo only count outside a text field. */
export function keyAction(e: KeyLike, inTextField: boolean): KeyAction | null {
  const digit = /^Digit([0-9])$/.exec(e.code)?.[1] ?? (/^[0-9]$/.test(e.key) ? e.key : undefined);
  if (e.altKey && !e.ctrlKey && !e.metaKey && digit !== undefined) {
    return digit === "0" ? { kind: "readAll" } : { kind: "recall", index: Number(digit) };
  }
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey || inTextField) return null;
  const k = e.key.toLowerCase();
  if (k === "z") return e.shiftKey ? { kind: "redo" } : { kind: "undo" };
  if (k === "y" && !e.shiftKey) return { kind: "redo" };
  return null;
}

/** True when typing keys belong to the element, so undo there stays the field's own undo. */
export function isTextField(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el as HTMLElement).isContentEditable === true;
}

/**
 * One shared copy per storage key, so two panels on the same key stay in step. The server and the
 * first render see an empty scratchpad; the saved steps arrive right after hydration.
 */
const EMPTY = emptyScratchpad();
const cache = new Map<string, ScratchpadState>();
const listeners = new Set<() => void>();
const local = () => (typeof window === "undefined" ? null : window.localStorage);

function current(key: string): ScratchpadState {
  let st = cache.get(key);
  if (!st) cache.set(key, (st = readSaved(local(), key)));
  return st;
}

function put(key: string, st: ScratchpadState) {
  cache.set(key, st);
  writeSaved(local(), key, st);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Scratchpad state saved in local storage, with a polite message for every change. */
export function useScratchpad(storageKey: string = DEFAULT_STORAGE_KEY) {
  const state = useSyncExternalStore(subscribe, () => current(storageKey), () => EMPTY);
  const [said, setSaid] = useState("");
  const stateRef = { get current() { return current(storageKey); } };
  const setState = (st: ScratchpadState) => put(storageKey, st);

  // The same words twice in a row are still announced: clear first, then say.
  const say = useCallback((text: string) => {
    setSaid("");
    window.setTimeout(() => setSaid(text), 30);
  }, []);

  const apply = (r: OpResult, done: (s: ScratchpadState) => string) => {
    if (!r.ok) return say(r.reason), false;
    setState(r.state);
    say(done(r.state));
    return true;
  };

  const add = (text: string, input: StepInput = "text") => {
    const before = stateRef.current;
    return apply(addStep(before, text, input), (s) => {
      const n = s.steps.length;
      const added = `Step ${n} added.`;
      const prev = before.steps.at(-1);
      return prev ? `${added} ${verdictText(checkStep(prev.text, s.steps[n - 1]!.text))}` : added;
    });
  };
  const edit = (n: number, text: string) => apply(editStep(stateRef.current, n, text), () => `Step ${n} changed.`);
  const remove = (n: number) => apply(removeStep(stateRef.current, n), (s) => `Step ${n} removed. ${s.steps.length} left.`);
  const doUndo = () => apply(undo(stateRef.current), (s) => `Undone. ${s.steps.length} steps.`);
  const doRedo = () => apply(redo(stateRef.current), (s) => `Redone. ${s.steps.length} steps.`);
  const clear = () => apply(clearAll(stateRef.current), () => "All steps cleared. Undo brings them back.");
  const readOne = (n: number) => {
    const step = recall(stateRef.current, n);
    say(step ? readStep(n, step).plain : `There is no step ${n} yet.`);
  };
  const readEvery = () => say(readAll(stateRef.current).breaths.map((b) => b.join(". ")).join(". "));
  const checkAll = () => say(checkAllText(stateRef.current));

  return { state, said, say, add, edit, remove, undo: doUndo, redo: doRedo, clear, readOne, readEvery, checkAll };
}
