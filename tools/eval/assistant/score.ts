import { presetById, type AssistantToolId } from "@unseen/engine";
import type { AssistantDeps, AssistantReply, runAssistant as Run } from "../../../server/ai/assistant";
import set from "./sentences.json";

/**
 * Scores the assistant test set (ADR-028). Shared by the free offline test (grammar and engine
 * only) and the live run (the real model picks the tool for the rest).
 */

export interface SentenceCase {
  text: string;
  tool: AssistantToolId | null;
  doc?: "parabola" | "series" | "triangle";
  answer?: string;
}

export const CASES = set.cases as SentenceCase[];
export const MEMORY = set.memory;

const DOCS = { parabola: "fixture-parabola", series: "preset-series-circuit", triangle: "preset-right-triangle" } as const;

export interface CaseResult {
  text: string;
  expected: AssistantToolId | null;
  got: AssistantToolId | null;
  via: AssistantReply["via"];
  /** The model was needed but not available (offline run). */
  skipped: boolean;
  ok: boolean;
  say: string;
  latencyMs: number;
  costMicros: number;
}

/** A tutor that never runs: the test set scores the tool choice, not the tutor's words. */
const noTutor: AssistantDeps["askTutor"] = async () => ({ answer: "(tutor)", focus: null, outcome: "answered", modelId: null, costMicros: 0, language: "en" });

export async function scoreCase(run: typeof Run, c: SentenceCase, chooseIntent: AssistantDeps["chooseIntent"] | null): Promise<CaseResult> {
  let needed = false;
  const offline: AssistantDeps["chooseIntent"] = async () => {
    needed = true;
    return { action: null, outcome: "none", costMicros: 0 };
  };
  const doc = c.doc ? { doc: presetById(DOCS[c.doc])!.doc } : null;
  const started = Date.now();
  const r = await run({ text: c.text, doc, memory: MEMORY, deadline: Date.now() + 20_000 }, { chooseIntent: chooseIntent ?? offline, askTutor: noTutor });
  const latencyMs = Date.now() - started;
  const skipped = needed && !chooseIntent;
  const got = r.outcome === "not_understood" || r.outcome === "blocked_input" ? null : r.tool;
  // Engine answers and built diagrams are computed, so their spoken reply is checked too.
  const computed = r.via === "engine" || c.tool === "build";
  const answerOk = !c.answer || !computed ? true : r.say.includes(c.answer);
  const ok = !skipped && got === c.tool && answerOk && (!c.answer || computed || chooseIntent !== null);
  return { text: c.text, expected: c.tool, got, via: r.via, skipped, ok, say: r.say, latencyMs, costMicros: r.costMicros };
}

export function summary(results: CaseResult[]) {
  const scored = results.filter((r) => !r.skipped);
  const right = scored.filter((r) => r.ok).length;
  const free = results.filter((r) => r.via === "grammar" || r.via === "engine").length;
  const sorted = scored.map((r) => r.latencyMs).sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  return {
    total: results.length,
    scored: scored.length,
    right,
    accuracy: scored.length ? right / scored.length : 0,
    free,
    p50: pct(0.5),
    p95: pct(0.95),
    costMicros: results.reduce((a, r) => a + r.costMicros, 0),
    wrong: scored.filter((r) => !r.ok).map((r) => ({ text: r.text, expected: r.expected, got: r.got, via: r.via, say: r.say })),
  };
}
