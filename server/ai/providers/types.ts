/**
 * One interface for a model call, so app code asks for "one tool call within N tokens" and never
 * builds a vendor request itself.
 *
 * Amazon Bedrock is the only provider (`bedrock.ts`). Decision recorded by the user: this is an
 * interface only, with no OpenAI or other adapter. Another provider may be added later only if it
 * passes `runProviderContract` in `contract.ts` and keeps the three safety rails every call has
 * today: the Bedrock guardrail on the student's words and on the answer, the daily AI budget
 * (`budget.ts`, 1 USD a day without a setting) and the action allowlist that checks every answer
 * again after the model (`isVoiceAction`, `isBrainAction`).
 */

/** Every way a call can fail. A provider maps all its errors to one of these and never throws. */
export const PROVIDER_ERRORS = ["budget", "throttled", "blocked", "timeout", "invalid", "unavailable"] as const;
export type ProviderError = (typeof PROVIDER_ERRORS)[number];

/** A message is text only. Images and documents go through their own steps. */
export interface ProviderMessage {
  role: "user" | "assistant";
  text: string;
}

export interface ProviderTool {
  name: string;
  description: string;
  /** A JSON schema for the tool's input. The provider checks the model's input against it. */
  inputSchema: Record<string, unknown>;
}

export interface ProviderRequest {
  /** The step name for the logs ("voice_intent", "voice_brain"). */
  step: string;
  system: string;
  messages: ProviderMessage[];
  /** With a tool, the model must answer by calling it (forced tool choice). */
  tool?: ProviderTool;
  /** Required. Capped at the provider's `limits.maxTokensCap`. */
  maxTokens: number;
  /** Epoch ms by which the call must finish. */
  deadline: number;
  /** Run the guardrail on the last user message before the model, and on the answer after it. */
  guard?: { input?: boolean; output?: boolean };
  /** Default 0: the same phrase gets the same action. */
  temperature?: number;
  /** Do not start a model with less time than this left. */
  minTimeMs?: number;
  /** The photo job the call belongs to, for the logs and the budget. */
  jobId?: string | null;
}

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
  /** Of every paid call made for this request, also the ones that failed. */
  costMicros: number;
}

export type ProviderResult =
  | { ok: true; toolInput?: unknown; text?: string; modelId: string; usage: ProviderUsage }
  | {
      ok: false;
      error: ProviderError;
      /** A fixed, safe sentence for the error. Never the vendor's message, which can hold ids or keys. */
      message: string;
      usage?: ProviderUsage;
      /** The original error, for server logs and callers that rethrow it. Never sent to a browser. */
      cause?: unknown;
    };

export interface ProviderLimits {
  /** No request gets more output tokens than this. */
  maxTokensCap: number;
}

export interface AIProvider {
  readonly id: string;
  readonly limits: ProviderLimits;
  /** Never throws: every failure is a result with `ok: false`. */
  complete(request: ProviderRequest): Promise<ProviderResult>;
}

/** The safe sentence for each error. */
export const PROVIDER_MESSAGES: Record<ProviderError, string> = {
  budget: "The daily AI budget is used up.",
  throttled: "Every model is busy right now.",
  blocked: "The guardrail blocked the text.",
  timeout: "The model did not answer in time.",
  invalid: "The request or the answer did not have the right shape.",
  unavailable: "The model is not available right now.",
};
