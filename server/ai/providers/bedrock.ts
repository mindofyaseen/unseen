import "server-only";
import type { ContentBlock, ConverseCommandInput, Message, Tool } from "@aws-sdk/client-bedrock-runtime";
import { ApiError } from "../../errors";
import { budgetAvailable } from "../budget";
import { converseWithFallback, type CallLog, type CallResult, type Sender } from "../converse";
import { guardInput, guardOutput } from "../guardrail";
import { PROVIDER_MESSAGES, type AIProvider, type ProviderError, type ProviderRequest, type ProviderResult, type ProviderUsage } from "./types";

/**
 * The Amazon Bedrock provider: the only AIProvider (types.ts). It runs on `converseWithFallback`, so
 * the model chain (Nova 2 Lite, then Qwen for voice), the cost log line and the daily budget count
 * stay exactly as they are for every other step. On top it adds what each caller would otherwise
 * repeat: maxTokens required and capped, a forced tool call, the tool input checked against its
 * schema, the guardrail when asked, a budget check before the call and one fixed error enum.
 */

/** The largest maxTokens any step uses today (photo extraction). */
export const BEDROCK_MAX_TOKENS_CAP = 8_000;

export interface BedrockProviderOptions {
  send?: Sender;
  log?: (line: CallLog) => void;
  /**
   * Whether today's budget still allows a call. Default `budgetAvailable`. False when the caller has
   * already asked (the assistant does, before it chooses an intent), so the database is asked once.
   */
  budget?: (() => Promise<boolean>) | false;
  guardInput?: typeof guardInput;
  guardOutput?: typeof guardOutput;
}

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;

function fail(error: ProviderError, usage?: ProviderUsage, cause?: unknown): ProviderResult {
  return { ok: false, error, message: PROVIDER_MESSAGES[error], ...(usage ? { usage } : {}), ...(cause === undefined ? {} : { cause }) };
}

/** Which error enum an exception means. Its message is never used, so no id or key can leak. */
export function mapError(error: unknown): ProviderError {
  if (error instanceof ApiError) return error.code === "daily_ai_budget_reached" ? "budget" : "unavailable";
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "ThrottlingException" || name === "ServiceQuotaExceededException" || name === "TooManyRequestsException") return "throttled";
  if (name === "TimeoutError" || name === "AbortError" || name === "ModelTimeoutException") return "timeout";
  if (name === "ValidationException") return "invalid";
  return "unavailable";
}

type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  additionalProperties?: boolean;
  items?: Schema;
};

/**
 * The part of JSON Schema the app's tools use: type, properties, required, enum, minimum, maximum,
 * minLength, maxLength, items and additionalProperties false. A keyword it does not know is ignored.
 */
export function matchesSchema(value: unknown, schema: Schema): boolean {
  if (schema.enum && !schema.enum.some((e) => e === value)) return false;
  switch (schema.type) {
    case undefined:
      break;
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const obj = value as Record<string, unknown>;
      if (schema.required?.some((k) => obj[k] === undefined)) return false;
      for (const [k, v] of Object.entries(obj)) {
        const sub = schema.properties?.[k];
        if (!sub) {
          if (schema.additionalProperties === false) return false;
          continue;
        }
        if (!matchesSchema(v, sub)) return false;
      }
      return true;
    }
    case "array":
      return Array.isArray(value) && (!schema.items || value.every((v) => matchesSchema(v, schema.items!)));
    case "string":
      if (typeof value !== "string") return false;
      if (schema.minLength !== undefined && value.length < schema.minLength) return false;
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return false;
      return true;
    case "integer":
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value) || (schema.type === "integer" && !Number.isInteger(value))) return false;
      if (schema.minimum !== undefined && value < schema.minimum) return false;
      if (schema.maximum !== undefined && value > schema.maximum) return false;
      return true;
    case "boolean":
      return typeof value === "boolean";
    default:
      return false;
  }
  return true;
}

/** The request is one the provider can send: maxTokens, messages and a sane tool. */
function wellFormed(r: ProviderRequest): boolean {
  if (!r || typeof r.step !== "string" || typeof r.system !== "string") return false;
  if (!Number.isInteger(r.maxTokens) || r.maxTokens < 1) return false;
  if (!Number.isFinite(r.deadline)) return false;
  if (!Array.isArray(r.messages) || r.messages.length === 0) return false;
  if (r.messages.some((m) => (m.role !== "user" && m.role !== "assistant") || typeof m.text !== "string")) return false;
  if (r.tool && (!TOOL_NAME.test(r.tool.name) || typeof r.tool.inputSchema !== "object" || r.tool.inputSchema === null)) return false;
  return true;
}

const usageOf = (call: CallResult): ProviderUsage => ({ inputTokens: call.inputTokens ?? 0, outputTokens: call.outputTokens ?? 0, costMicros: call.costMicros ?? 0 });

/** A Bedrock provider over one model chain, for example `voiceChain()`. */
export function bedrockProvider(chain: string[], options: BedrockProviderOptions = {}): AIProvider {
  const limits = { maxTokensCap: BEDROCK_MAX_TOKENS_CAP };
  // Read when used, so a caller that never asks for a guard never touches the guardrail module.
  const checkInput: typeof guardInput = (...args) => (options.guardInput ?? guardInput)(...args);
  const checkOutput: typeof guardOutput = (...args) => (options.guardOutput ?? guardOutput)(...args);
  const budget = options.budget === undefined ? () => budgetAvailable() : options.budget;

  async function complete(request: ProviderRequest): Promise<ProviderResult> {
    if (!wellFormed(request)) return fail("invalid");
    let usage: ProviderUsage | undefined;
    try {
      if (budget && !(await budget())) return fail("budget");
      const messages = request.messages.map((m) => ({ ...m }));
      if (request.guard?.input) {
        const last = messages.findLast((m) => m.role === "user");
        if (last) {
          const check = await checkInput(last.text, request.step, { deadline: request.deadline });
          if (check.blocked) return fail("blocked");
          last.text = check.text;
        }
      }
      const tool = request.tool;
      const maxTokens = Math.min(request.maxTokens, limits.maxTokensCap);
      const tools: Tool[] | undefined = tool
        ? [{ toolSpec: { name: tool.name, description: tool.description, inputSchema: { json: tool.inputSchema as never } } } as Tool]
        : undefined;
      const call = await converseWithFallback({
        step: request.step,
        jobId: request.jobId,
        chain,
        deadline: request.deadline,
        minTimeMs: request.minTimeMs,
        send: options.send,
        log: options.log,
        build: (modelId): ConverseCommandInput => ({
          modelId,
          system: [{ text: request.system }],
          messages: messages.map((m): Message => ({ role: m.role, content: [{ text: m.text }] })),
          inferenceConfig: { maxTokens, temperature: request.temperature ?? 0 },
          ...(tools && tool ? { toolConfig: { tools, toolChoice: { tool: { name: tool.name } } } } : {}),
        }),
      });
      usage = usageOf(call);
      const content: ContentBlock[] = call.response?.output?.message?.content ?? [];
      const text = content.flatMap((b) => (typeof b.text === "string" ? [b.text] : [])).join("");
      let toolInput: unknown;
      if (tool) {
        toolInput = content.find((b) => b.toolUse?.name === tool.name)?.toolUse?.input;
        if (toolInput === undefined || !matchesSchema(toolInput, tool.inputSchema as Schema)) return fail("invalid", usage);
      }
      if (request.guard?.output) {
        const said = tool ? JSON.stringify(toolInput) : text;
        const check = await checkOutput(said, request.step, { deadline: request.deadline });
        if (check.blocked) return fail("blocked", usage);
      }
      return { ok: true, modelId: call.modelId ?? chain[0] ?? "", usage, ...(tool ? { toolInput } : {}), ...(text ? { text } : {}) };
    } catch (error) {
      return fail(mapError(error), usage, error);
    }
  }

  return { id: "bedrock", limits, complete };
}
