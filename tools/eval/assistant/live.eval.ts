import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { CASES, scoreCase, summary, type CaseResult } from "./score";

vi.mock("server-only", () => ({}));

/**
 * The assistant test set with the real model (ADR-028). Sentences the grammar and engine do not
 * know go to the real `chooseIntent` (Nova 2 Lite, then the fallback), with the developer's own
 * AWS credentials. The tutor is not called: the set scores the tool choice.
 *
 *   UNSEEN_EVAL=1 npm run eval:assistant
 *
 * The summary goes to tools/eval/results/assistant.md and assistant.json (gitignored).
 */

const here = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(here, "..", "results");
const enabled = process.env.UNSEEN_EVAL === "1";

describe.skipIf(!enabled)("assistant test set (live model)", () => {
  it("scores all 106 sentences", async () => {
    const { runAssistant } = await import("../../../server/ai/assistant");
    const { chooseIntent } = await import("../../../server/ai/voiceintent");
    const results: CaseResult[] = [];
    for (const c of CASES) results.push(await scoreCase(runAssistant, c, chooseIntent));
    const s = summary(results);
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(join(RESULTS, "assistant.json"), JSON.stringify({ summary: s, results }, null, 2));
    const lines = [
      "# Assistant test set",
      "",
      `Right tool: ${s.right} of ${s.scored} (${Math.round(s.accuracy * 100)}%). Handled with no model: ${s.free}.`,
      `Latency p50 ${s.p50} ms, p95 ${s.p95} ms. Model cost: ${(s.costMicros / 1e6).toFixed(4)} USD.`,
      "",
      "| Sentence | Expected | Got | Via |",
      "|---|---|---|---|",
      ...s.wrong.map((w) => `| ${w.text} | ${w.expected ?? "none"} | ${w.got ?? "none"} | ${w.via} |`),
    ];
    writeFileSync(join(RESULTS, "assistant.md"), lines.join("\n") + "\n");
    console.log(lines.slice(0, 4).join("\n"));
    expect(s.accuracy).toBeGreaterThanOrEqual(0.9);
  });
});
