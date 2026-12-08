import { describe, expect, it, vi } from "vitest";
import type { ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));

const { converseWithFallback, isTransient, parseChain } = await import("./converse");
const { combineConfidence, reviewerChain } = await import("./crosscheck");
type CallLog = import("./converse").CallLog;

const named = (name: string) => Object.assign(new Error(name), { name });
const ok = (text: string) => ({ output: { message: { role: "assistant", content: [{ text }] } }, usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } }) as unknown as ConverseCommandOutput;

describe("converseWithFallback (WA-3, WA-4)", () => {
  it("falls back to the next model on a throttle and logs one line per call", async () => {
    const logs: CallLog[] = [];
    const send = vi.fn(async (input: { modelId?: string }) => {
      if (input.modelId === "qwen.qwen3-vl-235b-a22b") throw named("ThrottlingException");
      return ok("from " + input.modelId);
    });
    const r = await converseWithFallback({
      step: "extract",
      jobId: "job-1",
      chain: ["qwen.qwen3-vl-235b-a22b", "us.amazon.nova-2-lite-v1:0"],
      deadline: Date.now() + 30_000,
      build: (modelId) => ({ modelId, messages: [], inferenceConfig: { maxTokens: 10 } }),
      send,
      log: (l) => logs.push(l),
    });
    expect(r.modelId).toBe("us.amazon.nova-2-lite-v1:0");
    expect(r.chainIndex).toBe(1);
    expect(r.inputTokens).toBe(100);
    expect(r.costMicros).toBeGreaterThan(0);
    expect(logs.map((l) => [l.modelId, l.outcome])).toEqual([
      ["qwen.qwen3-vl-235b-a22b", "transient_error"],
      ["us.amazon.nova-2-lite-v1:0", "ok"],
    ]);
    for (const l of logs) {
      expect(Object.keys(l)).toEqual(expect.arrayContaining(["jobId", "step", "modelId", "latencyMs", "inputTokens", "outputTokens", "costMicros", "outcome", "attempt"]));
      expect(l.jobId).toBe("job-1");
    }
  });

  it("does not fall back on a validation or access error", async () => {
    const send = vi.fn(async () => {
      throw named("ValidationException");
    });
    await expect(
      converseWithFallback({ step: "extract", chain: ["a", "b"], deadline: Date.now() + 30_000, build: (modelId) => ({ modelId, messages: [] }), send, log: () => {} }),
    ).rejects.toMatchObject({ name: "ValidationException" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("throws the last transient error when every model fails, and a timeout when no time is left", async () => {
    const send = vi.fn(async () => {
      throw named("ServiceUnavailableException");
    });
    await expect(
      converseWithFallback({ step: "s", chain: ["a", "b"], deadline: Date.now() + 30_000, build: (modelId) => ({ modelId, messages: [] }), send, log: () => {} }),
    ).rejects.toMatchObject({ name: "ServiceUnavailableException" });
    expect(send).toHaveBeenCalledTimes(2);
    await expect(
      converseWithFallback({ step: "s", chain: ["a"], deadline: Date.now() + 1_000, build: (modelId) => ({ modelId, messages: [] }), send, log: () => {} }),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("classifies transient errors", () => {
    expect(isTransient(named("ThrottlingException"))).toBe(true);
    expect(isTransient(named("ModelTimeoutException"))).toBe(true);
    expect(isTransient(named("AccessDeniedException"))).toBe(false);
  });
});

describe("model chains", () => {
  it("parses an ordered, de-duplicated chain from a variable", () => {
    expect(parseChain(" a, b ,a,", ["x"])).toEqual(["a", "b"]);
    expect(parseChain(undefined, ["x"])).toEqual(["x"]);
  });
  it("never lets the extracting model review itself", () => {
    expect(reviewerChain(["us.amazon.nova-2-lite-v1:0", "qwen.qwen3-vl-235b-a22b"], "amazon.nova-2-lite-v1:0")).toEqual(["qwen.qwen3-vl-235b-a22b"]);
    expect(reviewerChain(["us.amazon.nova-2-lite-v1:0", "qwen.qwen3-vl-235b-a22b"], "qwen.qwen3-vl-235b-a22b")).toEqual(["us.amazon.nova-2-lite-v1:0"]);
  });
  it("caps a fallback model's result at medium even when every check agrees", () => {
    const agree = { agreement: 1, mismatches: [], reviewer: "r" } as unknown as Parameters<typeof combineConfidence>[2];
    expect(combineConfidence("high", "high", agree)).toBe("high");
    expect(combineConfidence("high", "high", agree, true)).toBe("medium");
    expect(combineConfidence("low", "high", agree, true)).toBe("low");
  });
});
