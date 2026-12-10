import { describe, expect, it, vi } from "vitest";
import { CASES, scoreCase, summary } from "./score";

vi.mock("server-only", () => ({}));
vi.mock("../../../server/db", () => ({ query: vi.fn() }));

const { runAssistant } = await import("../../../server/ai/assistant");

/**
 * The free part of the assistant test set: sentences the grammar or the engine handle with no model.
 * Every one of them must reach the right tool, and engine answers must say the right number.
 * The rest need the model; `npm run eval:assistant` scores them live.
 */
describe("assistant test set (offline)", () => {
  it("has 100 sentences covering every tool", () => {
    expect(CASES).toHaveLength(100);
  });

  it("routes every sentence it can handle without a model to the right tool", async () => {
    const results = [];
    for (const c of CASES) results.push(await scoreCase(runAssistant, c, null));
    const s = summary(results);
    expect(s.wrong).toEqual([]);
    // Most sentences should not need a model at all: free and instant.
    expect(s.free).toBeGreaterThanOrEqual(65);
  });
});
