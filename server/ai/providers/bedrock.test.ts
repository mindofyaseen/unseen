import { describe, expect, it, vi } from "vitest";
import type { ConverseCommandInput, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";

vi.mock("server-only", () => ({}));
vi.mock("../../db", () => ({ query: vi.fn() }));

const { bedrockProvider, BEDROCK_MAX_TOKENS_CAP, matchesSchema } = await import("./bedrock");
const { CONTRACT_TOOL, SECRET_SAMPLE, runProviderContract } = await import("./contract");
const { voiceChain } = await import("../voiceintent");
type ProviderRequest = import("./types").ProviderRequest;

const named = (name: string, message = name) => Object.assign(new Error(message), { name });
const usage = { inputTokens: 50, outputTokens: 10, totalTokens: 60 };
const toolReply = (input: unknown) => ({ output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "t1", name: CONTRACT_TOOL.name, input } }] } }, usage, stopReason: "tool_use" }) as unknown as ConverseCommandOutput;
const textReply = (text: string) => ({ output: { message: { role: "assistant", content: [{ text }] } }, usage, stopReason: "end_turn" }) as unknown as ConverseCommandOutput;
const quiet = { log: () => {} };
const clean = async (text: string) => ({ intervened: false, blocked: false, text, reasons: [] });

const request = (over: Partial<ProviderRequest> = {}): ProviderRequest => ({
  step: "test",
  system: "Choose one.",
  messages: [{ role: "user", text: "Phrase: next" }],
  tool: CONTRACT_TOOL,
  maxTokens: 100,
  deadline: Date.now() + 20_000,
  ...over,
});

describe("bedrockProvider", () => {
  it("passes the provider contract", async () => {
    const failures = await runProviderContract((scenario) =>
      bedrockProvider(["a", "b"], {
        ...quiet,
        budget: async () => scenario.kind !== "budget_exhausted",
        send: async (input: ConverseCommandInput) => {
          scenario.sent(input.inferenceConfig?.maxTokens ?? -1);
          switch (scenario.kind) {
            case "tool_ok":
            case "tool_bad":
              return toolReply(scenario.toolInput);
            case "text_ok":
              return textReply("hello");
            case "throttle":
              throw named("ThrottlingException");
            case "timeout":
              throw named("TimeoutError");
            case "error_with_secret":
              throw named("AccessDeniedException", SECRET_SAMPLE);
            default:
              return textReply("unexpected");
          }
        },
      }),
    );
    expect(failures).toEqual([]);
  });

  it("falls back to the second model on a throttle, with a forced tool call", async () => {
    const seen: ConverseCommandInput[] = [];
    const send = vi.fn(async (input: ConverseCommandInput) => {
      seen.push(input);
      if (input.modelId === voiceChain()[0]) throw named("ThrottlingException");
      return toolReply({ action: "back" });
    });
    const r = await bedrockProvider(voiceChain(), { ...quiet, budget: false, send }).complete(request());
    expect(r).toMatchObject({ ok: true, modelId: voiceChain()[1], toolInput: { action: "back" } });
    expect(send).toHaveBeenCalledTimes(2);
    expect(seen[1]!.toolConfig?.toolChoice).toEqual({ tool: { name: CONTRACT_TOOL.name } });
    expect(seen[1]!.inferenceConfig).toEqual({ maxTokens: 100, temperature: 0 });
  });

  it("says throttled when every model is busy", async () => {
    const send = vi.fn(async () => {
      throw named("ThrottlingException");
    });
    const r = await bedrockProvider(["a", "b"], { ...quiet, budget: false, send }).complete(request());
    expect(r).toMatchObject({ ok: false, error: "throttled" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("refuses at once when the budget is used up, and maps a budget ApiError", async () => {
    const send = vi.fn(async () => toolReply({ action: "next" }));
    expect(await bedrockProvider(["a"], { ...quiet, budget: async () => false, send }).complete(request())).toMatchObject({ ok: false, error: "budget" });
    expect(send).not.toHaveBeenCalled();
    const { ApiError } = await import("../../errors");
    const r = await bedrockProvider(["a"], { ...quiet, send, budget: async () => Promise.reject(new ApiError(503, "daily_ai_budget_reached")) }).complete(request());
    expect(r).toMatchObject({ ok: false, error: "budget" });
  });

  it("caps maxTokens and requires it", async () => {
    const seen: number[] = [];
    const send = vi.fn(async (input: ConverseCommandInput) => {
      seen.push(input.inferenceConfig!.maxTokens!);
      return toolReply({ action: "next" });
    });
    const provider = bedrockProvider(["a"], { ...quiet, budget: false, send });
    await provider.complete(request({ maxTokens: 999_999 }));
    expect(seen).toEqual([BEDROCK_MAX_TOKENS_CAP]);
    expect(await provider.complete(request({ maxTokens: undefined as unknown as number }))).toMatchObject({ ok: false, error: "invalid" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("runs the guardrail when asked and uses the masked text", async () => {
    const seen: ConverseCommandInput[] = [];
    const send = vi.fn(async (input: ConverseCommandInput) => (seen.push(input), toolReply({ action: "next" })));
    const guardInput = vi.fn(async () => ({ intervened: true, blocked: false, text: "Phrase: {EMAIL}", reasons: ["pii:EMAIL:ANONYMIZED"] }));
    const ok = await bedrockProvider(["a"], { ...quiet, budget: false, send, guardInput, guardOutput: clean }).complete(request({ guard: { input: true, output: true } }));
    expect(ok.ok).toBe(true);
    expect(seen[0]!.messages![0]!.content![0]!.text).toBe("Phrase: {EMAIL}");
    const blocked = async (text: string) => ({ intervened: true, blocked: true, text, reasons: ["content:HATE:BLOCKED"] });
    expect(await bedrockProvider(["a"], { ...quiet, budget: false, send, guardInput: blocked }).complete(request({ guard: { input: true } }))).toMatchObject({ ok: false, error: "blocked" });
    expect(await bedrockProvider(["a"], { ...quiet, budget: false, send, guardOutput: blocked }).complete(request({ guard: { output: true } }))).toMatchObject({ ok: false, error: "blocked" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("checks tool input against the schema", () => {
    const schema = { type: "object", properties: { n: { type: "integer", minimum: 1, maximum: 9 }, s: { type: "string", maxLength: 3 } }, required: ["n"], additionalProperties: false };
    expect(matchesSchema({ n: 3, s: "abc" }, schema)).toBe(true);
    expect(matchesSchema({ n: 10 }, schema)).toBe(false);
    expect(matchesSchema({ n: 2.5 }, schema)).toBe(false);
    expect(matchesSchema({ s: "a" }, schema)).toBe(false);
    expect(matchesSchema({ n: 1, extra: true }, schema)).toBe(false);
    expect(matchesSchema({ n: 1, s: "abcd" }, schema)).toBe(false);
  });
});
